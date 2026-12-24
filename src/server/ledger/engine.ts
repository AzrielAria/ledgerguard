import { createHash, randomBytes, randomUUID } from "node:crypto";
import type {
  IdempotencyRecord,
  JournalTransaction,
  LedgerAccount,
  LedgerAnalytics,
  LedgerEntry,
  TraceEvent,
  TransactionListItem,
  TransactionTrace,
  TransferResult,
  WebhookAttempt,
  WebhookChaosMode,
  WebhookEvent,
} from "@/server/domain/ledger.types";
import { AppError } from "@/server/http/errors";
import type { CreateTransferInput } from "@/server/validators/ledger.validator";
import {
  getWebhookSecretInfo,
  signWebhookPayload,
} from "@/server/webhooks/hmac";
import {
  verifyIncomingWebhookDelivery,
  verifyIncomingWebhookDeliverySync,
} from "@/server/webhooks/receiver";

const PRODUCTION_BACKOFF_SCHEDULE_MS = [1000, 4000, 16000] as const;
const PRODUCTION_SCHEDULE_LABEL = "1s → 4s → 16s";
const DEFAULT_SANDBOX_BACKOFF_MS = [40, 80, 160] as const;
const MIN_SAMPLES_FOR_P95 = 20;

function computeRequestFingerprint(input: {
  sourceAccountId: string;
  destinationAccountId: string;
  amountMinor: number;
  description: string;
}): string {
  const canonical = `${input.sourceAccountId}|${input.destinationAccountId}|${input.amountMinor}|${input.description}`;
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

function roundMs(elapsed: number): number {
  return Math.max(0.05, Number(elapsed.toFixed(2)));
}

function computePercentile(sortedAsc: number[], percentile: number): number {
  if (sortedAsc.length === 0) return 0;
  const idx = Math.min(
    sortedAsc.length - 1,
    Math.max(0, Math.ceil((percentile / 100) * sortedAsc.length) - 1)
  );
  return Number(sortedAsc[idx]!.toFixed(2));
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
  transactions: TransactionListItem[];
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
  analytics: LedgerAnalytics;
  sandbox: {
    sessionId: string;
    isSandboxSecret: boolean;
    receiverKind: "simulated_internal";
    storageMode: "session-memory-parity";
  };
}

export interface LedgerEngineOptions {
  seedDemoEvents?: boolean;
  sandboxBackoffMs?: readonly number[];
  timeoutSimulationMs?: number;
}

/**
 * Per-session in-memory parity engine mirroring `supabase/migrations/20261222000001_ledgerguard_schema.sql`:
 * - Strictly integer minor-unit arithmetic (zero floating-point drift)
 * - Balanced double-entry invariant (sum of signed entries === 0 on every commit)
 * - Promise-coalesced Idempotency-Key guard eliminating concurrent double-charge races
 * - Real internal HMAC-SHA256 webhook receiver verification with measured latency (`performance.now()`)
 * - Full per-transaction TraceEvent history (commits, concurrent/sequential replays, webhook retries & DLQ replays)
 */
export class LedgerGuardEngine {
  private accounts: LedgerAccount[] = [];
  private transactions: JournalTransaction[] = [];
  private idempotencyMap = new Map<
    string,
    {
      record: IdempotencyRecord;
      cachedResult?: Omit<TransferResult, "idempotencyStatus" | "traceEventCount">;
      inFlight?: Promise<
        Omit<TransferResult, "idempotencyStatus" | "traceEventCount">
      >;
    }
  >();
  private webhookEvents: WebhookEvent[] = [];
  private traceMap = new Map<string, TraceEvent[]>();
  private preventedDuplicates = 0;
  private readonly sandboxBackoffMs: readonly number[];
  private readonly timeoutSimulationMs: number;

  constructor(optionsOrSeed: boolean | LedgerEngineOptions = true) {
    const opts: LedgerEngineOptions =
      typeof optionsOrSeed === "boolean"
        ? { seedDemoEvents: optionsOrSeed }
        : optionsOrSeed;

    this.sandboxBackoffMs =
      opts.sandboxBackoffMs ?? DEFAULT_SANDBOX_BACKOFF_MS;
    this.timeoutSimulationMs = opts.timeoutSimulationMs ?? 45;
    this.reset(opts.seedDemoEvents ?? true);
  }

  reset(seedDemoEvents = true) {
    this.accounts = createInitialAccounts();
    this.transactions = [];
    this.idempotencyMap.clear();
    this.webhookEvents = [];
    this.traceMap.clear();
    this.preventedDuplicates = 0;

    if (seedDemoEvents) {
      this.seedInitialActivity();
    }
  }

  private appendTraceEvent(txId: string, event: TraceEvent) {
    const existing = this.traceMap.get(txId);
    if (existing) {
      existing.push(event);
    } else {
      this.traceMap.set(txId, [event]);
    }
  }

  private seedInitialActivity() {
    // Seed 1 settled transaction + 1 failed DLQ webhook using real synchronous HMAC verification
    const tx1 = this.commitAtomicSync(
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

    const tx2 = this.commitAtomicSync(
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

  private buildWebhookPayload(
    tx: JournalTransaction,
    eventId: string
  ): { payloadJson: string; endpointUrl: string; signatureHeader: string; isSandboxSecret: boolean } {
    const secretInfo = getWebhookSecretInfo();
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
    const signatureHeader = signWebhookPayload(payloadJson, secretInfo.secret);
    return {
      payloadJson,
      endpointUrl: "/api/v1/webhooks/receiver",
      signatureHeader,
      isSandboxSecret: secretInfo.isSandboxSecret,
    };
  }

  private dispatchWebhookSync(
    tx: JournalTransaction,
    mode: WebhookChaosMode,
    fixedEventId?: string
  ): WebhookEvent {
    const eventId = fixedEventId ?? `evt_${randomBytes(6).toString("hex")}`;
    const { payloadJson, endpointUrl, signatureHeader, isSandboxSecret } =
      this.buildWebhookPayload(tx, eventId);
    const maxAttempts = 3;
    const attempts: WebhookAttempt[] = [];
    const dispatchStart = performance.now();
    const dispatchStartedAt = new Date().toISOString();

    if (mode === "healthy") {
      const delivery = verifyIncomingWebhookDeliverySync({
        payload: payloadJson,
        signatureHeader,
        mode: "healthy",
        attemptNumber: 1,
      });
      attempts.push({
        attemptNumber: 1,
        httpStatus: delivery.httpStatus,
        latencyMs: delivery.latencyMs,
        backoffMs: 0,
        sandboxDelayMs: 0,
        productionScheduleLabel: PRODUCTION_SCHEDULE_LABEL,
        receiverKind: delivery.receiverKind,
        signatureVerified: delivery.signatureVerified,
        outcome: delivery.outcome,
        errorMessage: delivery.errorMessage,
        attemptedAt: delivery.receivedAt,
      });
    } else {
      for (let i = 1; i <= maxAttempts; i++) {
        const delivery = verifyIncomingWebhookDeliverySync({
          payload: payloadJson,
          signatureHeader,
          mode,
          attemptNumber: i,
        });
        attempts.push({
          attemptNumber: i,
          httpStatus: delivery.httpStatus,
          latencyMs: delivery.latencyMs,
          backoffMs: PRODUCTION_BACKOFF_SCHEDULE_MS[i - 1] ?? 16000,
          sandboxDelayMs: 0,
          productionScheduleLabel: PRODUCTION_SCHEDULE_LABEL,
          receiverKind: delivery.receiverKind,
          signatureVerified: delivery.signatureVerified,
          outcome: delivery.outcome,
          errorMessage: delivery.errorMessage,
          attemptedAt: delivery.receivedAt,
        });
      }
    }

    const delivered = attempts[attempts.length - 1]?.outcome === "success";
    const event: WebhookEvent = {
      id: eventId,
      transactionId: tx.id,
      eventType: "transfer.settled",
      endpointUrl: `${endpointUrl}?mode=${mode}`,
      receiverKind: "simulated_internal",
      isSandboxSecret,
      payloadJson,
      signatureHeader,
      status: delivered ? "delivered" : "dead_letter",
      attemptCount: attempts.length,
      maxAttempts,
      attempts,
      createdAt: dispatchStartedAt,
      deliveredAt: delivered ? new Date().toISOString() : null,
    };

    this.webhookEvents.unshift(event);
    this.appendTraceEvent(tx.id, {
      id: randomUUID(),
      transactionId: tx.id,
      stage: "webhook_dispatch",
      status: delivered ? "success" : "failed",
      startedAt: dispatchStartedAt,
      durationMs: roundMs(performance.now() - dispatchStart),
      request: {
        eventId,
        endpoint: event.endpointUrl,
        receiverKind: event.receiverKind,
        mode,
        signatureHeaderPreview: `${signatureHeader.slice(0, 28)}…`,
      },
      response: {
        status: event.status,
        attemptCount: event.attemptCount,
        lastHttpStatus: attempts[attempts.length - 1]?.httpStatus ?? null,
        lastLatencyMs: attempts[attempts.length - 1]?.latencyMs ?? null,
        productionSchedule: PRODUCTION_SCHEDULE_LABEL,
      },
      errorMessage: delivered
        ? null
        : (attempts[attempts.length - 1]?.errorMessage ?? "Moved to DLQ"),
    });

    return event;
  }

  private async dispatchWebhookAsync(
    tx: JournalTransaction,
    mode: WebhookChaosMode,
    fixedEventId?: string
  ): Promise<WebhookEvent> {
    const eventId = fixedEventId ?? `evt_${randomBytes(6).toString("hex")}`;
    const { payloadJson, endpointUrl, signatureHeader, isSandboxSecret } =
      this.buildWebhookPayload(tx, eventId);
    const maxAttempts = 3;
    const attempts: WebhookAttempt[] = [];
    const dispatchStart = performance.now();
    const dispatchStartedAt = new Date().toISOString();

    if (mode === "healthy") {
      const delivery = await verifyIncomingWebhookDelivery({
        payload: payloadJson,
        signatureHeader,
        mode: "healthy",
        attemptNumber: 1,
        timeoutSimulationMs: this.timeoutSimulationMs,
      });
      attempts.push({
        attemptNumber: 1,
        httpStatus: delivery.httpStatus,
        latencyMs: delivery.latencyMs,
        backoffMs: 0,
        sandboxDelayMs: 0,
        productionScheduleLabel: PRODUCTION_SCHEDULE_LABEL,
        receiverKind: delivery.receiverKind,
        signatureVerified: delivery.signatureVerified,
        outcome: delivery.outcome,
        errorMessage: delivery.errorMessage,
        attemptedAt: delivery.receivedAt,
      });
    } else {
      for (let i = 1; i <= maxAttempts; i++) {
        const sandboxWait = this.sandboxBackoffMs[i - 1] ?? 160;
        const delivery = await verifyIncomingWebhookDelivery({
          payload: payloadJson,
          signatureHeader,
          mode,
          attemptNumber: i,
          timeoutSimulationMs: this.timeoutSimulationMs,
        });

        attempts.push({
          attemptNumber: i,
          httpStatus: delivery.httpStatus,
          latencyMs: delivery.latencyMs,
          backoffMs: PRODUCTION_BACKOFF_SCHEDULE_MS[i - 1] ?? 16000,
          sandboxDelayMs: sandboxWait,
          productionScheduleLabel: PRODUCTION_SCHEDULE_LABEL,
          receiverKind: delivery.receiverKind,
          signatureVerified: delivery.signatureVerified,
          outcome: delivery.outcome,
          errorMessage: delivery.errorMessage,
          attemptedAt: delivery.receivedAt,
        });

        // Execute real bounded sandbox backoff delay between retry attempts
        if (sandboxWait > 0) {
          await new Promise((resolve) => setTimeout(resolve, sandboxWait));
        }
      }
    }

    const delivered = attempts[attempts.length - 1]?.outcome === "success";
    const event: WebhookEvent = {
      id: eventId,
      transactionId: tx.id,
      eventType: "transfer.settled",
      endpointUrl: `${endpointUrl}?mode=${mode}`,
      receiverKind: "simulated_internal",
      isSandboxSecret,
      payloadJson,
      signatureHeader,
      status: delivered ? "delivered" : "dead_letter",
      attemptCount: attempts.length,
      maxAttempts,
      attempts,
      createdAt: dispatchStartedAt,
      deliveredAt: delivered ? new Date().toISOString() : null,
    };

    this.webhookEvents.unshift(event);
    this.appendTraceEvent(tx.id, {
      id: randomUUID(),
      transactionId: tx.id,
      stage: "webhook_dispatch",
      status: delivered ? "success" : "failed",
      startedAt: dispatchStartedAt,
      durationMs: roundMs(performance.now() - dispatchStart),
      request: {
        eventId,
        endpoint: event.endpointUrl,
        receiverKind: event.receiverKind,
        mode,
        signatureHeaderPreview: `${signatureHeader.slice(0, 28)}…`,
      },
      response: {
        status: event.status,
        attemptCount: event.attemptCount,
        lastHttpStatus: attempts[attempts.length - 1]?.httpStatus ?? null,
        lastLatencyMs: attempts[attempts.length - 1]?.latencyMs ?? null,
        productionSchedule: PRODUCTION_SCHEDULE_LABEL,
        sandboxBackoffMs: attempts.map((a) => a.sandboxDelayMs),
      },
      errorMessage: delivered
        ? null
        : (attempts[attempts.length - 1]?.errorMessage ?? "Moved to DLQ"),
    });

    return event;
  }

  private commitLedgerCore(
    input: CreateTransferInput,
    idempotencyKey: string,
    requestStartedAt: string,
    requestStartPerf: number
  ): JournalTransaction {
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
        409,
        {
          reasonCode: "INSUFFICIENT_FUNDS",
          accountId: source.id,
          accountName: source.name,
          availableMinor: source.balanceMinor,
          requestedMinor: input.amountMinor,
        }
      );
    }

    const txId = randomUUID();
    const commitStart = performance.now();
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

    // Record ordered trace events for the primary request
    this.appendTraceEvent(txId, {
      id: randomUUID(),
      transactionId: txId,
      stage: "request_received",
      status: "success",
      startedAt: requestStartedAt,
      durationMs: roundMs(Math.max(0.05, commitStart - requestStartPerf)),
      request: {
        idempotencyKey,
        sourceAccountId: input.sourceAccountId,
        destinationAccountId: input.destinationAccountId,
        amountMinor: input.amountMinor,
        description: input.description,
        webhookMode: input.webhookMode,
      },
    });

    this.appendTraceEvent(txId, {
      id: randomUUID(),
      transactionId: txId,
      stage: "idempotency_check",
      status: "success",
      startedAt: now,
      durationMs: 0.1,
      request: {
        idempotencyKey,
        requestFingerprint: computeRequestFingerprint(input),
      },
      response: {
        outcome: "lock_acquired",
        existingTransactionId: null,
      },
    });

    this.appendTraceEvent(txId, {
      id: randomUUID(),
      transactionId: txId,
      stage: "ledger_commit",
      status: "success",
      startedAt: now,
      durationMs: roundMs(performance.now() - commitStart),
      response: {
        transactionId: txId,
        referenceCode,
        zeroSumDelta: 0,
        debitMinor: -input.amountMinor,
        creditMinor: input.amountMinor,
        sourceBalanceAfterMinor: source.balanceMinor,
        destinationBalanceAfterMinor: destination.balanceMinor,
      },
    });

    return transaction;
  }

  private commitAtomicSync(
    input: CreateTransferInput,
    idempotencyKey: string,
    fixedEventId?: string
  ): Omit<TransferResult, "idempotencyStatus" | "traceEventCount"> {
    const startPerf = performance.now();
    const startedAt = new Date().toISOString();
    const transaction = this.commitLedgerCore(
      input,
      idempotencyKey,
      startedAt,
      startPerf
    );
    const webhookEvent = this.dispatchWebhookSync(
      transaction,
      input.webhookMode,
      fixedEventId
    );
    return { transaction, webhookEvent };
  }

  private async commitAtomicAsync(
    input: CreateTransferInput,
    idempotencyKey: string,
    requestStartedAt: string,
    requestStartPerf: number
  ): Promise<Omit<TransferResult, "idempotencyStatus" | "traceEventCount">> {
    const transaction = this.commitLedgerCore(
      input,
      idempotencyKey,
      requestStartedAt,
      requestStartPerf
    );
    const webhookEvent = await this.dispatchWebhookAsync(
      transaction,
      input.webhookMode
    );
    return { transaction, webhookEvent };
  }

  /**
   * Executes a concurrency-safe, idempotent double-entry transfer.
   * Simultaneous duplicate requests with the same Idempotency-Key coalesce onto
   * the single in-flight commit and append replay events to that transaction's trace.
   */
  async executeTransfer(
    input: CreateTransferInput,
    idempotencyKey: string,
    artificialDelayMs = 15
  ): Promise<TransferResult> {
    const requestStartPerf = performance.now();
    const requestStartedAt = new Date().toISOString();
    const fingerprint = computeRequestFingerprint(input);
    const existing = this.idempotencyMap.get(idempotencyKey);

    if (existing) {
      if (existing.record.requestFingerprint !== fingerprint) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Idempotency-Key was already used with a different transfer payload (amount, accounts, or description mismatch).",
          422,
          {
            reasonCode: "PAYLOAD_MISMATCH",
            idempotencyKey,
          }
        );
      }

      existing.record.hitCount += 1;
      const hitNumber = existing.record.hitCount;
      existing.record.lastSeenAt = new Date().toISOString();
      this.preventedDuplicates += 1;

      if (existing.inFlight) {
        const result = await existing.inFlight;
        this.appendTraceEvent(result.transaction.id, {
          id: randomUUID(),
          transactionId: result.transaction.id,
          stage: "idempotency_replay",
          status: "success",
          startedAt: requestStartedAt,
          durationMs: roundMs(performance.now() - requestStartPerf),
          request: {
            idempotencyKey,
            hitNumber,
            mode: "replayed-concurrent",
          },
          response: {
            httpStatus: 200,
            idempotencyStatus: "replayed-concurrent",
            transactionId: result.transaction.id,
            balanceChanged: false,
          },
        });
        return {
          ...result,
          idempotencyStatus: "replayed-concurrent",
          traceEventCount: this.traceMap.get(result.transaction.id)?.length ?? 0,
        };
      }

      if (existing.cachedResult) {
        const txId = existing.cachedResult.transaction.id;
        this.appendTraceEvent(txId, {
          id: randomUUID(),
          transactionId: txId,
          stage: "idempotency_replay",
          status: "success",
          startedAt: requestStartedAt,
          durationMs: roundMs(performance.now() - requestStartPerf),
          request: {
            idempotencyKey,
            hitNumber,
            mode: "replayed",
          },
          response: {
            httpStatus: 200,
            idempotencyStatus: "replayed",
            transactionId: txId,
            balanceChanged: false,
          },
        });
        return {
          ...existing.cachedResult,
          idempotencyStatus: "replayed",
          traceEventCount: this.traceMap.get(txId)?.length ?? 0,
        };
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
      return this.commitAtomicAsync(
        input,
        idempotencyKey,
        requestStartedAt,
        requestStartPerf
      );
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

      return {
        ...committed,
        idempotencyStatus: "created",
        traceEventCount:
          this.traceMap.get(committed.transaction.id)?.length ?? 0,
      };
    } catch (error) {
      // Release lock if validation/business failure occurred before commit
      this.idempotencyMap.delete(idempotencyKey);
      throw error;
    }
  }

  /**
   * Re-signs a Dead-Letter Queue webhook with a fresh timestamp and verifies it
   * through the real internal receiver, measuring real latency and appending a
   * `webhook_replay` event to the linked transaction trace.
   */
  replayDeadLetterWebhook(eventId: string): WebhookEvent {
    const event = this.webhookEvents.find((e) => e.id === eventId);
    if (!event) {
      throw new AppError("NOT_FOUND", "Webhook event not found.", 404);
    }

    if (event.status === "delivered") {
      return { ...event, attempts: [...event.attempts] };
    }

    const secretInfo = getWebhookSecretInfo();
    const replayStart = performance.now();
    const replayStartedAt = new Date().toISOString();

    // Re-sign with fresh timestamp to satisfy 300s replay-window protection
    event.signatureHeader = signWebhookPayload(
      event.payloadJson,
      secretInfo.secret
    );
    event.isSandboxSecret = secretInfo.isSandboxSecret;

    const delivery = verifyIncomingWebhookDeliverySync({
      payload: event.payloadJson,
      signatureHeader: event.signatureHeader,
      mode: "healthy",
      attemptNumber: event.attempts.length + 1,
      secret: secretInfo.secret,
    });

    const nextAttemptNumber = event.attempts.length + 1;
    event.attempts.push({
      attemptNumber: nextAttemptNumber,
      httpStatus: delivery.httpStatus,
      latencyMs: delivery.latencyMs,
      backoffMs: 0,
      sandboxDelayMs: 0,
      productionScheduleLabel: PRODUCTION_SCHEDULE_LABEL,
      receiverKind: delivery.receiverKind,
      signatureVerified: delivery.signatureVerified,
      outcome: delivery.outcome,
      errorMessage: delivery.errorMessage,
      attemptedAt: delivery.receivedAt,
    });

    event.attemptCount = event.attempts.length;
    if (delivery.outcome === "success") {
      event.status = "delivered";
      event.deliveredAt = delivery.receivedAt;
    }

    this.appendTraceEvent(event.transactionId, {
      id: randomUUID(),
      transactionId: event.transactionId,
      stage: "webhook_replay",
      status: delivery.outcome === "success" ? "success" : "failed",
      startedAt: replayStartedAt,
      durationMs: roundMs(performance.now() - replayStart),
      request: {
        eventId: event.id,
        attemptNumber: nextAttemptNumber,
        receiverKind: delivery.receiverKind,
        reSigned: true,
      },
      response: {
        httpStatus: delivery.httpStatus,
        signatureVerified: delivery.signatureVerified,
        latencyMs: delivery.latencyMs,
        status: event.status,
      },
      errorMessage: delivery.errorMessage,
    });

    return { ...event, attempts: [...event.attempts] };
  }

  private annotateTransaction(tx: JournalTransaction): TransactionListItem {
    const webhook = this.webhookEvents.find((e) => e.transactionId === tx.id);
    const idem = this.idempotencyMap.get(tx.idempotencyKey)?.record;
    const traces = this.traceMap.get(tx.id) ?? [];
    const replayCount = traces.filter(
      (e) => e.stage === "idempotency_replay"
    ).length;

    return {
      ...tx,
      entries: tx.entries.map((e) => ({ ...e })),
      webhookId: webhook?.id ?? null,
      webhookStatus: webhook?.status ?? null,
      replayCount,
      idempotencyHitCount: idem?.hitCount ?? 1,
      traceEventCount: traces.length,
    };
  }

  listTransactions(filter?: {
    status?: string;
    q?: string;
  }): TransactionListItem[] {
    const status = filter?.status ?? "all";
    const query = (filter?.q ?? "").trim().toLowerCase();

    return this.transactions
      .map((tx) => this.annotateTransaction(tx))
      .filter((item) => {
        if (status === "committed" && item.status !== "committed") return false;
        if (status === "reversed" && item.status !== "reversed") return false;
        if (status === "delivered" && item.webhookStatus !== "delivered")
          return false;
        if (status === "dead_letter" && item.webhookStatus !== "dead_letter")
          return false;
        if (status === "replayed" && item.replayCount === 0) return false;

        if (!query) return true;
        const haystack = [
          item.id,
          item.referenceCode,
          item.idempotencyKey,
          item.description,
          ...item.entries.map((e) => `${e.accountCode} ${e.accountName}`),
        ]
          .join(" ")
          .toLowerCase();

        return haystack.includes(query);
      });
  }

  getTransactionTrace(transactionId: string): TransactionTrace | null {
    const tx = this.transactions.find((item) => item.id === transactionId);
    if (!tx) return null;

    const idempotencyRecord =
      this.idempotencyMap.get(tx.idempotencyKey)?.record ?? null;
    const webhookEvent =
      this.webhookEvents.find((e) => e.transactionId === tx.id) ?? null;
    const events = (this.traceMap.get(tx.id) ?? []).map((e) => ({ ...e }));
    const replayCount = events.filter(
      (e) => e.stage === "idempotency_replay"
    ).length;
    const totalDurationMs = Number(
      events.reduce((sum, e) => sum + e.durationMs, 0).toFixed(2)
    );

    return {
      transaction: { ...tx, entries: tx.entries.map((e) => ({ ...e })) },
      idempotencyRecord: idempotencyRecord ? { ...idempotencyRecord } : null,
      webhookEvent: webhookEvent
        ? { ...webhookEvent, attempts: [...webhookEvent.attempts] }
        : null,
      events,
      replayCount,
      totalDurationMs,
    };
  }

  getAnalytics(): LedgerAnalytics {
    const secretInfo = getWebhookSecretInfo();
    const deadLetterCount = this.webhookEvents.filter(
      (e) => e.status === "dead_letter"
    ).length;
    const deliveredWebhookCount = this.webhookEvents.filter(
      (e) => e.status === "delivered"
    ).length;
    const webhookEventCount = this.webhookEvents.length;

    const allLatencies = this.webhookEvents
      .flatMap((event) => event.attempts.map((a) => a.latencyMs))
      .filter((ms) => Number.isFinite(ms) && ms >= 0)
      .sort((a, b) => a - b);

    const sampleCount = allLatencies.length;
    const p95LatencyMs =
      sampleCount >= MIN_SAMPLES_FOR_P95
        ? computePercentile(allLatencies, 95)
        : null;
    const p50LatencyMs =
      sampleCount > 0 ? computePercentile(allLatencies, 50) : null;

    const webhookSuccessRate =
      webhookEventCount > 0
        ? Number(((deliveredWebhookCount / webhookEventCount) * 100).toFixed(1))
        : null;

    return {
      totalTransactions: this.transactions.length,
      preventedDuplicateCharges: this.preventedDuplicates,
      deadLetterCount,
      deliveredWebhookCount,
      webhookEventCount,
      webhookSuccessRate,
      webhookAttemptSampleCount: sampleCount,
      p95LatencyMs,
      p50LatencyMs,
      minSamplesForP95: MIN_SAMPLES_FOR_P95,
      isSandboxSecret: secretInfo.isSandboxSecret,
      receiverKind: "simulated_internal",
    };
  }

  getAuditLogExport(sessionId = "local") {
    return {
      exportedAt: new Date().toISOString(),
      sandboxSessionId: sessionId,
      storageMode: "session-memory-parity",
      receiverKind: "simulated_internal",
      accounts: this.accounts.map((a) => ({ ...a })),
      transactions: this.transactions.map((tx) => ({
        ...tx,
        entries: tx.entries.map((e) => ({ ...e })),
        traceEvents: (this.traceMap.get(tx.id) ?? []).map((ev) => ({ ...ev })),
      })),
      idempotencyKeys: [...this.idempotencyMap.values()].map((entry) => ({
        ...entry.record,
      })),
      webhookEvents: this.webhookEvents.map((e) => ({
        ...e,
        attempts: [...e.attempts],
      })),
      analytics: this.getAnalytics(),
    };
  }

  getSnapshot(sessionId = "local"): LedgerSnapshot {
    const ledgerZeroSumDelta = this.transactions.reduce(
      (txAcc, tx) =>
        txAcc +
        tx.entries.reduce((entryAcc, e) => entryAcc + e.signedAmountMinor, 0),
      0
    );

    const analytics = this.getAnalytics();

    return {
      accounts: this.accounts.map((a) => ({ ...a })),
      transactions: this.transactions
        .slice(0, 50)
        .map((tx) => this.annotateTransaction(tx)),
      idempotencyKeys: [...this.idempotencyMap.values()]
        .map((entry) => ({ ...entry.record }))
        .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
        .slice(0, 50),
      webhookEvents: this.webhookEvents
        .slice(0, 50)
        .map((e) => ({ ...e, attempts: [...e.attempts] })),
      invariants: {
        ledgerZeroSumDelta,
        isBalanced: ledgerZeroSumDelta === 0,
        totalTransactions: analytics.totalTransactions,
        preventedDuplicateCharges: analytics.preventedDuplicateCharges,
        deadLetterCount: analytics.deadLetterCount,
        deliveredWebhookCount: analytics.deliveredWebhookCount,
      },
      analytics,
      sandbox: {
        sessionId,
        isSandboxSecret: analytics.isSandboxSecret,
        receiverKind: "simulated_internal",
        storageMode: "session-memory-parity",
      },
    };
  }
}

// Legacy helper kept for tests/scripts; API routes use per-session store in sandbox-session.ts
const ENGINE_SYMBOL = Symbol.for("ledgerguard.sandbox.engine.v1");

export function getLedgerEngine(): LedgerGuardEngine {
  const g = globalThis as Record<symbol, LedgerGuardEngine | undefined>;
  if (!g[ENGINE_SYMBOL]) {
    g[ENGINE_SYMBOL] = new LedgerGuardEngine(true);
  }
  return g[ENGINE_SYMBOL];
}
