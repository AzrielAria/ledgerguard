export type AccountType = "asset" | "liability" | "revenue" | "escrow";

export interface LedgerAccount {
  id: string;
  code: string;
  name: string;
  accountType: AccountType;
  currency: "USD";
  balanceMinor: number; // Integer cents — zero floating-point drift
  allowNegative: boolean;
  createdAt: string;
}

export type EntryDirection = "debit" | "credit";

export interface LedgerEntry {
  id: string;
  transactionId: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  direction: EntryDirection;
  signedAmountMinor: number; // Negative for DEBIT, positive for CREDIT
  createdAt: string;
}

export interface JournalTransaction {
  id: string;
  idempotencyKey: string;
  referenceCode: string;
  description: string;
  currency: "USD";
  amountMinor: number;
  status: "committed" | "reversed";
  entries: LedgerEntry[];
  createdAt: string;
}

export type IdempotencyOutcome =
  | "created"
  | "replayed"
  | "replayed-concurrent";

export interface IdempotencyRecord {
  key: string;
  requestFingerprint: string;
  status: "in_progress" | "completed";
  transactionId?: string;
  hitCount: number;
  createdAt: string;
  lastSeenAt: string;
}

export type WebhookChaosMode = "healthy" | "flaky_500" | "timeout";

export type WebhookStatus = "pending" | "retrying" | "delivered" | "dead_letter";

export type WebhookReceiverKind = "simulated_internal";

export interface WebhookAttempt {
  attemptNumber: number;
  httpStatus: number | null;
  latencyMs: number; // Real measured elapsed ms via performance.now()
  backoffMs: number; // Production backoff schedule (1000, 4000, 16000)
  sandboxDelayMs: number; // Real bounded delay waited in sandbox (0, 40, 80, 160)
  productionScheduleLabel: string;
  receiverKind: WebhookReceiverKind;
  signatureVerified: boolean;
  outcome: "success" | "http_error" | "timeout" | "signature_rejected";
  errorMessage: string | null;
  attemptedAt: string;
}

export interface WebhookEvent {
  id: string;
  transactionId: string;
  eventType: "transfer.settled";
  endpointUrl: string;
  receiverKind: WebhookReceiverKind;
  isSandboxSecret: boolean;
  payloadJson: string;
  signatureHeader: string;
  status: WebhookStatus;
  attemptCount: number;
  maxAttempts: number;
  attempts: WebhookAttempt[];
  createdAt: string;
  deliveredAt: string | null;
}

export type TraceStage =
  | "request_received"
  | "idempotency_check"
  | "ledger_commit"
  | "webhook_dispatch"
  | "webhook_replay"
  | "idempotency_replay";

export type TraceStatus =
  | "waiting"
  | "running"
  | "success"
  | "failed"
  | "skipped";

export interface TraceEvent {
  id: string;
  transactionId: string;
  stage: TraceStage;
  status: TraceStatus;
  startedAt: string;
  durationMs: number;
  request?: Record<string, unknown>;
  response?: Record<string, unknown>;
  errorMessage?: string | null;
}

export interface TransactionTrace {
  transaction: JournalTransaction;
  idempotencyRecord: IdempotencyRecord | null;
  webhookEvent: WebhookEvent | null;
  events: TraceEvent[];
  replayCount: number;
  totalDurationMs: number;
}

export interface TransactionListItem extends JournalTransaction {
  webhookId: string | null;
  webhookStatus: WebhookStatus | null;
  replayCount: number;
  idempotencyHitCount: number;
  traceEventCount: number;
}

export interface LedgerAnalytics {
  totalTransactions: number;
  preventedDuplicateCharges: number;
  deadLetterCount: number;
  deliveredWebhookCount: number;
  webhookEventCount: number;
  webhookSuccessRate: number | null;
  webhookAttemptSampleCount: number;
  p95LatencyMs: number | null; // Strictly null when webhookAttemptSampleCount < 20
  p50LatencyMs: number | null;
  minSamplesForP95: number;
  isSandboxSecret: boolean;
  receiverKind: WebhookReceiverKind;
}

export interface TransferResult {
  transaction: JournalTransaction;
  webhookEvent: WebhookEvent;
  idempotencyStatus: IdempotencyOutcome;
  traceEventCount: number;
}
