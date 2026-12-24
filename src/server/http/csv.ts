import type {
  IdempotencyRecord,
  JournalTransaction,
  WebhookEvent,
} from "@/server/domain/ledger.types";

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (CSV/DDE injection) by prefixing
 * cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a single quote (`'`),
 * then applying standard RFC 4180 CSV escaping.
 */
export function neutralizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  const escaped = safe.replaceAll('"', '""');
  if (
    escaped.includes(",") ||
    escaped.includes('"') ||
    escaped.includes("\n") ||
    escaped.includes("\r") ||
    safe !== raw
  ) {
    return `"${escaped}"`;
  }
  return escaped;
}

export function buildAuditLogCsv(params: {
  transactions: JournalTransaction[];
  webhookEvents: WebhookEvent[];
  idempotencyKeys: IdempotencyRecord[];
}): string {
  const webhookByTx = new Map<string, WebhookEvent>();
  for (const event of params.webhookEvents) {
    if (!webhookByTx.has(event.transactionId)) {
      webhookByTx.set(event.transactionId, event);
    }
  }

  const idemByKey = new Map<string, IdempotencyRecord>();
  for (const record of params.idempotencyKeys) {
    idemByKey.set(record.key, record);
  }

  const headers = [
    "created_at",
    "transaction_id",
    "reference_code",
    "idempotency_key",
    "description",
    "debit_account",
    "credit_account",
    "amount_minor",
    "amount_usd",
    "ledger_status",
    "idempotency_hits",
    "webhook_id",
    "webhook_status",
    "webhook_attempts",
  ];

  const rows = params.transactions.map((tx) => {
    const debit = tx.entries.find((e) => e.direction === "debit");
    const credit = tx.entries.find((e) => e.direction === "credit");
    const webhook = webhookByTx.get(tx.id);
    const idem = idemByKey.get(tx.idempotencyKey);

    return [
      tx.createdAt,
      tx.id,
      tx.referenceCode,
      tx.idempotencyKey,
      tx.description,
      debit ? `${debit.accountCode} ${debit.accountName}` : "",
      credit ? `${credit.accountCode} ${credit.accountName}` : "",
      tx.amountMinor,
      (tx.amountMinor / 100).toFixed(2),
      tx.status,
      idem?.hitCount ?? 1,
      webhook?.id ?? "",
      webhook?.status ?? "",
      webhook?.attemptCount ?? 0,
    ]
      .map(neutralizeCsvCell)
      .join(",");
  });

  return [headers.join(","), ...rows].join("\r\n");
}
