import { describe, expect, it } from "vitest";
import { LedgerGuardEngine } from "@/server/ledger/engine";
import {
  signWebhookPayload,
  verifyWebhookSignature,
} from "@/server/webhooks/hmac";

describe("LedgerGuardEngine — Double-Entry & Concurrency Invariants", () => {
  it("coalesces 10 simultaneous duplicate requests into strictly 1 atomic debit ($0 double-charge)", async () => {
    const engine = new LedgerGuardEngine(false);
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

  it("promotes exhausted 500 webhook retries to Dead-Letter Queue and recovers on 1-click replay", async () => {
    const engine = new LedgerGuardEngine(false);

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

    expect(res.webhookEvent.status).toBe("dead_letter");
    expect(res.webhookEvent.attempts).toHaveLength(3);
    expect(engine.getSnapshot().invariants.deadLetterCount).toBe(1);

    const replayed = engine.replayDeadLetterWebhook(res.webhookEvent.id);
    expect(replayed.status).toBe("delivered");
    expect(replayed.attempts).toHaveLength(4);
    expect(engine.getSnapshot().invariants.deadLetterCount).toBe(0);
  });
});

describe("HMAC-SHA256 Constant-Time Webhook Verification", () => {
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

    // 1-byte payload mutation must fail
    const tampered = verifyWebhookSignature({
      payload: payload.replace("25000", "25001"),
      signatureHeader: header,
      secret: "whsec_test_secret",
      toleranceSeconds: 300,
      nowSeconds: ts + 15,
    });
    expect(tampered.valid).toBe(false);

    // Replay outside 300s window must fail
    const expired = verifyWebhookSignature({
      payload,
      signatureHeader: header,
      secret: "whsec_test_secret",
      toleranceSeconds: 300,
      nowSeconds: ts + 900,
    });
    expect(expired.valid).toBe(false);
  });
});
