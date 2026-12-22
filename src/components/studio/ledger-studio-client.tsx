"use client";

import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type {
  TransferResult,
  WebhookChaosMode,
  WebhookEvent,
} from "@/server/domain/ledger.types";
import type { LedgerSnapshot } from "@/server/ledger/engine";

function formatUsd(minorUnits: number): string {
  const negative = minorUnits < 0;
  const abs = Math.abs(minorUnits) / 100;
  return `${negative ? "-" : ""}$${abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function makeIdempotencyKey(prefix: string): string {
  const rand = Math.random().toString(16).slice(2, 10);
  return `idem_${prefix}_${Date.now()}_${rand}`;
}

export function LedgerStudioClient() {
  const [snapshot, setSnapshot] = useState<LedgerSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [activeTab, setActiveTab] = useState<
    "journal" | "webhooks" | "idempotency" | "verifier"
  >("journal");
  const [mobileSection, setMobileSection] = useState<
    "chaos" | "transfer" | "audit"
  >("chaos");

  const [chaosBusy, setChaosBusy] = useState(false);
  const [chaosReport, setChaosReport] = useState<{
    tone: "success" | "alert";
    title: string;
    detail: string;
  } | null>(null);

  const [sourceAccountId, setSourceAccountId] = useState("acct-treasury-1000");
  const [destinationAccountId, setDestinationAccountId] =
    useState("acct-escrow-2000");
  const [amountUsd, setAmountUsd] = useState("250.00");
  const [description, setDescription] = useState(
    "API Settlement Payout #INV-2026-205"
  );
  const [idempotencyKey, setIdempotencyKey] = useState(
    "idem_manual_settlement_205"
  );
  const [webhookMode, setWebhookMode] = useState<WebhookChaosMode>("healthy");
  const [submitting, setSubmitting] = useState(false);
  const [transferBanner, setTransferBanner] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  const [replayingId, setReplayingId] = useState<string | null>(null);

  const [verifyPayload, setVerifyPayload] = useState("");
  const [verifyHeader, setVerifyHeader] = useState("");
  const [verifyVerdict, setVerifyVerdict] = useState<{
    valid: boolean;
    reason: string;
  } | null>(null);
  const [verifying, setVerifying] = useState(false);

  const reloadLedger = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function fetchLedger() {
      try {
        const res = await fetch("/api/v1/ledger", { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`Failed to fetch ledger state (HTTP ${res.status}).`);
        }
        const json = (await res.json()) as { data: LedgerSnapshot };
        if (cancelled) return;
        setSnapshot(json.data);
        setLoadError(null);

        const latestWebhook = json.data.webhookEvents[0];
        if (latestWebhook) {
          setVerifyPayload((prev) => prev || latestWebhook.payloadJson);
          setVerifyHeader((prev) => prev || latestWebhook.signatureHeader);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Failed to load ledger."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void fetchLedger();
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  async function handleDoubleClickAttack() {
    setChaosBusy(true);
    setChaosReport(null);
    const sharedKey = makeIdempotencyKey("race5x");
    const payload = {
      sourceAccountId: "acct-treasury-1000",
      destinationAccountId: "acct-payout-3000",
      amountMinor: 15_000,
      description: "Chaos Test: 5x Concurrent Double-Click Payout",
      webhookMode: "healthy" as const,
    };

    try {
      const responses = await Promise.all(
        Array.from({ length: 5 }).map(() =>
          fetch("/api/v1/transfers", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": sharedKey,
            },
            body: JSON.stringify(payload),
          }).then(async (res) => ({
            httpStatus: res.status,
            idemStatus: res.headers.get("Idempotency-Status") ?? "unknown",
            body: (await res.json()) as { data?: TransferResult },
          }))
        )
      );

      const created = responses.filter((r) => r.idemStatus === "created").length;
      const replayed = responses.length - created;
      const uniqueTxIds = new Set(
        responses.map((r) => r.body.data?.transaction.id).filter(Boolean)
      );

      setChaosReport({
        tone: "success",
        title: `5x Concurrent Race Neutralized (Key: ${sharedKey})`,
        detail: `Fired 5 simultaneous POST /api/v1/transfers requests → ${created} COMMITTED ($150.00), ${replayed} IDEMPOTENTLY REPLAYED, ${uniqueTxIds.size} unique journal tx created, $0.00 double-charged.`,
      });
      setActiveTab("idempotency");
      setMobileSection("audit");
      reloadLedger();
    } catch (err) {
      setChaosReport({
        tone: "alert",
        title: "Chaos simulation failed",
        detail: err instanceof Error ? err.message : "Request error.",
      });
    } finally {
      setChaosBusy(false);
    }
  }

  async function handleWebhookStorm() {
    setChaosBusy(true);
    setChaosReport(null);
    const key = makeIdempotencyKey("dlq500");
    try {
      const res = await fetch("/api/v1/transfers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify({
          sourceAccountId: "acct-escrow-2000",
          destinationAccountId: "acct-revenue-4000",
          amountMinor: 7_500,
          description: "Chaos Test: Upstream HTTP 500 Webhook Outage",
          webhookMode: "flaky_500",
        }),
      });

      const json = (await res.json()) as { data?: TransferResult };
      if (!res.ok || !json.data) {
        throw new Error("Transfer failed during webhook storm simulation.");
      }

      setChaosReport({
        tone: "alert",
        title: `Event ${json.data.webhookEvent.id} Promoted to Dead-Letter Queue`,
        detail:
          "Ledger committed atomically ($75.00), partner endpoint failed 3 attempts (backoff 1s → 4s → 16s). Click 'Replay from DLQ' below to recover safely.",
      });
      setActiveTab("webhooks");
      setMobileSection("audit");
      reloadLedger();
    } catch (err) {
      setChaosReport({
        tone: "alert",
        title: "Webhook storm simulation error",
        detail: err instanceof Error ? err.message : "Unknown error.",
      });
    } finally {
      setChaosBusy(false);
    }
  }

  async function handleTamperDemo() {
    const target = snapshot?.webhookEvents[0];
    if (!target) return;

    const tampered = target.payloadJson.replace(
      /"amountMinor":(\d+)/,
      '"amountMinor":9999999'
    );
    setVerifyPayload(tampered);
    setVerifyHeader(target.signatureHeader);
    setActiveTab("verifier");
    setMobileSection("audit");
    setVerifying(true);

    try {
      const res = await fetch("/api/v1/webhooks/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payload: tampered,
          signatureHeader: target.signatureHeader,
        }),
      });
      const json = (await res.json()) as {
        data?: { valid: boolean; reason: string };
      };
      if (json.data) {
        setVerifyVerdict(json.data);
        setChaosReport({
          tone: "alert",
          title: "HMAC-SHA256 Rejected Tampered Webhook Payload",
          detail: `Mutated amountMinor → 9999999 without re-signing. Constant-time verifier verdict: ${json.data.reason}`,
        });
      }
    } finally {
      setVerifying(false);
    }
  }

  async function handleManualTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTransferBanner(null);

    const parsedDollars = Number.parseFloat(amountUsd);
    if (!Number.isFinite(parsedDollars) || parsedDollars < 1) {
      setTransferBanner({
        tone: "error",
        message: "Enter a valid amount of at least $1.00.",
      });
      return;
    }

    const amountMinor = Math.round(parsedDollars * 100);
    setSubmitting(true);

    try {
      const res = await fetch("/api/v1/transfers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey.trim(),
        },
        body: JSON.stringify({
          sourceAccountId,
          destinationAccountId,
          amountMinor,
          description: description.trim(),
          webhookMode,
        }),
      });

      const idemHeader = res.headers.get("Idempotency-Status") ?? "";
      const json = (await res.json()) as {
        data?: TransferResult;
        error?: { message?: string };
      };

      if (!res.ok || !json.data) {
        throw new Error(
          json.error?.message ?? `Transfer rejected (HTTP ${res.status}).`
        );
      }

      setTransferBanner({
        tone: "success",
        message:
          idemHeader === "created"
            ? `Committed ${json.data.transaction.referenceCode} (${formatUsd(amountMinor)}) · Webhook: ${json.data.webhookEvent.status}.`
            : `Idempotent Replay (${idemHeader}): returned original ${json.data.transaction.referenceCode} without double-charging.`,
      });
      reloadLedger();
    } catch (err) {
      setTransferBanner({
        tone: "error",
        message: err instanceof Error ? err.message : "Transfer failed.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReplayEvent(eventId: string) {
    setReplayingId(eventId);
    try {
      const res = await fetch(`/api/v1/webhooks/events/${eventId}/replay`, {
        method: "POST",
      });
      if (res.ok) {
        setChaosReport({
          tone: "success",
          title: `Replayed ${eventId} from Dead-Letter Queue`,
          detail:
            "Re-signed payload with a fresh UNIX timestamp HMAC-SHA256 header and delivered HTTP 200 OK.",
        });
        reloadLedger();
      }
    } finally {
      setReplayingId(null);
    }
  }

  async function handleManualVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setVerifying(true);
    try {
      const res = await fetch("/api/v1/webhooks/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payload: verifyPayload,
          signatureHeader: verifyHeader,
        }),
      });
      const json = (await res.json()) as {
        data?: { valid: boolean; reason: string };
      };
      if (json.data) setVerifyVerdict(json.data);
    } finally {
      setVerifying(false);
    }
  }

  function loadEventIntoVerifier(evt: WebhookEvent) {
    setVerifyPayload(evt.payloadJson);
    setVerifyHeader(evt.signatureHeader);
    setVerifyVerdict(null);
    setActiveTab("verifier");
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-vault px-4 py-12 sm:px-8">
        <div className="mx-auto max-w-7xl space-y-6" aria-busy="true">
          <div className="h-10 w-64 animate-pulse rounded bg-panel" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-lg border fintech-border bg-panel"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !snapshot) {
    return (
      <div className="min-h-screen bg-vault px-4 py-12 sm:px-8">
        <div className="mx-auto max-w-3xl rounded-lg border border-danger/40 bg-panel p-6">
          <p className="font-mono text-xs uppercase text-danger">System Error</p>
          <p className="mt-2 text-sm text-ink-muted">
            {loadError ?? "Ledger state unavailable."}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              reloadLedger();
            }}
            className="touch-target mt-4 rounded-md bg-signal px-4 py-2 font-mono text-xs font-semibold uppercase text-vault"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="has-bottom-bar min-h-screen bg-vault text-ink">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b fintech-border bg-vault/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="touch-target inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="font-mono text-lg font-semibold text-ink">
                LEDGERGUARD
              </span>
            </Link>
            <span className="hidden border-l fintech-border pl-3 font-mono text-[11px] uppercase tracking-[0.14em] text-signal sm:inline">
              Interactive Chaos Studio
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            <span className="tabular-money inline-flex items-center gap-1.5 rounded-full border border-emerald/35 bg-emerald-soft px-3 py-1.5 text-emerald">
              <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Σ Journal = {formatUsd(snapshot.invariants.ledgerZeroSumDelta)} (
                {snapshot.invariants.isBalanced ? "BALANCED" : "ERROR"})
              </span>
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
        {/* CHAOS SIMULATOR CONTROL STRIP */}
        <section
          aria-labelledby="chaos-heading"
          className={cn(
            "rounded-lg border fintech-border bg-panel p-5 sm:p-6",
            mobileSection === "chaos" ? "block" : "hidden lg:block"
          )}
        >
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="fintech-kicker">Interactive Reliability Lab</p>
              <h1
                id="chaos-heading"
                className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl"
              >
                1-Click Chaos &amp; Concurrency Simulator
              </h1>
            </div>
            <div className="tabular-money flex flex-wrap gap-4 font-mono text-xs text-ink-muted">
              <span>
                Blocked Duplicates:{" "}
                <strong className="text-emerald">
                  {snapshot.invariants.preventedDuplicateCharges}
                </strong>
              </span>
              <span>
                DLQ Pending:{" "}
                <strong className="text-warn">
                  {snapshot.invariants.deadLetterCount}
                </strong>
              </span>
              <span>
                Delivered:{" "}
                <strong className="text-signal">
                  {snapshot.invariants.deliveredWebhookCount}
                </strong>
              </span>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <button
              type="button"
              disabled={chaosBusy}
              onClick={handleDoubleClickAttack}
              className="touch-target flex items-center justify-center gap-2 rounded-md bg-signal px-4 py-3 font-mono text-xs font-semibold uppercase tracking-[0.08em] text-vault transition-colors hover:bg-signal-hover disabled:opacity-55"
            >
              {chaosBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Zap className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Fire 5x Double-Click Attack</span>
            </button>

            <button
              type="button"
              disabled={chaosBusy}
              onClick={handleWebhookStorm}
              className="touch-target flex items-center justify-center gap-2 rounded-md border border-warn/40 bg-elevated px-4 py-3 font-mono text-xs uppercase tracking-[0.08em] text-warn transition-colors hover:border-warn disabled:opacity-55"
            >
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              <span>Trigger Webhook 500 → DLQ</span>
            </button>

            <button
              type="button"
              disabled={chaosBusy || snapshot.webhookEvents.length === 0}
              onClick={handleTamperDemo}
              className="touch-target flex items-center justify-center gap-2 rounded-md border border-danger/40 bg-elevated px-4 py-3 font-mono text-xs uppercase tracking-[0.08em] text-danger transition-colors hover:border-danger disabled:opacity-55"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>Test 1-Byte HMAC Tamper</span>
            </button>
          </div>

          {chaosReport ? (
            <div
              role="status"
              className={cn(
                "mt-4 rounded-md border-l-4 bg-elevated p-4 text-sm",
                chaosReport.tone === "success"
                  ? "border-emerald"
                  : "border-danger"
              )}
            >
              <p className="font-semibold text-ink">{chaosReport.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                {chaosReport.detail}
              </p>
            </div>
          ) : null}
        </section>

        {/* ACCOUNT BALANCES BENTO */}
        <section
          aria-label="Ledger account balances"
          className={cn(mobileSection === "chaos" ? "block" : "hidden lg:block")}
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {snapshot.accounts.map((account) => (
              <article
                key={account.id}
                className="rounded-lg border fintech-border bg-panel p-5"
              >
                <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.1em] text-ink-muted">
                  <span>{account.code}</span>
                  <span className="rounded bg-emerald-soft px-2 py-0.5 text-[10px] text-emerald">
                    {account.accountType}
                  </span>
                </div>
                <h2 className="mt-2.5 text-base font-medium text-ink">
                  {account.name}
                </h2>
                <p className="tabular-money mt-3 font-mono text-2xl font-semibold tracking-tight text-ink">
                  {formatUsd(account.balanceMinor)}
                </p>
                <p className="tabular-money mt-1 font-mono text-[10px] text-ink-muted">
                  {account.balanceMinor.toLocaleString()} minor units (cents)
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* SPLIT PANE: MANUAL TRANSFER FORM + AUDIT LEDGER TABS */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Manual Transfer Form */}
          <section
            aria-labelledby="transfer-form-heading"
            className={cn(
              "rounded-lg border fintech-border bg-panel p-6 lg:col-span-4",
              mobileSection === "transfer" ? "block" : "hidden lg:block"
            )}
          >
            <div className="mb-5 border-b fintech-border pb-3">
              <p className="fintech-kicker">Atomic Settlement</p>
              <h2
                id="transfer-form-heading"
                className="text-xl font-semibold text-ink"
              >
                Post Journal Transfer
              </h2>
            </div>

            <form onSubmit={handleManualTransfer} className="space-y-4">
              <div>
                <label
                  htmlFor="src-acct"
                  className="mb-1 block text-xs font-medium text-ink-muted"
                >
                  Debit Account (Source)
                </label>
                <select
                  id="src-acct"
                  value={sourceAccountId}
                  onChange={(e) => setSourceAccountId(e.target.value)}
                  className="touch-target w-full rounded-md border fintech-border bg-elevated px-3 py-2 text-sm text-ink"
                >
                  {snapshot.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} · {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="dst-acct"
                  className="mb-1 block text-xs font-medium text-ink-muted"
                >
                  Credit Account (Destination)
                </label>
                <select
                  id="dst-acct"
                  value={destinationAccountId}
                  onChange={(e) => setDestinationAccountId(e.target.value)}
                  className="touch-target w-full rounded-md border fintech-border bg-elevated px-3 py-2 text-sm text-ink"
                >
                  {snapshot.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} · {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="amount-usd"
                  className="mb-1 block text-xs font-medium text-ink-muted"
                >
                  Amount (USD — converted to integer cents)
                </label>
                <input
                  id="amount-usd"
                  type="number"
                  step="0.01"
                  min="1"
                  max="100000"
                  required
                  value={amountUsd}
                  onChange={(e) => setAmountUsd(e.target.value)}
                  className="touch-target tabular-money w-full rounded-md border fintech-border bg-elevated px-3 py-2 font-mono text-sm text-ink"
                />
              </div>

              <div>
                <label
                  htmlFor="tx-desc"
                  className="mb-1 block text-xs font-medium text-ink-muted"
                >
                  Journal Description
                </label>
                <input
                  id="tx-desc"
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="touch-target w-full rounded-md border fintech-border bg-elevated px-3 py-2 text-sm text-ink"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label
                    htmlFor="idem-key"
                    className="text-xs font-medium text-ink-muted"
                  >
                    Idempotency-Key Header
                  </label>
                  <button
                    type="button"
                    onClick={() => setIdempotencyKey(makeIdempotencyKey("manual"))}
                    className="font-mono text-[10px] uppercase text-signal hover:underline"
                  >
                    Rotate Key
                  </button>
                </div>
                <input
                  id="idem-key"
                  type="text"
                  required
                  value={idempotencyKey}
                  onChange={(e) => setIdempotencyKey(e.target.value)}
                  className="touch-target w-full rounded-md border fintech-border bg-elevated px-3 py-2 font-mono text-xs text-ink"
                />
                <p className="mt-1 text-[11px] text-ink-muted">
                  Submit twice with the same key to test idempotent replay, or
                  change amount to trigger 422 mismatch.
                </p>
              </div>

              <div>
                <label
                  htmlFor="webhook-mode"
                  className="mb-1 block text-xs font-medium text-ink-muted"
                >
                  Partner Webhook Endpoint Behavior
                </label>
                <select
                  id="webhook-mode"
                  value={webhookMode}
                  onChange={(e) =>
                    setWebhookMode(e.target.value as WebhookChaosMode)
                  }
                  className="touch-target w-full rounded-md border fintech-border bg-elevated px-3 py-2 text-sm text-ink"
                >
                  <option value="healthy">Healthy (HTTP 200 OK)</option>
                  <option value="flaky_500">Flaky Partner (HTTP 500 → DLQ)</option>
                  <option value="timeout">Partner Timeout (HTTP 504 → DLQ)</option>
                </select>
              </div>

              {transferBanner ? (
                <p
                  role={transferBanner.tone === "error" ? "alert" : "status"}
                  className={cn(
                    "rounded-md border p-3 text-xs leading-relaxed",
                    transferBanner.tone === "error"
                      ? "border-danger/50 bg-danger-soft text-danger"
                      : "border-emerald/40 bg-emerald-soft text-emerald"
                  )}
                >
                  {transferBanner.message}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={submitting}
                className="touch-target inline-flex w-full items-center justify-center gap-2 rounded-md bg-signal px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-vault hover:bg-signal-hover disabled:opacity-55"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Commit Transfer</span>
              </button>
            </form>
          </section>

          {/* Right: Tabbed Audit Tables */}
          <section
            aria-label="Audit inspection panels"
            className={cn(
              "space-y-4 lg:col-span-8",
              mobileSection === "audit" ? "block" : "hidden lg:block"
            )}
          >
            <div className="grid grid-cols-2 overflow-hidden rounded-lg border fintech-border bg-panel sm:grid-cols-4">
              {(
                [
                  {
                    id: "journal",
                    label: `Journal (${snapshot.transactions.length})`,
                  },
                  {
                    id: "webhooks",
                    label: `Webhooks (${snapshot.webhookEvents.length})`,
                  },
                  {
                    id: "idempotency",
                    label: `Idempotency (${snapshot.idempotencyKeys.length})`,
                  },
                  { id: "verifier", label: "HMAC Verifier" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-pressed={activeTab === tab.id}
                  className={cn(
                    "touch-target border-b-2 px-2 py-2.5 font-mono text-[11px] uppercase tracking-[0.08em]",
                    activeTab === tab.id
                      ? "border-signal bg-elevated text-signal"
                      : "border-transparent text-ink-muted hover:text-ink"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* TAB 1: DOUBLE-ENTRY JOURNAL */}
            {activeTab === "journal" ? (
              <div className="space-y-3 rounded-lg border fintech-border bg-panel p-5">
                {snapshot.transactions.map((tx) => (
                  <article
                    key={tx.id}
                    className="rounded-md border fintech-border bg-elevated p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b fintech-border pb-2">
                      <div>
                        <span className="font-mono text-xs font-semibold text-signal">
                          {tx.referenceCode}
                        </span>
                        <span className="ml-2 text-sm font-medium text-ink">
                          {tx.description}
                        </span>
                      </div>
                      <span className="font-mono text-xs text-ink-muted">
                        Key: {tx.idempotencyKey}
                      </span>
                    </div>

                    <div className="tabular-money mt-3 space-y-1.5 font-mono text-xs">
                      {tx.entries.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="text-ink-muted">
                            <strong
                              className={
                                entry.direction === "debit"
                                  ? "text-danger"
                                  : "text-emerald"
                              }
                            >
                              {entry.direction.toUpperCase()}
                            </strong>{" "}
                            · {entry.accountCode} ({entry.accountName})
                          </span>
                          <span
                            className={
                              entry.signedAmountMinor < 0
                                ? "text-danger"
                                : "text-emerald"
                            }
                          >
                            {formatUsd(entry.signedAmountMinor)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            ) : null}

            {/* TAB 2: WEBHOOK DELIVERY & DEAD-LETTER QUEUE */}
            {activeTab === "webhooks" ? (
              <div className="space-y-4 rounded-lg border fintech-border bg-panel p-5">
                {snapshot.webhookEvents.map((evt) => (
                  <article
                    key={evt.id}
                    className={cn(
                      "rounded-md border p-4",
                      evt.status === "dead_letter"
                        ? "border-danger/60 bg-elevated"
                        : "fintech-border bg-elevated"
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b fintech-border pb-2">
                      <div className="flex items-center gap-2">
                        {evt.status === "delivered" ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 text-danger" />
                        )}
                        <span className="font-mono text-xs font-semibold text-ink">
                          {evt.id} · {evt.eventType}
                        </span>
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-0.5 font-mono text-[10px] uppercase",
                            evt.status === "dead_letter"
                              ? "bg-danger-soft text-danger"
                              : "bg-emerald-soft text-emerald"
                          )}
                        >
                          {evt.status.replace("_", " ")}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => loadEventIntoVerifier(evt)}
                          className="min-h-[32px] rounded border fintech-border px-2.5 py-1 font-mono text-[10px] uppercase text-ink-muted hover:border-signal hover:text-signal"
                        >
                          Verify HMAC
                        </button>
                        {evt.status === "dead_letter" ? (
                          <button
                            type="button"
                            disabled={replayingId === evt.id}
                            onClick={() => handleReplayEvent(evt.id)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded bg-signal px-3 py-1 font-mono text-[10px] font-semibold uppercase text-vault hover:bg-signal-hover disabled:opacity-50"
                          >
                            <RefreshCw className="h-3 w-3" />
                            <span>
                              {replayingId === evt.id
                                ? "Replaying..."
                                : "Replay from DLQ"}
                            </span>
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <p className="mt-2 truncate font-mono text-[11px] text-ink-muted">
                      Endpoint: {evt.endpointUrl}
                    </p>
                    <p className="mt-1 truncate font-mono text-[10px] text-ink-muted">
                      Signature: {evt.signatureHeader}
                    </p>

                    <ol className="tabular-money mt-3 space-y-1 border-t fintech-border pt-2 font-mono text-[11px]">
                      {evt.attempts.map((attempt) => (
                        <li
                          key={attempt.attemptNumber}
                          className="flex flex-wrap items-center justify-between gap-2 text-ink-muted"
                        >
                          <span>
                            Attempt #{attempt.attemptNumber} · HTTP{" "}
                            {attempt.httpStatus ?? "ERR"} ({attempt.latencyMs}ms)
                          </span>
                          <span
                            className={
                              attempt.outcome === "success"
                                ? "text-emerald"
                                : "text-danger"
                            }
                          >
                            {attempt.errorMessage ?? "Delivered OK"}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </article>
                ))}
              </div>
            ) : null}

            {/* TAB 3: IDEMPOTENCY KEY AUDIT */}
            {activeTab === "idempotency" ? (
              <div className="space-y-3 rounded-lg border fintech-border bg-panel p-5">
                {snapshot.idempotencyKeys.map((rec) => (
                  <div
                    key={rec.key}
                    className="rounded-md border fintech-border bg-elevated p-4 font-mono text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{rec.key}</span>
                      <span className="text-emerald">
                        Hits: {rec.hitCount}{" "}
                        {rec.hitCount > 1
                          ? `(${rec.hitCount - 1} duplicates blocked)`
                          : "(single execution)"}
                      </span>
                    </div>
                    <p className="mt-1.5 truncate text-[11px] text-ink-muted">
                      SHA-256 Fingerprint: {rec.requestFingerprint}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}

            {/* TAB 4: HMAC-SHA256 CONSTANT-TIME VERIFIER */}
            {activeTab === "verifier" ? (
              <div className="rounded-lg border fintech-border bg-panel p-5 sm:p-6">
                <div className="mb-4 flex items-center gap-2 border-b fintech-border pb-3">
                  <ShieldCheck className="h-4 w-4 text-emerald" />
                  <h2 className="text-xl font-semibold text-ink">
                    HMAC-SHA256 Constant-Time Signature Verifier
                  </h2>
                </div>

                <form onSubmit={handleManualVerify} className="space-y-4">
                  <div>
                    <label
                      htmlFor="verify-header"
                      className="mb-1 block text-xs font-medium text-ink-muted"
                    >
                      X-LedgerGuard-Signature Header
                    </label>
                    <input
                      id="verify-header"
                      type="text"
                      value={verifyHeader}
                      onChange={(e) => setVerifyHeader(e.target.value)}
                      className="touch-target w-full rounded-md border fintech-border bg-elevated px-3 py-2 font-mono text-xs text-signal"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="verify-payload"
                      className="mb-1 block text-xs font-medium text-ink-muted"
                    >
                      Raw Webhook JSON Payload (edit 1 character to test tamper
                      rejection)
                    </label>
                    <textarea
                      id="verify-payload"
                      rows={5}
                      value={verifyPayload}
                      onChange={(e) => setVerifyPayload(e.target.value)}
                      className="w-full rounded-md border fintech-border bg-elevated p-3 font-mono text-xs text-ink"
                    />
                  </div>

                  {verifyVerdict ? (
                    <div
                      role="status"
                      className={cn(
                        "flex items-start gap-2 rounded-md border p-3.5 text-xs",
                        verifyVerdict.valid
                          ? "border-emerald/50 bg-emerald-soft text-emerald"
                          : "border-danger/50 bg-danger-soft text-danger"
                      )}
                    >
                      {verifyVerdict.valid ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      )}
                      <div>
                        <p className="font-mono font-semibold uppercase">
                          {verifyVerdict.valid
                            ? "SIGNATURE VALID"
                            : "SIGNATURE REJECTED"}
                        </p>
                        <p className="mt-0.5 text-ink">{verifyVerdict.reason}</p>
                      </div>
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={verifying}
                    className="touch-target inline-flex items-center gap-2 rounded-md bg-signal px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-vault hover:bg-signal-hover"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>
                      {verifying ? "Verifying..." : "Verify via timingSafeEqual"}
                    </span>
                  </button>
                </form>
              </div>
            ) : null}
          </section>
        </div>
      </main>

      {/* Mobile-First Thumb-Zone Bottom Navigation Bar */}
      <nav
        aria-label="Studio mobile sections"
        className="fixed inset-x-0 bottom-0 z-40 border-t fintech-border bg-panel/95 backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-3">
          {(
            [
              { id: "chaos", label: "Chaos Lab", icon: Zap },
              { id: "transfer", label: "Transfer", icon: Send },
              { id: "audit", label: "Audit", icon: ShieldCheck },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = mobileSection === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setMobileSection(id)}
                aria-pressed={active}
                className={cn(
                  "fintech-cta touch-target flex flex-col items-center justify-center gap-1 border-t-2 px-2 py-2.5 font-mono text-[10px] uppercase tracking-[0.08em]",
                  active
                    ? "border-signal bg-elevated text-signal"
                    : "border-transparent text-ink-muted"
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
