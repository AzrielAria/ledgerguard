"use client";

import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { LanguageToggle } from "@/components/common/language-toggle";
import { useT } from "@/lib/copy";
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

type ScenarioId = "duplicate" | "webhook_fail" | "tamper";

interface LogEntry {
  id: string;
  timestamp: string;
  tone: "ok" | "warn";
  title: string;
  summary: string;
  requestId: string;
  details: string;
}

export function LedgerStudioClient() {
  const t = useT();

  const [snapshot, setSnapshot] = useState<LedgerSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [selectedScenario, setSelectedScenario] =
    useState<ScenarioId>("duplicate");
  const [scenarioBusy, setScenarioBusy] = useState(false);
  const [eventLog, setEventLog] = useState<LogEntry[]>([]);

  const [activeTab, setActiveTab] = useState<
    "journal" | "webhooks" | "idempotency" | "verifier"
  >("journal");
  const [mobileSection, setMobileSection] = useState<
    "lab" | "transfer" | "audit"
  >("lab");

  // Transfer form state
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

  // Signature verifier state
  const [verifyPayload, setVerifyPayload] = useState("");
  const [verifyHeader, setVerifyHeader] = useState("");
  const [verifyVerdict, setVerifyVerdict] = useState<{
    valid: boolean;
    reason: string;
  } | null>(null);
  const [verifying, setVerifying] = useState(false);

  const reloadLedger = useCallback(() => {
    setRefreshTick((tick) => tick + 1);
  }, []);

  const appendLog = useCallback((entry: Omit<LogEntry, "id" | "timestamp">) => {
    const now = new Date();
    const timestamp = now.toTimeString().slice(0, 8);
    setEventLog((prev) => [
      {
        ...entry,
        id: `${now.getTime()}-${prev.length}`,
        timestamp,
      },
      ...prev.slice(0, 9),
    ]);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function fetchLedger() {
      try {
        const res = await fetch("/api/v1/ledger", { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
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
          setLoadError(err instanceof Error ? err.message : "Network error");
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

  async function handleRunScenario() {
    setScenarioBusy(true);
    try {
      if (selectedScenario === "duplicate") {
        const sharedKey = makeIdempotencyKey("race5x");
        const payload = {
          sourceAccountId: "acct-treasury-1000",
          destinationAccountId: "acct-payout-3000",
          amountMinor: 15_000,
          description: "Duplicate request test payout",
          webhookMode: "healthy" as const,
        };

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

        const created = responses.filter(
          (r) => r.idemStatus === "created"
        ).length;
        const replayed = responses.length - created;
        const uniqueTxIds = new Set(
          responses.map((r) => r.body.data?.transaction.id).filter(Boolean)
        );

        appendLog({
          tone: "ok",
          title: t("rATitle"),
          summary: t("rA", {
            c: created,
            r: replayed,
            u: uniqueTxIds.size,
          }),
          requestId: sharedKey,
          details: `POST /api/v1/transfers × 5 · HTTP statuses: ${responses
            .map((r) => r.httpStatus)
            .join(", ")}`,
        });
        setActiveTab("idempotency");
        reloadLedger();
      } else if (selectedScenario === "webhook_fail") {
        const key = makeIdempotencyKey("dlq500");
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
            description: "Webhook outage test payout",
            webhookMode: "flaky_500",
          }),
        });

        const json = (await res.json()) as { data?: TransferResult };
        if (!res.ok || !json.data) throw new Error(t("errScenario"));

        appendLog({
          tone: "warn",
          title: t("rBTitle"),
          summary: t("rB", { id: json.data.webhookEvent.id }),
          requestId: key,
          details: `Event ${json.data.webhookEvent.id} · 3 failed attempts (1s, 4s, 16s backoff) · Status: dead_letter`,
        });
        setActiveTab("webhooks");
        reloadLedger();
      } else {
        const target = snapshot?.webhookEvents[0];
        if (!target) return;
        const tampered = target.payloadJson.replace(
          /"amountMinor":(\d+)/,
          '"amountMinor":9999999'
        );
        setVerifyPayload(tampered);
        setVerifyHeader(target.signatureHeader);
        setActiveTab("verifier");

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
          appendLog({
            tone: "warn",
            title: t("rCTitle"),
            summary: t("rC", { reason: json.data.reason }),
            requestId: target.id,
            details: `Modified amountMinor -> 9999999 · Verified with crypto.timingSafeEqual -> valid=${String(json.data.valid)}`,
          });
        }
      }
    } catch (err) {
      appendLog({
        tone: "warn",
        title: t("errScenario"),
        summary: err instanceof Error ? err.message : t("errScenario"),
        requestId: "—",
        details: "Request failed before completing.",
      });
    } finally {
      setScenarioBusy(false);
    }
  }

  async function handleManualTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTransferBanner(null);

    const parsedDollars = Number.parseFloat(amountUsd);
    if (!Number.isFinite(parsedDollars) || parsedDollars < 1) {
      setTransferBanner({ tone: "error", message: t("errAmount") });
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
          json.error?.message ?? t("errTransfer", { s: res.status })
        );
      }

      const isCreated = idemHeader === "created";
      const msg = isCreated
        ? t("rTransferNew", {
            ref: json.data.transaction.referenceCode,
            amount: formatUsd(amountMinor),
            status: json.data.webhookEvent.status,
          })
        : t("rTransferReplay", {
            kind: idemHeader,
            ref: json.data.transaction.referenceCode,
          });

      setTransferBanner({ tone: "success", message: msg });
      appendLog({
        tone: "ok",
        title: isCreated ? t("rTransferTitle") : t("rTransferReplayTitle"),
        summary: msg,
        requestId: idempotencyKey.trim(),
        details: `Reference ${json.data.transaction.referenceCode} · Idempotency-Status: ${idemHeader}`,
      });
      reloadLedger();
    } catch (err) {
      setTransferBanner({
        tone: "error",
        message: err instanceof Error ? err.message : t("errScenario"),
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
        appendLog({
          tone: "ok",
          title: t("rReplayTitle"),
          summary: t("rReplay", { id: eventId }),
          requestId: eventId,
          details: `POST /api/v1/webhooks/events/${eventId}/replay · Re-signed HMAC timestamp · HTTP 200`,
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
    setMobileSection("audit");
  }

  function webhookStatusLabel(status: WebhookEvent["status"]): string {
    if (status === "delivered") return t("statusDelivered");
    if (status === "dead_letter") return t("statusDead");
    if (status === "retrying") return t("statusRetrying");
    return t("statusPending");
  }

  const scenarioOptions: Array<{
    id: ScenarioId;
    title: string;
    desc: string;
    impact: string;
  }> = [
    { id: "duplicate", title: t("scA"), desc: t("scAD"), impact: t("scAI") },
    { id: "webhook_fail", title: t("scB"), desc: t("scBD"), impact: t("scBI") },
    { id: "tamper", title: t("scC"), desc: t("scCD"), impact: t("scCI") },
  ];

  const activeScenario =
    scenarioOptions.find((s) => s.id === selectedScenario) ?? scenarioOptions[0];

  if (loading) {
    return (
      <div className="min-h-screen bg-vault px-4 py-12 sm:px-8">
        <div
          className="mx-auto max-w-6xl space-y-6"
          aria-busy="true"
          aria-label={t("loading")}
        >
          <div className="h-9 w-56 animate-pulse rounded bg-elevated" />
          <div className="h-44 animate-pulse rounded-xl border fintech-border bg-panel" />
          <div className="h-64 animate-pulse rounded-xl border fintech-border bg-panel" />
        </div>
      </div>
    );
  }

  if (loadError || !snapshot) {
    return (
      <div className="min-h-screen bg-vault px-4 py-12 sm:px-8">
        <div
          role="alert"
          className="mx-auto max-w-xl rounded-xl border border-danger/35 bg-panel p-6"
        >
          <h1 className="text-lg font-semibold text-ink">{t("errTitle")}</h1>
          <p className="mt-1.5 text-sm text-ink-muted">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              reloadLedger();
            }}
            className="fintech-cta touch-target mt-4 rounded-md bg-signal px-4 py-2 text-sm font-medium text-white hover:bg-signal-hover"
          >
            {t("retry")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="has-bottom-bar min-h-screen bg-vault text-ink">
      {/* Operations Console Top Bar */}
      <header className="sticky top-0 z-30 border-b fintech-border bg-panel/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <div className="flex items-center gap-2.5 text-sm">
            <Link
              href="/"
              className="touch-target inline-flex items-center gap-1.5 font-semibold text-ink hover:text-signal"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{t("brand")}</span>
            </Link>
            <span className="hidden text-ink-muted sm:inline">/</span>
            <span className="hidden text-ink-muted sm:inline">{t("crumb")}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="hidden text-ink-muted md:inline">{t("env")}</span>
            <span
              className={cn(
                "tabular-money inline-flex items-center gap-1.5 font-medium",
                snapshot.invariants.isBalanced ? "text-emerald" : "text-danger"
              )}
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  snapshot.invariants.isBalanced ? "bg-emerald" : "bg-danger"
                )}
              />
              <span>
                {snapshot.invariants.isBalanced
                  ? `${t("balanced")} (${formatUsd(snapshot.invariants.ledgerZeroSumDelta)})`
                  : t("unbalanced")}
              </span>
            </span>
            <LanguageToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-8">
        {/* Page heading */}
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {t("labTitle")}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
            {t("labBody")}
          </p>
        </div>

        {/* Summary Row (scannable numbers, no badge clutter) */}
        <section
          aria-label="Summary metrics"
          className="grid grid-cols-3 gap-4 rounded-xl border fintech-border bg-panel p-4 sm:p-5"
        >
          <div>
            <p className="text-xs text-ink-muted">{t("sumBlocked")}</p>
            <p className="tabular-money mt-1 font-mono text-xl font-semibold text-ink sm:text-2xl">
              {snapshot.invariants.preventedDuplicateCharges}
            </p>
          </div>
          <div className="border-l fintech-border pl-4">
            <p className="text-xs text-ink-muted">{t("sumDlq")}</p>
            <p
              className={cn(
                "tabular-money mt-1 font-mono text-xl font-semibold sm:text-2xl",
                snapshot.invariants.deadLetterCount > 0
                  ? "text-warn"
                  : "text-ink"
              )}
            >
              {snapshot.invariants.deadLetterCount}
            </p>
          </div>
          <div className="border-l fintech-border pl-4">
            <p className="text-xs text-ink-muted">{t("sumDelivered")}</p>
            <p className="tabular-money mt-1 font-mono text-xl font-semibold text-emerald sm:text-2xl">
              {snapshot.invariants.deliveredWebhookCount}
            </p>
          </div>
        </section>

        {/* Scenario Runner + Event Log */}
        <section
          aria-labelledby="runner-heading"
          className={cn(
            "grid gap-6 lg:grid-cols-12",
            mobileSection === "lab" ? "grid" : "hidden lg:grid"
          )}
        >
          {/* Single Scenario Runner Panel */}
          <div className="rounded-xl border fintech-border bg-panel p-5 sm:p-6 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2
                id="runner-heading"
                className="text-base font-semibold text-ink"
              >
                {t("runnerTitle")}
              </h2>
              <span className="text-xs text-ink-muted">{t("safeNote")}</span>
            </div>

            <fieldset className="space-y-2.5">
              <legend className="sr-only">{t("runnerLabel")}</legend>
              {scenarioOptions.map((option) => {
                const checked = selectedScenario === option.id;
                return (
                  <label
                    key={option.id}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition-colors",
                      checked
                        ? "border-signal bg-elevated/60"
                        : "fintech-border hover:bg-elevated/30"
                    )}
                  >
                    <input
                      type="radio"
                      name="reliability-scenario"
                      value={option.id}
                      checked={checked}
                      onChange={() => setSelectedScenario(option.id)}
                      className="mt-1 h-4 w-4 accent-signal"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-ink">
                        {option.title}
                      </span>
                      <span className="mt-0.5 block text-xs text-ink-muted">
                        {option.desc}
                      </span>
                    </span>
                  </label>
                );
              })}
            </fieldset>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t fintech-border pt-4">
              <p className="text-xs text-ink-muted">{activeScenario.impact}</p>
              <button
                type="button"
                disabled={
                  scenarioBusy ||
                  (selectedScenario === "tamper" &&
                    snapshot.webhookEvents.length === 0)
                }
                onClick={handleRunScenario}
                className="fintech-cta touch-target inline-flex items-center gap-2 rounded-md bg-signal px-5 py-2.5 text-sm font-medium text-white hover:bg-signal-hover disabled:opacity-55"
              >
                {scenarioBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{scenarioBusy ? t("running") : t("run")}</span>
              </button>
            </div>
          </div>

          {/* Result Event Log Panel */}
          <div className="rounded-xl border fintech-border bg-panel p-5 sm:p-6 lg:col-span-5">
            <h2 className="text-base font-semibold text-ink">
              {t("resultTitle")}
            </h2>
            {eventLog.length === 0 ? (
              <p className="mt-3 rounded-lg border border-dashed fintech-border bg-elevated/40 p-4 text-xs leading-relaxed text-ink-muted">
                {t("resultEmpty")}
              </p>
            ) : (
              <ol
                aria-live="polite"
                className="mt-3 space-y-2.5 max-h-[280px] overflow-y-auto pr-1"
              >
                {eventLog.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-lg border fintech-border bg-vault/60 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "font-medium",
                          item.tone === "ok" ? "text-emerald" : "text-warn"
                        )}
                      >
                        {item.title}
                      </span>
                      <span className="font-mono text-[11px] text-ink-muted">
                        {item.timestamp}
                      </span>
                    </div>
                    <p className="mt-1 leading-relaxed text-ink">
                      {item.summary}
                    </p>
                    <details className="mt-2">
                      <summary className="cursor-pointer font-mono text-[11px] text-ink-muted hover:text-ink">
                        {t("resultDetails")} · {item.requestId}
                      </summary>
                      <p className="mt-1 rounded bg-elevated p-2 font-mono text-[11px] text-ink-muted">
                        {item.details}
                      </p>
                    </details>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>

        {/* Compact Account Balances Table (secondary to audit data) */}
        <section
          aria-labelledby="accounts-heading"
          className={cn(
            "overflow-hidden rounded-xl border fintech-border bg-panel",
            mobileSection === "lab" ? "block" : "hidden lg:block"
          )}
        >
          <div className="border-b fintech-border px-5 py-3">
            <h2 id="accounts-heading" className="text-sm font-semibold text-ink">
              {t("acctTitle")}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b fintech-border bg-elevated/50 text-xs text-ink-muted">
                <tr>
                  <th className="px-5 py-2.5 font-medium">{t("acctName")}</th>
                  <th className="px-5 py-2.5 font-medium">{t("acctType")}</th>
                  <th className="px-5 py-2.5 text-right font-medium">
                    {t("acctBalance")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {snapshot.accounts.map((account) => (
                  <tr key={account.id}>
                    <td className="px-5 py-3">
                      <span className="font-medium text-ink">
                        {account.name}
                      </span>
                      <span className="ml-2 font-mono text-xs text-ink-muted">
                        {account.code}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs capitalize text-ink-muted">
                      {account.accountType}
                    </td>
                    <td className="tabular-money px-5 py-3 text-right font-mono font-medium text-ink">
                      {formatUsd(account.balanceMinor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Main 2-Column Workspace: Transfer Form (left) + Audit Viewer (right) */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section
            aria-labelledby="transfer-form-heading"
            className={cn(
              "rounded-xl border fintech-border bg-panel p-5 sm:p-6 lg:col-span-4",
              mobileSection === "transfer" ? "block" : "hidden lg:block"
            )}
          >
            <h2
              id="transfer-form-heading"
              className="text-base font-semibold text-ink"
            >
              {t("formTitle")}
            </h2>

            <form onSubmit={handleManualTransfer} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="src-acct"
                  className="mb-1 block text-xs font-medium text-ink"
                >
                  {t("formFrom")}
                </label>
                <select
                  id="src-acct"
                  value={sourceAccountId}
                  onChange={(e) => setSourceAccountId(e.target.value)}
                  className="touch-target w-full rounded-md border fintech-border bg-vault px-3 py-2 text-sm text-ink"
                >
                  {snapshot.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="dst-acct"
                  className="mb-1 block text-xs font-medium text-ink"
                >
                  {t("formTo")}
                </label>
                <select
                  id="dst-acct"
                  value={destinationAccountId}
                  onChange={(e) => setDestinationAccountId(e.target.value)}
                  className="touch-target w-full rounded-md border fintech-border bg-vault px-3 py-2 text-sm text-ink"
                >
                  {snapshot.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="amount-usd"
                  className="mb-1 block text-xs font-medium text-ink"
                >
                  {t("formAmount")}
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
                  className="touch-target tabular-money w-full rounded-md border fintech-border bg-vault px-3 py-2 font-mono text-sm text-ink"
                />
                <p className="mt-1 text-xs text-ink-muted">
                  {t("formAmountHelp")}
                </p>
              </div>

              <div>
                <label
                  htmlFor="tx-desc"
                  className="mb-1 block text-xs font-medium text-ink"
                >
                  {t("formDesc")}
                </label>
                <input
                  id="tx-desc"
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="touch-target w-full rounded-md border fintech-border bg-vault px-3 py-2 text-sm text-ink"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label
                    htmlFor="idem-key"
                    className="text-xs font-medium text-ink"
                  >
                    {t("formKey")}
                  </label>
                  <button
                    type="button"
                    onClick={() => setIdempotencyKey(makeIdempotencyKey("manual"))}
                    className="text-xs font-medium text-signal hover:underline"
                  >
                    {t("formRotate")}
                  </button>
                </div>
                <input
                  id="idem-key"
                  type="text"
                  required
                  value={idempotencyKey}
                  onChange={(e) => setIdempotencyKey(e.target.value)}
                  className="touch-target w-full rounded-md border fintech-border bg-vault px-3 py-2 font-mono text-xs text-ink"
                />
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  {t("formKeyHelp")}
                </p>
              </div>

              <div>
                <label
                  htmlFor="webhook-mode"
                  className="mb-1 block text-xs font-medium text-ink"
                >
                  {t("formWebhook")}
                </label>
                <select
                  id="webhook-mode"
                  value={webhookMode}
                  onChange={(e) =>
                    setWebhookMode(e.target.value as WebhookChaosMode)
                  }
                  className="touch-target w-full rounded-md border fintech-border bg-vault px-3 py-2 text-sm text-ink"
                >
                  <option value="healthy">{t("whHealthy")}</option>
                  <option value="flaky_500">{t("whFlaky")}</option>
                  <option value="timeout">{t("whTimeout")}</option>
                </select>
              </div>

              {transferBanner ? (
                <p
                  role={transferBanner.tone === "error" ? "alert" : "status"}
                  className={cn(
                    "rounded-md border p-3 text-xs leading-relaxed",
                    transferBanner.tone === "error"
                      ? "border-danger/40 bg-danger-soft text-danger"
                      : "border-emerald/40 bg-emerald-soft text-emerald"
                  )}
                >
                  {transferBanner.message}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={submitting}
                className="fintech-cta touch-target inline-flex w-full items-center justify-center gap-2 rounded-md bg-signal px-4 py-2.5 text-sm font-medium text-white hover:bg-signal-hover disabled:opacity-55"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{submitting ? t("committing") : t("commit")}</span>
              </button>
            </form>
          </section>

          {/* Right: Consistent Tabbed Audit Viewer */}
          <section
            aria-label="Audit viewer"
            className={cn(
              "space-y-4 lg:col-span-8",
              mobileSection === "audit" ? "block" : "hidden lg:block"
            )}
          >
            <div
              role="tablist"
              className="grid grid-cols-2 overflow-hidden rounded-xl border fintech-border bg-panel sm:grid-cols-4"
            >
              {(
                [
                  {
                    id: "journal",
                    label: `${t("tabJournal")} (${snapshot.transactions.length})`,
                  },
                  {
                    id: "webhooks",
                    label: `${t("tabWebhooks")} (${snapshot.webhookEvents.length})`,
                  },
                  {
                    id: "idempotency",
                    label: `${t("tabIdem")} (${snapshot.idempotencyKeys.length})`,
                  },
                  { id: "verifier", label: t("tabVerify") },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "touch-target border-b-2 px-3 py-2.5 text-xs font-medium transition-colors",
                    activeTab === tab.id
                      ? "border-signal bg-elevated/60 text-signal"
                      : "border-transparent text-ink-muted hover:text-ink"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {activeTab === "journal" ? (
              <div className="divide-y divide-line overflow-hidden rounded-xl border fintech-border bg-panel">
                {snapshot.transactions.map((tx) => (
                  <article key={tx.id} className="p-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-semibold text-signal">
                          {tx.referenceCode}
                        </span>
                        <span className="ml-2 text-sm font-medium text-ink">
                          {tx.description}
                        </span>
                      </div>
                      <span className="font-mono text-xs text-ink-muted">
                        {t("keyLabel")}: {tx.idempotencyKey}
                      </span>
                    </div>

                    <div className="tabular-money mt-3 space-y-1.5 border-t fintech-border pt-3 font-mono text-xs">
                      {tx.entries.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="text-ink-muted">
                            <span
                              className={
                                entry.direction === "debit"
                                  ? "font-medium text-danger"
                                  : "font-medium text-emerald"
                              }
                            >
                              {entry.direction === "debit"
                                ? t("debit")
                                : t("credit")}
                            </span>{" "}
                            · {entry.accountName} ({entry.accountCode})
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

            {activeTab === "webhooks" ? (
              <div className="divide-y divide-line overflow-hidden rounded-xl border fintech-border bg-panel">
                {snapshot.webhookEvents.map((evt) => (
                  <article key={evt.id} className="p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {evt.status === "delivered" ? (
                          <CheckCircle2
                            className="h-4 w-4 text-emerald"
                            aria-hidden="true"
                          />
                        ) : (
                          <AlertTriangle
                            className="h-4 w-4 text-warn"
                            aria-hidden="true"
                          />
                        )}
                        <span className="font-mono text-xs font-semibold text-ink">
                          {evt.id}
                        </span>
                        <span
                          className={cn(
                            "text-xs font-medium",
                            evt.status === "delivered"
                              ? "text-emerald"
                              : "text-warn"
                          )}
                        >
                          {webhookStatusLabel(evt.status)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => loadEventIntoVerifier(evt)}
                          className="touch-target rounded-md border fintech-border px-3 text-xs font-medium text-ink hover:border-signal hover:text-signal"
                        >
                          {t("verifyThis")}
                        </button>
                        {evt.status === "dead_letter" ? (
                          <button
                            type="button"
                            disabled={replayingId === evt.id}
                            onClick={() => handleReplayEvent(evt.id)}
                            className="fintech-cta touch-target inline-flex items-center gap-1.5 rounded-md bg-signal px-3.5 text-xs font-medium text-white hover:bg-signal-hover disabled:opacity-50"
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {replayingId === evt.id
                                ? t("replaying")
                                : t("replay")}
                            </span>
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <p className="mt-2 truncate font-mono text-xs text-ink-muted">
                      {t("endpoint")}: {evt.endpointUrl}
                    </p>

                    <details className="mt-2.5">
                      <summary className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink">
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {t("resultDetails")} ({evt.attempts.length})
                        </span>
                      </summary>
                      <div className="mt-2 space-y-2 rounded-lg bg-elevated/60 p-3 font-mono text-[11px]">
                        <p className="truncate text-ink-muted">
                          {t("signature")}: {evt.signatureHeader}
                        </p>
                        <ol className="tabular-money space-y-1 border-t fintech-border pt-2">
                          {evt.attempts.map((attempt) => (
                            <li
                              key={attempt.attemptNumber}
                              className="flex flex-wrap items-center justify-between gap-2 text-ink-muted"
                            >
                              <span>
                                {t("attempt")} #{attempt.attemptNumber} · HTTP{" "}
                                {attempt.httpStatus ?? "ERR"} ({attempt.latencyMs}
                                ms)
                              </span>
                              <span
                                className={
                                  attempt.outcome === "success"
                                    ? "text-emerald"
                                    : "text-danger"
                                }
                              >
                                {attempt.errorMessage ?? t("deliveredLabel")}
                              </span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    </details>
                  </article>
                ))}
              </div>
            ) : null}

            {activeTab === "idempotency" ? (
              <div className="divide-y divide-line overflow-hidden rounded-xl border fintech-border bg-panel">
                {snapshot.idempotencyKeys.map((rec) => (
                  <div key={rec.key} className="p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-ink">
                        {rec.key}
                      </span>
                      <span
                        className={cn(
                          "font-medium",
                          rec.hitCount > 1 ? "text-emerald" : "text-ink-muted"
                        )}
                      >
                        {t("idemHits", { n: rec.hitCount })} ·{" "}
                        {rec.hitCount > 1
                          ? t("idemBlocked", { n: rec.hitCount - 1 })
                          : t("idemSingle")}
                      </span>
                    </div>
                    <p className="mt-1 truncate font-mono text-[11px] text-ink-muted">
                      {t("fingerprint")}: {rec.requestFingerprint}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}

            {activeTab === "verifier" ? (
              <div className="rounded-xl border fintech-border bg-panel p-5 sm:p-6">
                <form onSubmit={handleManualVerify} className="space-y-4">
                  <div>
                    <label
                      htmlFor="verify-header"
                      className="mb-1 block text-xs font-medium text-ink"
                    >
                      {t("verHeader")}
                    </label>
                    <input
                      id="verify-header"
                      type="text"
                      value={verifyHeader}
                      onChange={(e) => setVerifyHeader(e.target.value)}
                      className="touch-target w-full rounded-md border fintech-border bg-vault px-3 py-2 font-mono text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="verify-payload"
                      className="mb-1 block text-xs font-medium text-ink"
                    >
                      {t("verPayload")}
                    </label>
                    <textarea
                      id="verify-payload"
                      rows={5}
                      value={verifyPayload}
                      onChange={(e) => setVerifyPayload(e.target.value)}
                      className="w-full rounded-md border fintech-border bg-vault p-3 font-mono text-xs text-ink"
                    />
                  </div>

                  {verifyVerdict ? (
                    <div
                      role="status"
                      className={cn(
                        "flex items-start gap-2 rounded-lg border p-3.5 text-xs",
                        verifyVerdict.valid
                          ? "border-emerald/40 bg-emerald-soft text-emerald"
                          : "border-danger/40 bg-danger-soft text-danger"
                      )}
                    >
                      {verifyVerdict.valid ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      )}
                      <div>
                        <p className="font-semibold">
                          {verifyVerdict.valid ? t("verOk") : t("verBad")}
                        </p>
                        <p className="mt-0.5 text-ink">{verifyVerdict.reason}</p>
                      </div>
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={verifying}
                    className="fintech-cta touch-target inline-flex items-center gap-2 rounded-md bg-signal px-5 py-2.5 text-sm font-medium text-white hover:bg-signal-hover disabled:opacity-55"
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>{verifying ? t("verBusy") : t("verBtn")}</span>
                  </button>
                </form>
              </div>
            ) : null}
          </section>
        </div>
      </main>

      {/* Mobile bottom navigation bar */}
      <nav
        aria-label="Studio mobile sections"
        className="fixed inset-x-0 bottom-0 z-40 border-t fintech-border bg-panel/95 backdrop-blur-xs lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-3">
          {(
            [
              { id: "lab", label: t("navLab"), icon: Play },
              { id: "transfer", label: t("navTransfer"), icon: Send },
              { id: "audit", label: t("navAudit"), icon: ShieldCheck },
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
                  "fintech-cta touch-target flex flex-col items-center justify-center gap-1 border-t-2 px-2 py-2.5 text-xs font-medium",
                  active
                    ? "border-signal bg-elevated/60 text-signal"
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
