"use client";

import { Check, Copy, Loader2, RefreshCw, Send } from "lucide-react";
import { type FormEvent, useState, useSyncExternalStore } from "react";
import { useT } from "@/lib/copy";
import type {
  LedgerAccount,
  WebhookChaosMode,
  WebhookEvent,
} from "@/server/domain/ledger.types";
import { cn } from "@/lib/utils";

export type PlaygroundEndpointId =
  | "post_transfers"
  | "get_ledger"
  | "get_transactions"
  | "post_verify"
  | "post_replay"
  | "get_health";

export interface PlaygroundRequestSpec {
  endpointId: PlaygroundEndpointId;
  method: "GET" | "POST";
  path: string;
  headers: Record<string, string>;
  bodyJson?: string;
}

interface EndpointFormProps {
  accounts: LedgerAccount[];
  webhookEvents: WebhookEvent[];
  busy: boolean;
  onExecute: (spec: PlaygroundRequestSpec) => Promise<void>;
}

const subscribeNoop = () => () => {};

function useOrigin(): string {
  return useSyncExternalStore(
    subscribeNoop,
    () => window.location.origin,
    () => "http://localhost:3000"
  );
}

function escapeSingleQuotedShell(value: string): string {
  return value.replaceAll("'", "'\"'\"'");
}

export function buildCurlCommand(
  origin: string,
  spec: PlaygroundRequestSpec
): string {
  const lines = [`curl -i -X ${spec.method} '${origin}${spec.path}'`];
  for (const [k, v] of Object.entries(spec.headers)) {
    lines.push(`  -H '${k}: ${escapeSingleQuotedShell(v)}'`);
  }
  if (spec.bodyJson) {
    lines.push(`  -d '${escapeSingleQuotedShell(spec.bodyJson)}'`);
  }
  return lines.join(" \\\n");
}

export function EndpointForm({
  accounts,
  webhookEvents,
  busy,
  onExecute,
}: EndpointFormProps) {
  const t = useT();
  const origin = useOrigin();

  const [endpointId, setEndpointId] =
    useState<PlaygroundEndpointId>("post_transfers");

  // POST /api/v1/transfers fields
  const [sourceAccountId, setSourceAccountId] = useState("acct-treasury-1000");
  const [destinationAccountId, setDestinationAccountId] =
    useState("acct-payout-3000");
  const [amountMinor, setAmountMinor] = useState("25000");
  const [description, setDescription] = useState(
    "Playground Settlement #PG-001"
  );
  const [webhookMode, setWebhookMode] = useState<WebhookChaosMode>("healthy");
  const [idemKey, setIdemKey] = useState("idem_playground_transfer_001");

  // GET /api/v1/transactions fields
  const [txStatus, setTxStatus] = useState("all");
  const [txQuery, setTxQuery] = useState("");

  // POST /api/v1/webhooks/verify fields
  const [verifyPayloadEdit, setVerifyPayloadEdit] = useState<string | null>(
    null
  );
  const [verifyHeaderEdit, setVerifyHeaderEdit] = useState<string | null>(null);

  // POST /api/v1/webhooks/events/:id/replay field
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  const [copiedCurl, setCopiedCurl] = useState(false);

  const defaultEvent =
    webhookEvents.find((e) => e.status === "dead_letter") ??
    webhookEvents[0] ??
    null;
  const activeEventId = selectedEventId ?? defaultEvent?.id ?? "evt_a10000000002";
  const activeVerifyPayload =
    verifyPayloadEdit ??
    webhookEvents[0]?.payloadJson ??
    '{"id":"evt_demo","type":"transfer.settled","data":{"amountMinor":25000}}';
  const activeVerifyHeader =
    verifyHeaderEdit ??
    webhookEvents[0]?.signatureHeader ??
    "t=1760000000,v1=0000000000000000";

  const currentSpec: PlaygroundRequestSpec = ((): PlaygroundRequestSpec => {
    switch (endpointId) {
      case "post_transfers": {
        const parsedAmount = Number.parseInt(amountMinor, 10);
        const payload = {
          sourceAccountId,
          destinationAccountId,
          amountMinor: Number.isFinite(parsedAmount) ? parsedAmount : 0,
          description,
          webhookMode,
        };
        return {
          endpointId,
          method: "POST",
          path: "/api/v1/transfers",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idemKey,
          },
          bodyJson: JSON.stringify(payload),
        };
      }
      case "get_ledger":
        return {
          endpointId,
          method: "GET",
          path: "/api/v1/ledger",
          headers: {},
        };
      case "get_transactions": {
        const params = new URLSearchParams();
        if (txStatus !== "all") params.set("status", txStatus);
        if (txQuery.trim()) params.set("q", txQuery.trim());
        const qs = params.toString();
        return {
          endpointId,
          method: "GET",
          path: qs ? `/api/v1/transactions?${qs}` : "/api/v1/transactions",
          headers: {},
        };
      }
      case "post_verify":
        return {
          endpointId,
          method: "POST",
          path: "/api/v1/webhooks/verify",
          headers: { "Content-Type": "application/json" },
          bodyJson: JSON.stringify({
            payload: activeVerifyPayload,
            signatureHeader: activeVerifyHeader,
            toleranceSeconds: 300,
          }),
        };
      case "post_replay":
        return {
          endpointId,
          method: "POST",
          path: `/api/v1/webhooks/events/${activeEventId}/replay`,
          headers: {},
        };
      case "get_health":
        return {
          endpointId,
          method: "GET",
          path: "/api/v1/health",
          headers: {},
        };
    }
  })();

  const curlText = buildCurlCommand(origin, currentSpec);

  function applyPreset(
    preset: "valid" | "409" | "422_mismatch" | "422_invalid"
  ) {
    setEndpointId("post_transfers");
    if (preset === "valid") {
      setSourceAccountId("acct-treasury-1000");
      setDestinationAccountId("acct-payout-3000");
      setAmountMinor("25000");
      setDescription("Playground Settlement #PG-201");
      setWebhookMode("healthy");
      setIdemKey(`idem_pg_valid_${Date.now()}`);
    } else if (preset === "409") {
      // Revenue account starts with $8,300 -> requesting $95,000 triggers real 409
      setSourceAccountId("acct-revenue-4000");
      setDestinationAccountId("acct-treasury-1000");
      setAmountMinor("9500000");
      setDescription("Overdraft Guard Verification (409)");
      setWebhookMode("healthy");
      setIdemKey(`idem_pg_overdraft_${Date.now()}`);
    } else if (preset === "422_mismatch") {
      // Reuse seeded key `idem_seed_settlement_084` with mutated amount -> real 422!
      setSourceAccountId("acct-treasury-1000");
      setDestinationAccountId("acct-escrow-2000");
      setAmountMinor("99900");
      setDescription("Merchant Batch Settlement #INV-2026-084");
      setWebhookMode("healthy");
      setIdemKey("idem_seed_settlement_084");
    } else {
      // Same source and destination -> real Zod 422 validation error
      setSourceAccountId("acct-treasury-1000");
      setDestinationAccountId("acct-treasury-1000");
      setAmountMinor("50");
      setDescription("x");
      setWebhookMode("healthy");
      setIdemKey(`idem_pg_invalid_${Date.now()}`);
    }
  }

  async function handleCopyCurl() {
    try {
      await navigator.clipboard.writeText(curlText);
      setCopiedCurl(true);
      window.setTimeout(() => setCopiedCurl(false), 1800);
    } catch {
      // clipboard unavailable
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void onExecute(currentSpec);
  }

  const endpoints: {
    id: PlaygroundEndpointId;
    method: "GET" | "POST";
    label: string;
  }[] = [
    { id: "post_transfers", method: "POST", label: "/api/v1/transfers" },
    { id: "get_ledger", method: "GET", label: "/api/v1/ledger" },
    { id: "get_transactions", method: "GET", label: "/api/v1/transactions" },
    { id: "post_verify", method: "POST", label: "/api/v1/webhooks/verify" },
    {
      id: "post_replay",
      method: "POST",
      label: "/api/v1/webhooks/events/:id/replay",
    },
    { id: "get_health", method: "GET", label: "/api/v1/health" },
  ];

  return (
    <div className="space-y-4">
      {/* Endpoint Selector */}
      <section className="rounded-lg border lg-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-ink">
          {t("apiEndpointsHeading")}
        </h2>
        <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
          {endpoints.map((ep) => {
            const active = endpointId === ep.id;
            return (
              <button
                key={ep.id}
                type="button"
                onClick={() => setEndpointId(ep.id)}
                aria-pressed={active}
                className={cn(
                  "lg-transition flex min-h-[44px] items-center gap-2 rounded border px-3 py-2 text-left font-mono text-xs",
                  active
                    ? "border-primary bg-primary-soft text-ink"
                    : "lg-border bg-surface text-muted hover:border-line-strong hover:text-ink"
                )}
              >
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 text-[11px] font-semibold",
                    ep.method === "POST"
                      ? "bg-primary text-on-primary"
                      : "bg-surface-subtle text-ink"
                  )}
                >
                  {ep.method}
                </span>
                <span className="truncate">{ep.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Request Builder Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-lg border lg-border bg-surface p-4"
      >
        {endpointId === "post_transfers" ? (
          <>
            {/* Quick Error & Success Presets */}
            <div className="space-y-2 border-b lg-border pb-3">
              <p className="text-xs font-semibold text-muted">
                {t("apiPresetsHeading")}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPreset("valid")}
                  className="lg-transition min-h-[36px] rounded border border-credit/40 bg-credit-soft px-2.5 text-xs font-medium text-credit hover:border-credit"
                >
                  {t("apiPresetValid")}
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("409")}
                  className="lg-transition min-h-[36px] rounded border border-warn/40 bg-warn-soft px-2.5 text-xs font-medium text-warn hover:border-warn"
                >
                  {t("apiPreset409")}
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("422_mismatch")}
                  className="lg-transition min-h-[36px] rounded border border-debit/40 bg-debit-soft px-2.5 text-xs font-medium text-debit hover:border-debit"
                >
                  {t("apiPreset422Mismatch")}
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("422_invalid")}
                  className="lg-transition min-h-[36px] rounded border lg-border bg-ground px-2.5 text-xs font-medium text-ink hover:border-line-strong"
                >
                  {t("apiPreset422Invalid")}
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="pg-source"
                  className="block text-xs font-medium text-ink"
                >
                  sourceAccountId
                </label>
                <select
                  id="pg-source"
                  value={sourceAccountId}
                  onChange={(e) => setSourceAccountId(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-2.5 font-mono text-xs text-ink"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.id} ({a.name})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pg-dest"
                  className="block text-xs font-medium text-ink"
                >
                  destinationAccountId
                </label>
                <select
                  id="pg-dest"
                  value={destinationAccountId}
                  onChange={(e) => setDestinationAccountId(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-2.5 font-mono text-xs text-ink"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.id} ({a.name})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pg-amount"
                  className="block text-xs font-medium text-ink"
                >
                  amountMinor (cents)
                </label>
                <input
                  id="pg-amount"
                  type="number"
                  value={amountMinor}
                  onChange={(e) => setAmountMinor(e.target.value)}
                  className="tabular-money mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-3 font-mono text-xs text-ink"
                />
              </div>

              <div>
                <label
                  htmlFor="pg-mode"
                  className="block text-xs font-medium text-ink"
                >
                  webhookMode
                </label>
                <select
                  id="pg-mode"
                  value={webhookMode}
                  onChange={(e) =>
                    setWebhookMode(e.target.value as WebhookChaosMode)
                  }
                  className="mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-2.5 font-mono text-xs text-ink"
                >
                  <option value="healthy">healthy</option>
                  <option value="flaky_500">flaky_500</option>
                  <option value="timeout">timeout</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="pg-desc"
                  className="block text-xs font-medium text-ink"
                >
                  description
                </label>
                <input
                  id="pg-desc"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-3 text-sm text-ink"
                />
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="pg-key"
                    className="block text-xs font-medium text-ink"
                  >
                    Idempotency-Key (header)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setIdemKey(
                        `idem_pg_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`
                      )
                    }
                    className="inline-flex min-h-[32px] items-center gap-1 rounded px-2 text-xs font-medium text-primary hover:bg-primary-soft"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    <span>{t("formNewKey")}</span>
                  </button>
                </div>
                <input
                  id="pg-key"
                  type="text"
                  value={idemKey}
                  onChange={(e) => setIdemKey(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-3 font-mono text-xs text-ink"
                />
              </div>
            </div>
          </>
        ) : null}

        {endpointId === "get_transactions" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="pg-tx-status"
                className="block text-xs font-medium text-ink"
              >
                {t("apiQueryStatus")}
              </label>
              <select
                id="pg-tx-status"
                value={txStatus}
                onChange={(e) => setTxStatus(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-2.5 text-sm text-ink"
              >
                <option value="all">all</option>
                <option value="committed">committed</option>
                <option value="delivered">delivered</option>
                <option value="dead_letter">dead_letter</option>
                <option value="replayed">replayed</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="pg-tx-q"
                className="block text-xs font-medium text-ink"
              >
                {t("apiQuerySearch")}
              </label>
              <input
                id="pg-tx-q"
                type="text"
                value={txQuery}
                onChange={(e) => setTxQuery(e.target.value)}
                placeholder="idem_seed..."
                className="mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-3 font-mono text-xs text-ink"
              />
            </div>
          </div>
        ) : null}

        {endpointId === "post_verify" ? (
          <div className="space-y-3">
            <div>
              <label
                htmlFor="pg-ver-header"
                className="block text-xs font-medium text-ink"
              >
                signatureHeader
              </label>
              <input
                id="pg-ver-header"
                type="text"
                value={activeVerifyHeader}
                onChange={(e) => setVerifyHeaderEdit(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded border border-code-border bg-code-surface px-3 font-mono text-xs text-code-ink"
              />
            </div>
            <div>
              <label
                htmlFor="pg-ver-payload"
                className="block text-xs font-medium text-ink"
              >
                payload
              </label>
              <textarea
                id="pg-ver-payload"
                rows={4}
                value={activeVerifyPayload}
                onChange={(e) => setVerifyPayloadEdit(e.target.value)}
                className="mt-1 w-full rounded border border-code-border bg-code-surface p-3 font-mono text-xs text-code-ink"
              />
            </div>
          </div>
        ) : null}

        {endpointId === "post_replay" ? (
          <div>
            <label
              htmlFor="pg-replay-id"
              className="block text-xs font-medium text-ink"
            >
              {t("apiEventSelect")}
            </label>
            <select
              id="pg-replay-id"
              value={activeEventId}
              onChange={(e) => setSelectedEventId(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded border lg-border bg-surface px-2.5 font-mono text-xs text-ink"
            >
              {webhookEvents.length > 0 ? (
                webhookEvents.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.id} ({ev.status})
                  </option>
                ))
              ) : (
                <option value="evt_a10000000002">evt_a10000000002</option>
              )}
            </select>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-xs text-muted">{t("apiRateLimitNote")}</p>
          <button
            type="submit"
            disabled={busy}
            className="lg-transition touch-target inline-flex items-center gap-2 rounded bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{busy ? t("apiSendingBtn") : t("apiSendBtn")}</span>
          </button>
        </div>
      </form>

      {/* Copyable Runnable cURL Block (Dark code surface ONLY) */}
      <section className="rounded-lg border lg-border bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-ink">
            {t("apiCurlHeading")}
          </h3>
          <button
            type="button"
            onClick={() => void handleCopyCurl()}
            className="lg-transition min-h-[36px] inline-flex items-center gap-1.5 rounded border lg-border bg-surface px-2.5 text-xs font-medium text-ink hover:border-primary hover:text-primary"
          >
            {copiedCurl ? (
              <Check className="h-3.5 w-3.5 text-credit" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copiedCurl ? t("copied") : t("apiCopyCurl")}</span>
          </button>
        </div>
        <pre className="mt-2.5 overflow-x-auto whitespace-pre-wrap break-all rounded border border-code-border bg-code-surface p-3.5 font-mono text-xs leading-relaxed text-code-ink">
          {curlText}
        </pre>
      </section>
    </div>
  );
}
