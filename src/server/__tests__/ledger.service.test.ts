import { afterEach, describe, expect, it } from "vitest";
import { buildAuditLogCsv, neutralizeCsvCell } from "@/server/http/csv";
import { AppError } from "@/server/http/errors";
import {
  assertWithinRateLimit,
  SlidingWindowRateLimiter,
} from "@/server/http/rate-limit";
import { SandboxSessionStore } from "@/server/http/sandbox-session";
import { LedgerGuardEngine } from "@/server/ledger/engine";
import {
  getWebhookSecretInfo,
  signWebhookPayload,
  verifyWebhookSignature,
} from "@/server/webhooks/hmac";
import { verifyIncomingWebhookDelivery } from "@/server/webhooks/receiver";

describe("LedgerGuardEngine — Double-Entry, Concurrency & Trace Invariants", () => {
  it("coalesces 10 simultaneous duplicate requests into strictly 1 atomic debit ($0 double-charge) and links all 9 replays onto one trace", async () => {
    const engine = new LedgerGuardEngine({
      seedDemoEvents: false,
      sandboxBackoffMs: [5, 10, 15],
    });
    const before = engine.getSnapshot();
    const startTreasury = before.accounts.find(
      (a) => a.id === "acct-treasury-1000"
    )!.balanceMinor;
    const startPayout = before.accounts.find(
      (a) => a.id === "acct-payout-3000"
    )!.balanceMinor;

    const results = await Promise.all(
      Array.from({ length: 10 }).map(() =>
        engine.executeTransfer(
          {
            sourceAccountId: "acct-treasury-1000",
            destinationAccountId: "acct-payout-3000",
            amountMinor: 50_000, // $500.00
            description: "10x Concurrent Double-Click Stress Test",
            webhookMode: "healthy",
          },
          "idem_concurrent_stress_10x",
          20
        )
      )
    );

    const createdCount = results.filter(
      (r) => r.idempotencyStatus === "created"
    ).length;
    const replayedCount = results.filter(
      (r) => r.idempotencyStatus !== "created"
    ).length;
    const uniqueTxIds = new Set(results.map((r) => r.transaction.id));

    expect(createdCount).toBe(1);
    expect(replayedCount).toBe(9);
    expect(uniqueTxIds.size).toBe(1);

    const after = engine.getSnapshot();
    const endTreasury = after.accounts.find(
      (a) => a.id === "acct-treasury-1000"
    )!.balanceMinor;
    const endPayout = after.accounts.find(
      (a) => a.id === "acct-payout-3000"
    )!.balanceMinor;

    // Strictly ONE debit of 50,000 cents — never 500,000!
    expect(startTreasury - endTreasury).toBe(50_000);
    expect(endPayout - startPayout).toBe(50_000);
    expect(after.invariants.isBalanced).toBe(true);
    expect(after.invariants.ledgerZeroSumDelta).toBe(0);
    expect(after.invariants.preventedDuplicateCharges).toBe(9);

    // 4A Trace Explorer invariant: 1 commit + 9 replays recorded on the single trace
    const txId = results[0]!.transaction.id;
    const trace = engine.getTransactionTrace(txId);
    expect(trace).not.toBeNull();
    expect(trace!.replayCount).toBe(9);
    expect(
      trace!.events.filter((e) => e.stage === "ledger_commit")
    ).toHaveLength(1);
    expect(
      trace!.events.filter((e) => e.stage === "idempotency_replay")
    ).toHaveLength(9);
  });

  it("records 1 commit + 4 replays on one trace for the 5x scenario and supports transaction filtering", async () => {
    const engine = new LedgerGuardEngine({ seedDemoEvents: false });

    const batch = await Promise.all(
      Array.from({ length: 5 }).map(() =>
        engine.executeTransfer(
          {
            sourceAccountId: "acct-treasury-1000",
            destinationAccountId: "acct-payout-3000",
            amountMinor: 15_000,
            description: "5x Lab Replay Verification",
            webhookMode: "healthy",
          },
          "idem_lab_5x_trace_01",
          15
        )
      )
    );

    const txId = batch[0]!.transaction.id;
    const trace = engine.getTransactionTrace(txId);
    expect(trace).not.toBeNull();
    expect(trace!.replayCount).toBe(4);
    expect(trace!.idempotencyRecord?.hitCount).toBe(5);

    const filteredReplayed = engine.listTransactions({ status: "replayed" });
    expect(filteredReplayed).toHaveLength(1);
    expect(filteredReplayed[0]!.id).toBe(txId);

    const searched = engine.listTransactions({ q: "idem_lab_5x_trace_01" });
    expect(searched).toHaveLength(1);

    const miss = engine.listTransactions({ q: "does-not-exist-xyz" });
    expect(miss).toHaveLength(0);
  });

  it("rejects reusing an Idempotency-Key with a modified payload (422 fingerprint mismatch)", async () => {
    const engine = new LedgerGuardEngine(false);

    await engine.executeTransfer(
      {
        sourceAccountId: "acct-treasury-1000",
        destinationAccountId: "acct-escrow-2000",
        amountMinor: 10_000,
        description: "Original Payment",
        webhookMode: "healthy",
      },
      "idem_mismatch_guard_01",
      0
    );

    await expect(
      engine.executeTransfer(
        {
          sourceAccountId: "acct-treasury-1000",
          destinationAccountId: "acct-escrow-2000",
          amountMinor: 99_900, // Tampered amount!
          description: "Original Payment",
          webhookMode: "healthy",
        },
        "idem_mismatch_guard_01",
        0
      )
    ).rejects.toThrow(/different transfer payload/i);
  });

  it("blocks overdrafts cleanly without leaving stale idempotency locks", async () => {
    const engine = new LedgerGuardEngine(false);

    await expect(
      engine.executeTransfer(
        {
          sourceAccountId: "acct-revenue-4000", // Balance: $8,300
          destinationAccountId: "acct-treasury-1000",
          amountMinor: 9_999_900, // $99,999
          description: "Overdraft Attempt",
          webhookMode: "healthy",
        },
        "idem_overdraft_01",
        0
      )
    ).rejects.toThrow(/Insufficient funds/i);

    expect(engine.getSnapshot().invariants.totalTransactions).toBe(0);
  });

  it("executes real bounded backoff into DLQ and verifies re-signed replay through internal receiver", async () => {
    const engine = new LedgerGuardEngine({
      seedDemoEvents: false,
      sandboxBackoffMs: [10, 20, 30],
    });

    const start = performance.now();
    const res = await engine.executeTransfer(
      {
        sourceAccountId: "acct-treasury-1000",
        destinationAccountId: "acct-escrow-2000",
        amountMinor: 20_000,
        description: "DLQ Recovery Test",
        webhookMode: "flaky_500",
      },
      "idem_dlq_recovery_01",
      0
    );
    const elapsed = performance.now() - start;

    expect(elapsed).toBeGreaterThanOrEqual(45); // Real bounded delays waited
    expect(res.webhookEvent.status).toBe("dead_letter");
    expect(res.webhookEvent.receiverKind).toBe("simulated_internal");
    expect(res.webhookEvent.attempts).toHaveLength(3);
    expect(res.webhookEvent.attempts[0]!.sandboxDelayMs).toBe(10);
    expect(res.webhookEvent.attempts[0]!.backoffMs).toBe(1000);
    expect(res.webhookEvent.attempts[0]!.productionScheduleLabel).toBe(
      "1s → 4s → 16s"
    );
    expect(res.webhookEvent.attempts[0]!.latencyMs).toBeGreaterThan(0);
    expect(engine.getSnapshot().invariants.deadLetterCount).toBe(1);

    const replayed = engine.replayDeadLetterWebhook(res.webhookEvent.id);
    expect(replayed.status).toBe("delivered");
    expect(replayed.attempts).toHaveLength(4);
    expect(replayed.attempts[3]!.signatureVerified).toBe(true);
    expect(replayed.attempts[3]!.latencyMs).toBeGreaterThan(0);
    expect(engine.getSnapshot().invariants.deadLetterCount).toBe(0);

    const trace = engine.getTransactionTrace(res.transaction.id);
    expect(
      trace?.events.some(
        (e) => e.stage === "webhook_replay" && e.status === "success"
      )
    ).toBe(true);
  });
});

describe("HMAC-SHA256 Constant-Time Verification & Internal Receiver (L1 & L4)", () => {
  const originalSecret = process.env.LEDGERGUARD_WEBHOOK_SECRET;
  const originalStrict = process.env.LEDGERGUARD_STRICT_SECRET;

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.LEDGERGUARD_WEBHOOK_SECRET;
    } else {
      process.env.LEDGERGUARD_WEBHOOK_SECRET = originalSecret;
    }
    if (originalStrict === undefined) {
      delete process.env.LEDGERGUARD_STRICT_SECRET;
    } else {
      process.env.LEDGERGUARD_STRICT_SECRET = originalStrict;
    }
  });

  it("verifies untampered payloads and rejects 1-byte tampering or expired timestamps", () => {
    const payload = JSON.stringify({ id: "evt_123", amountMinor: 25000 });
    const ts = 1_760_000_000;
    const header = signWebhookPayload(payload, "whsec_test_secret", ts);

    const valid = verifyWebhookSignature({
      payload,
      signatureHeader: header,
      secret: "whsec_test_secret",
      toleranceSeconds: 300,
      nowSeconds: ts + 15,
    });
    expect(valid.valid).toBe(true);
    expect(valid.ageSeconds).toBe(15);

    // 1-byte payload mutation must fail
    const tampered = verifyWebhookSignature({
      payload: payload.replace("25000", "25001"),
      signatureHeader: header,
      secret: "whsec_test_secret",
      toleranceSeconds: 300,
      nowSeconds: ts + 15,
    });
    expect(tampered.valid).toBe(false);
    expect(tampered.errorCode).toBe("mismatch");

    // Replay outside 300s window must fail
    const expired = verifyWebhookSignature({
      payload,
      signatureHeader: header,
      secret: "whsec_test_secret",
      toleranceSeconds: 300,
      nowSeconds: ts + 900,
    });
    expect(expired.valid).toBe(false);
    expect(expired.errorCode).toBe("expired");
  });

  it("verifies signatures through the internal loopback receiver with real measured latency", async () => {
    const payload = JSON.stringify({ id: "evt_recv_01", amountMinor: 15000 });
    const header = signWebhookPayload(payload);

    const ok = await verifyIncomingWebhookDelivery({
      payload,
      signatureHeader: header,
      mode: "healthy",
    });
    expect(ok.httpStatus).toBe(200);
    expect(ok.signatureVerified).toBe(true);
    expect(ok.latencyMs).toBeGreaterThan(0);
    expect(ok.receiverKind).toBe("simulated_internal");

    const rejected = await verifyIncomingWebhookDelivery({
      payload: payload.replace("15000", "15009"),
      signatureHeader: header,
      mode: "healthy",
    });
    expect(rejected.httpStatus).toBe(401);
    expect(rejected.outcome).toBe("signature_rejected");
    expect(rejected.signatureVerified).toBe(false);
  });

  it("labels sandbox secret fallback and throws when strict secret mode lacks env (L4)", () => {
    delete process.env.LEDGERGUARD_WEBHOOK_SECRET;
    delete process.env.LEDGERGUARD_STRICT_SECRET;

    const fallback = getWebhookSecretInfo();
    expect(fallback.isSandboxSecret).toBe(true);
    expect(fallback.source).toBe("sandbox_fallback");

    process.env.LEDGERGUARD_STRICT_SECRET = "true";
    expect(() => getWebhookSecretInfo()).toThrow(/LEDGERGUARD_WEBHOOK_SECRET/);

    process.env.LEDGERGUARD_WEBHOOK_SECRET = "whsec_custom_prod_secret_001";
    const configured = getWebhookSecretInfo();
    expect(configured.isSandboxSecret).toBe(false);
    expect(configured.source).toBe("environment");
  });
});

describe("Per-Session Sandbox Isolation, Analytics, CSV Safety & Rate Limiting (L3, 5B, 6C, 6D)", () => {
  it("isolates sessions completely and enforces LRU eviction (L3)", async () => {
    const store = new SandboxSessionStore(2);
    const s1 = store.getOrCreate(null);
    const s2 = store.getOrCreate(null);

    await s1.engine.executeTransfer(
      {
        sourceAccountId: "acct-treasury-1000",
        destinationAccountId: "acct-payout-3000",
        amountMinor: 10_000,
        description: "Session 1 Private Transfer",
        webhookMode: "healthy",
      },
      "idem_session_1_only",
      0
    );

    expect(s1.engine.getSnapshot().invariants.totalTransactions).toBe(3);
    expect(s2.engine.getSnapshot().invariants.totalTransactions).toBe(2);

    // Touch s1 so s2 becomes least recently used, then insert s3
    store.getOrCreate(s1.sessionId);
    const s3 = store.getOrCreate(null);

    expect(store.size()).toBe(2);
    expect(store.has(s1.sessionId)).toBe(true);
    expect(store.has(s3.sessionId)).toBe(true);
    expect(store.has(s2.sessionId)).toBe(false);
  });

  it("withholds p95 latency until N >= 20 samples and computes it accurately once reached (6C)", async () => {
    const engine = new LedgerGuardEngine({ seedDemoEvents: false });

    for (let i = 0; i < 19; i++) {
      await engine.executeTransfer(
        {
          sourceAccountId: "acct-treasury-1000",
          destinationAccountId: "acct-escrow-2000",
          amountMinor: 1_000,
          description: `Sample transfer #${i + 1}`,
          webhookMode: "healthy",
        },
        `idem_p95_sample_${String(i).padStart(3, "0")}`,
        0
      );
    }

    const beforeThreshold = engine.getAnalytics();
    expect(beforeThreshold.webhookAttemptSampleCount).toBe(19);
    expect(beforeThreshold.p95LatencyMs).toBeNull();

    await engine.executeTransfer(
      {
        sourceAccountId: "acct-treasury-1000",
        destinationAccountId: "acct-escrow-2000",
        amountMinor: 1_000,
        description: "Sample transfer #20",
        webhookMode: "healthy",
      },
      "idem_p95_sample_020",
      0
    );

    const atThreshold = engine.getAnalytics();
    expect(atThreshold.webhookAttemptSampleCount).toBe(20);
    expect(atThreshold.p95LatencyMs).not.toBeNull();
    expect(atThreshold.p95LatencyMs!).toBeGreaterThan(0);
  });

  it("neutralizes spreadsheet formula injection in CSV audit log exports (6D)", async () => {
    expect(neutralizeCsvCell("=SUM(A1:A5)")).toBe(`"'=SUM(A1:A5)"`);
    expect(neutralizeCsvCell("+cmd|' /C calc'!A0")).toBe(
      `"'` + `+cmd|' /C calc'!A0"`
    );
    expect(neutralizeCsvCell("-2+3")).toBe(`"'-2+3"`);
    expect(neutralizeCsvCell("@HYPERLINK(1)")).toBe(`"'@HYPERLINK(1)"`);
    expect(neutralizeCsvCell("\t=1+1")).toBe(`"'\t=1+1"`);
    expect(neutralizeCsvCell("\r=1+1")).toBe(`"'\r=1+1"`);

    const engine = new LedgerGuardEngine(false);
    await engine.executeTransfer(
      {
        sourceAccountId: "acct-treasury-1000",
        destinationAccountId: "acct-escrow-2000",
        amountMinor: 5_000,
        description: "=HYPERLINK(\"http://evil.example\")",
        webhookMode: "healthy",
      },
      "idem_csv_formula_01",
      0
    );

    const audit = engine.getAuditLogExport("sess-csv");
    const csv = buildAuditLogCsv({
      transactions: audit.transactions,
      webhookEvents: audit.webhookEvents,
      idempotencyKeys: audit.idempotencyKeys,
    });

    expect(csv).toContain(`"'=HYPERLINK(""http://evil.example"")"`);
  });

  it("enforces sliding-window rate limiting and throws 429 RATE_LIMITED with retryAfterSeconds (5B)", () => {
    const limiter = new SlidingWindowRateLimiter(3, 60_000);
    const t0 = 1_760_000_000_000;

    expect(assertWithinRateLimit(limiter, "client-a", t0).remaining).toBe(2);
    expect(assertWithinRateLimit(limiter, "client-a", t0 + 100).remaining).toBe(1);
    expect(assertWithinRateLimit(limiter, "client-a", t0 + 200).remaining).toBe(0);

    try {
      assertWithinRateLimit(limiter, "client-a", t0 + 300);
      expect.fail("Expected 429 rate limit error");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      const appErr = err as AppError;
      expect(appErr.statusCode).toBe(429);
      expect(appErr.code).toBe("RATE_LIMITED");
      expect(
        (appErr.details as { retryAfterSeconds: number }).retryAfterSeconds
      ).toBeGreaterThan(0);
    }

    // Window expires cleanly
    expect(
      assertWithinRateLimit(limiter, "client-a", t0 + 61_000).allowed
    ).toBe(true);
  });
});
