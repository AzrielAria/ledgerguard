import { createHash, randomBytes, randomUUID } from "node:crypto";
import type {
  IdempotencyRecord,
  JournalTransaction,
  LedgerAccount,
  LedgerEntry,
  TransferResult,
  WebhookAttempt,
  WebhookChaosMode,
  WebhookEvent,
} from "@/server/domain/ledger.types";
import { AppError } from "@/server/http/errors";
import type { CreateTransferInput } from "@/server/validators/ledger.validator";
import { signWebhookPayload } from "@/server/webhooks/hmac";

const BACKOFF_SCHEDULE_MS = [1000, 4000, 16000];

function computeRequestFingerprint(input: {
  sourceAccountId: string;
  destinationAccountId: string;
  amountMinor: number;
  description: string;
}): string {
  const canonical = `${input.sourceAccountId}|${input.destinationAccountId}|${input.amountMinor}|${input.description}`;
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

function createInitialAccounts(): LedgerAccount[] {
  const now = "2026-12-20T09:00:00.000Z";
  return [
    {
      id: "acct-treasury-1000",
      code: "ACCT-1000",
      name: "Treasury Operating Cash",
      accountType: "asset",
      currency: "USD",
      balanceMinor: 12_500_000, // $125,000.00
      allowNegative: false,
      createdAt: now,
    },
    {
      id: "acct-escrow-2000",
      code: "ACCT-2000",
      name: "Merchant Escrow Pool",
      accountType: "escrow",
      currency: "USD",
      balanceMinor: 4_850_000, // $48,500.00
      allowNegative: false,
      createdAt: now,
    },
    {
      id: "acct-payout-3000",
      code: "ACCT-3000",
      name: "Vendor Payout Vault",
      accountType: "liability",
      currency: "USD",
      balanceMinor: 1_820_000, // $18,200.00
      allowNegative: false,
      createdAt: now,
    },
    {
      id: "acct-revenue-4000",
      code: "ACCT-4000",
      name: "Platform Fee Revenue",
      accountType: "revenue",
      currency: "USD",
      balanceMinor: 830_000, // $8,300.00
      allowNegative: false,
      createdAt: now,
    },
  ];
}

export interface LedgerSnapshot {
  accounts: LedgerAccount[];
  transactions: JournalTransaction[];
  idempotencyKeys: IdempotencyRecord[];
  webhookEvents: WebhookEvent[];
  invariants: {
    ledgerZeroSumDelta: number;
    isBalanced: boolean;
    totalTransactions: number;
    preventedDuplicateCharges: number;
    deadLetterCount: number;
    deliveredWebhookCount: number;
  };
}

/**
 * In-memory parity engine mirroring our Postgres `commit_double_entry_transfer` RPC:
 * - Strictly integer minor-unit arithmetic (zero floating-point drift)
 * - Balanced double-entry invariant (sum of signed entries === 0 on every commit)
 * - Promise-coalesced Idempotency-Key guard eliminating concurrent double-charge races
 * - HMAC-SHA256 signed webhook delivery with exponential backoff & Dead-Letter Queue
 */
export class LedgerGuardEngine {
  private accounts: LedgerAccount[] = [];
  private transactions: JournalTransaction[] = [];
  private idempotencyMap = new Map<
    string,
    {
      record: IdempotencyRecord;
      cachedResult?: Omit<TransferResult, "idempotencyStatus">;
      inFlight?: Promise<Omit<TransferResult, "idempotencyStatus">>;
    }
  >();
  private webhookEvents: WebhookEvent[] = [];
  private preventedDuplicates = 0;

  constructor(seedDemoEvents = true) {
    this.reset(seedDemoEvents);
  }

  reset(seedDemoEvents = true) {
    this.accounts = createInitialAccounts();
    this.transactions = [];
    this.idempotencyMap.clear();
    this.webhookEvents = [];
    this.preventedDuplicates = 0;

    if (seedDemoEvents) {
      this.seedInitialActivity();
    }
  }

  private seedInitialActivity() {
    // Seed 1 settled transaction + 1 failed DLQ webhook so recruiters immediately see real data
    const tx1 = this.commitAtomicInternal(
      {
        sourceAccountId: "acct-treasury-1000",
        destinationAccountId: "acct-escrow-2000",
        amountMinor: 250_000, // $2,500.00
        description: "Merchant Batch Settlement #INV-2026-084",
        webhookMode: "healthy",
      },
      "idem_seed_settlement_084",
      "evt_a10000000001"
    );
    this.idempotencyMap.set("idem_seed_settlement_084", {
      record: {
        key: "idem_seed_settlement_084",
        requestFingerprint: computeRequestFingerprint({
          sourceAccountId: "acct-treasury-1000",
          destinationAccountId: "acct-escrow-2000",
          amountMinor: 250_000,
          description: "Merchant Batch Settlement #INV-2026-084",
        }),
        status: "completed",
        transactionId: tx1.transaction.id,
        hitCount: 1,
        createdAt: tx1.transaction.createdAt,
        lastSeenAt: tx1.transaction.createdAt,
      },
      cachedResult: tx1,
    });

    const tx2 = this.commitAtomicInternal(
      {
        sourceAccountId: "acct-escrow-2000",
        destinationAccountId: "acct-payout-3000",
        amountMinor: 125_000, // $1,250.00
        description: "Vendor Payout #PO-2026-119 (Partner Webhook Down)",
        webhookMode: "flaky_500",
      },
      "idem_seed_payout_119",
      "evt_a10000000002"
    );
    this.idempotencyMap.set("idem_seed_payout_119", {
      record: {
        key: "idem_seed_payout_119",
        requestFingerprint: computeRequestFingerprint({
          sourceAccountId: "acct-escrow-2000",
          destinationAccountId: "acct-payout-3000",
          amountMinor: 125_000,
          description: "Vendor Payout #PO-2026-119 (Partner Webhook Down)",
        }),
        status: "completed",
        transactionId: tx2.transaction.id,
        hitCount: 1,
        createdAt: tx2.transaction.createdAt,
        lastSeenAt: tx2.transaction.createdAt,
      },
      cachedResult: tx2,
    });
  }

  private assertZeroSumEntries(entries: LedgerEntry[]) {
    const sum = entries.reduce((acc, entry) => acc + entry.signedAmountMinor, 0);
    if (sum !== 0) {
      throw new AppError(
        "INTERNAL_ERROR",
        `Double-entry invariant violated: journal sum=${sum}.`,
        500
      );
    }
  }

  private dispatchWebhook(
    tx: JournalTransaction,
    mode: WebhookChaosMode,
    fixedEventId?: string
  ): WebhookEvent {
    const eventId = fixedEventId ?? `evt_${randomBytes(6).toString("hex")}`;
    const payloadObj = {
      id: eventId,
      type: "transfer.settled" as const,
      createdAt: tx.createdAt,
      data: {
        transactionId: tx.id,
        referenceCode: tx.referenceCode,
        idempotencyKey: tx.idempotencyKey,
        amountMinor: tx.amountMinor,
        currency: tx.currency,
        description: tx.description,
      },
    };
    const payloadJson = JSON.stringify(payloadObj);
    const signatureHeader = signWebhookPayload(payloadJson);
    const endpointUrl =
      mode === "healthy"
        ? "https://partner.example/webhooks/ledgerguard"
        : mode === "flaky_500"
          ? "https://flaky-partner.example/webhooks/500"
          : "https://slow-partner.example/webhooks/timeout";

    const attempts: WebhookAttempt[] = [];
    const maxAttempts = 3;

    if (mode === "healthy") {
      attempts.push({
        attemptNumber: 1,
        httpStatus: 200,
        latencyMs: 42,
        backoffMs: 0,
        outcome: "success",
        errorMessage: null,
        attemptedAt: new Date().toISOString(),
      });
    } else {
      for (let i = 1; i <= maxAttempts; i++) {
        attempts.push({
          attemptNumber: i,
          httpStatus: mode === "flaky_500" ? 500 : 504,
          latencyMs: mode === "flaky_500" ? 185 + i * 24 : 5000,
          backoffMs: BACKOFF_SCHEDULE_MS[i - 1] ?? 16000,
          outcome: mode === "flaky_500" ? "http_error" : "timeout",
          errorMessage:
            mode === "flaky_500"
              ? `HTTP 500 Upstream Service Unavailable (scheduled backoff ${BACKOFF_SCHEDULE_MS[i - 1]}ms)`
              : `Upstream socket timed out after 5000ms (scheduled backoff ${BACKOFF_SCHEDULE_MS[i - 1]}ms)`,
          attemptedAt: new Date().toISOString(),
        });
      }
    }

    const event: WebhookEvent = {
      id: eventId,
      transactionId: tx.id,
      eventType: "transfer.settled",
      endpointUrl,
      payloadJson,
      signatureHeader,
      status: mode === "healthy" ? "delivered" : "dead_letter",
      attemptCount: attempts.length,
      maxAttempts,
      attempts,
      createdAt: new Date().toISOString(),
      deliveredAt: mode === "healthy" ? new Date().toISOString() : null,
    };

    this.webhookEvents.unshift(event);
    return event;
  }

  private commitAtomicInternal(
    input: CreateTransferInput,
    idempotencyKey: string,
    fixedEventId?: string
  ): Omit<TransferResult, "idempotencyStatus"> {
    const source = this.accounts.find((a) => a.id === input.sourceAccountId);
    const destination = this.accounts.find(
      (a) => a.id === input.destinationAccountId
    );

    if (!source || !destination) {
      throw new AppError(
        "NOT_FOUND",
        "One or both ledger accounts were not found.",
        404
      );
    }

    if (!source.allowNegative && source.balanceMinor < input.amountMinor) {
      throw new AppError(
        "CONFLICT",
        `Insufficient funds in ${source.name} (available: $${(source.balanceMinor / 100).toFixed(2)}).`,
        409
      );
    }

    const txId = randomUUID();
    const now = new Date().toISOString();
    const referenceCode = `TX-${randomBytes(3).toString("hex").toUpperCase()}`;

    const entries: LedgerEntry[] = [
      {
        id: randomUUID(),
        transactionId: txId,
        accountId: source.id,
        accountCode: source.code,
        accountName: source.name,
        direction: "debit",
        signedAmountMinor: -input.amountMinor,
        createdAt: now,
      },
      {
        id: randomUUID(),
        transactionId: txId,
        accountId: destination.id,
        accountCode: destination.code,
        accountName: destination.name,
        direction: "credit",
        signedAmountMinor: input.amountMinor,
        createdAt: now,
      },
    ];

    this.assertZeroSumEntries(entries);

    // Apply integer minor-unit updates atomically
    source.balanceMinor -= input.amountMinor;
    destination.balanceMinor += input.amountMinor;

    const transaction: JournalTransaction = {
      id: txId,
      idempotencyKey,
      referenceCode,
      description: input.description,
      currency: "USD",
      amountMinor: input.amountMinor,
      status: "committed",
      entries,
      createdAt: now,
    };

    this.transactions.unshift(transaction);
    const webhookEvent = this.dispatchWebhook(
      transaction,
      input.webhookMode,
      fixedEventId
    );

    return { transaction, webhookEvent };
  }

  /**
   * Executes a concurrency-safe, idempotent double-entry transfer.
   * Simultaneous duplicate requests with the same Idempotency-Key coalesce onto
   * the single in-flight commit — preventing double charges even under microsecond races.
   */
  async executeTransfer(
    input: CreateTransferInput,
    idempotencyKey: string,
    artificialDelayMs = 15
  ): Promise<TransferResult> {
    const fingerprint = computeRequestFingerprint(input);
    const existing = this.idempotencyMap.get(idempotencyKey);

    if (existing) {
      if (existing.record.requestFingerprint !== fingerprint) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Idempotency-Key was already used with a different transfer payload (amount, accounts, or description mismatch).",
          422
        );
      }

      existing.record.hitCount += 1;
      existing.record.lastSeenAt = new Date().toISOString();
      this.preventedDuplicates += 1;

      if (existing.inFlight) {
        const result = await existing.inFlight;
        return { ...result, idempotencyStatus: "replayed-concurrent" };
      }

      if (existing.cachedResult) {
        return { ...existing.cachedResult, idempotencyStatus: "replayed" };
      }
    }

    const now = new Date().toISOString();
    const record: IdempotencyRecord = {
      key: idempotencyKey,
      requestFingerprint: fingerprint,
      status: "in_progress",
      hitCount: 1,
      createdAt: now,
      lastSeenAt: now,
    };

    const commitPromise = (async () => {
      if (artificialDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, artificialDelayMs));
      }
      return this.commitAtomicInternal(input, idempotencyKey);
    })();

    this.idempotencyMap.set(idempotencyKey, {
      record,
      inFlight: commitPromise,
    });

    try {
      const committed = await commitPromise;
      record.status = "completed";
      record.transactionId = committed.transaction.id;
      record.lastSeenAt = new Date().toISOString();

      this.idempotencyMap.set(idempotencyKey, {
        record,
        cachedResult: committed,
      });

      return { ...committed, idempotencyStatus: "created" };
    } catch (error) {
      // Release lock if validation/business failure occurred before commit
      this.idempotencyMap.delete(idempotencyKey);
      throw error;
    }
  }

  replayDeadLetterWebhook(eventId: string): WebhookEvent {
    const event = this.webhookEvents.find((e) => e.id === eventId);
    if (!event) {
      throw new AppError("NOT_FOUND", "Webhook event not found.", 404);
    }

    if (event.status === "delivered") {
      return event;
    }

    // Re-sign with fresh timestamp to satisfy replay-window protection
    event.signatureHeader = signWebhookPayload(event.payloadJson);
    const nextAttemptNumber = event.attempts.length + 1;
    const now = new Date().toISOString();

    event.attempts.push({
      attemptNumber: nextAttemptNumber,
      httpStatus: 200,
      latencyMs: 38,
      backoffMs: 0,
      outcome: "success",
      errorMessage: null,
      attemptedAt: now,
    });

    event.attemptCount = event.attempts.length;
    event.status = "delivered";
    event.deliveredAt = now;

    return { ...event, attempts: [...event.attempts] };
  }

  getSnapshot(): LedgerSnapshot {
    const ledgerZeroSumDelta = this.transactions.reduce(
      (txAcc, tx) =>
        txAcc +
        tx.entries.reduce((entryAcc, e) => entryAcc + e.signedAmountMinor, 0),
      0
    );

    const deadLetterCount = this.webhookEvents.filter(
      (e) => e.status === "dead_letter"
    ).length;
    const deliveredWebhookCount = this.webhookEvents.filter(
      (e) => e.status === "delivered"
    ).length;

    return {
      accounts: this.accounts.map((a) => ({ ...a })),
      transactions: this.transactions.slice(0, 25),
      idempotencyKeys: [...this.idempotencyMap.values()]
        .map((entry) => ({ ...entry.record }))
        .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
        .slice(0, 25),
      webhookEvents: this.webhookEvents.slice(0, 25),
      invariants: {
        ledgerZeroSumDelta,
        isBalanced: ledgerZeroSumDelta === 0,
        totalTransactions: this.transactions.length,
        preventedDuplicateCharges: this.preventedDuplicates,
        deadLetterCount,
        deliveredWebhookCount,
      },
    };
  }
}

// Process-global singleton key shared safely across all Next.js Route Handlers
const ENGINE_SYMBOL = Symbol.for("ledgerguard.sandbox.engine.v1");

export function getLedgerEngine(): LedgerGuardEngine {
  const g = globalThis as Record<symbol, LedgerGuardEngine | undefined>;
  if (!g[ENGINE_SYMBOL]) {
    g[ENGINE_SYMBOL] = new LedgerGuardEngine(true);
  }
  return g[ENGINE_SYMBOL];
}
