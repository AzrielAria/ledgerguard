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

export interface WebhookAttempt {
  attemptNumber: number;
  httpStatus: number | null;
  latencyMs: number;
  backoffMs: number;
  outcome: "success" | "http_error" | "timeout" | "signature_rejected";
  errorMessage: string | null;
  attemptedAt: string;
}

export interface WebhookEvent {
  id: string;
  transactionId: string;
  eventType: "transfer.settled";
  endpointUrl: string;
  payloadJson: string;
  signatureHeader: string;
  status: WebhookStatus;
  attemptCount: number;
  maxAttempts: number;
  attempts: WebhookAttempt[];
  createdAt: string;
  deliveredAt: string | null;
}

export interface TransferResult {
  transaction: JournalTransaction;
  webhookEvent: WebhookEvent;
  idempotencyStatus: IdempotencyOutcome;
}
