"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  RefreshCw,
  Webhook,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { recordActivity } from "@/components/studio/hooks/useActivityLog";
import { useLedger } from "@/components/studio/hooks/useLedger";
import type { RailVisualState } from "@/components/studio/hooks/useScenario";
import { TraceRail } from "@/components/studio/lab/TraceRail";
import { StatusBadge } from "@/components/studio/shared/StatusBadge";
import { LedgerTable } from "@/components/studio/transactions/LedgerTable";
import { useT } from "@/lib/copy";
import {
  formatLatencyMs,
  formatMoneyMinor,
  formatTimestamp,
  useLang,
} from "@/lib/i18n";
import type {
  TraceStage,
  TransactionTrace,
  WebhookEvent,
} from "@/server/domain/ledger.types";

interface TraceDetailProps {
  transactionId: string;
}

export function TraceDetail({ transactionId }: TraceDetailProps) {
  const t = useT();
  const [lang] = useLang();
  const { refresh } = useLedger();

  const [trace, setTrace] = useState<TransactionTrace | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replaying, setReplaying] = useState(false);

  const loadTrace = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/v1/transactions/${encodeURIComponent(transactionId)}/trace`,
        { cache: "no-store" }
      );
      if (res.status === 404) {
        setNotFound(true);
        setTrace(null);
        setError(null);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { data: TransactionTrace };
      setTrace(json.data);
      setNotFound(false);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, [transactionId]);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const res = await fetch(
          `/api/v1/transactions/${encodeURIComponent(transactionId)}/trace`,
          { cache: "no-store" }
        );
        if (!active) return;
        if (res.status === 404) {
          setNotFound(true);
          setTrace(null);
          setError(null);
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { data: TransactionTrace };
        if (!active) return;
        setTrace(json.data);
        setNotFound(false);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Network error");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [transactionId]);

  async function handleReplayWebhook(event: WebhookEvent) {
    setReplaying(true);
    try {
      const res = await fetch(`/api/v1/webhooks/events/${event.id}/replay`, {
        method: "POST",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      recordActivity({
        kind: "webhook",
        titleKey: "whReplayBtn",
        summary: `${event.id} re-signed and delivered (HTTP 200).`,
        href: `/studio/transactions/${transactionId}`,
        statusTone: "ok",
      });
      await Promise.all([loadTrace(), refresh()]);
    } finally {
      setReplaying(false);
    }
  }

  function stageLabel(stage: TraceStage): string {
    switch (stage) {
      case "request_received":
        return t("traceStageRequestReceived");
      case "idempotency_check":
        return t("traceStageIdempotencyCheck");
      case "ledger_commit":
        return t("traceStageLedgerCommit");
      case "webhook_dispatch":
        return t("traceStageWebhookDispatch");
      case "webhook_replay":
        return t("traceStageWebhookReplay");
      case "idempotency_replay":
        return t("traceStageIdempotencyReplay");
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6">
        <div
          aria-busy="true"
          aria-label={t("loading")}
          className="space-y-4"
        >
          <div className="h-10 w-48 animate-pulse rounded bg-surface" />
          <div className="h-48 animate-pulse rounded-lg border lg-border bg-surface" />
          <div className="h-48 animate-pulse rounded-lg border lg-border bg-surface" />
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div className="rounded-lg border lg-border bg-surface p-6 text-center">
          <h1 className="text-lg font-semibold text-ink">
            {t("traceNotFoundTitle")}
          </h1>
          <p className="mt-2 text-sm text-muted">{t("traceNotFoundBody")}</p>
          <Link
            href="/studio/transactions"
            className="lg-transition touch-target mt-5 inline-flex items-center gap-2 rounded bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t("traceBack")}</span>
          </Link>
        </div>
      </div>
    );
  }

  if (error || !trace) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <div
          role="alert"
          className="rounded-lg border border-debit/40 bg-surface p-6"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-debit"
              aria-hidden="true"
            />
            <div>
              <h1 className="text-base font-semibold text-ink">
                {t("errTitle")}
              </h1>
              <p className="mt-1 text-sm text-muted">{error}</p>
              <button
                type="button"
                onClick={() => void loadTrace()}
                className="touch-target mt-4 inline-flex items-center gap-2 rounded bg-primary px-4 text-sm font-medium text-on-primary"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>{t("retry")}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const { transaction, idempotencyRecord, webhookEvent, events, replayCount } =
    trace;
  const totalRequests = Math.max(1, 1 + replayCount);
  const lastAttempt = webhookEvent?.attempts[webhookEvent.attempts.length - 1];

  const railState: RailVisualState = {
    requestCount: Math.min(5, totalRequests),
    requestStatus: "success",
    lockStatus: "success",
    lockNote:
      replayCount > 0
        ? t("railLockReplayed", { n: replayCount })
        : t("railLockSingle"),
    replayedCount: replayCount,
    ledgerStatus: "success",
    ledgerNote: t("railLedgerDelta", {
      debit: formatMoneyMinor(-transaction.amountMinor, lang),
      credit: `+${formatMoneyMinor(transaction.amountMinor, lang)}`,
    }),
    webhookStatus:
      webhookEvent?.status === "delivered"
        ? "success"
        : webhookEvent?.status === "dead_letter"
          ? "failed"
          : "waiting",
    webhookNote:
      webhookEvent?.status === "delivered"
        ? t("railWebhookDelivered", {
            ms: formatLatencyMs(lastAttempt?.latencyMs ?? 0, lang),
          })
        : webhookEvent
          ? t("railWebhookDlq", {
              status: lastAttempt?.httpStatus ?? 500,
              attempts: webhookEvent.attemptCount,
            })
          : "",
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6">
      {/* Back navigation */}
      <div>
        <Link
          href="/studio/transactions"
          className="lg-transition touch-target inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t("traceBack")}</span>
        </Link>
      </div>

      {/* Header & Key Numbers */}
      <div className="rounded-lg border lg-border bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-primary">
                {transaction.referenceCode}
              </span>
              <StatusBadge kind={transaction.status} compact />
              {webhookEvent ? (
                <StatusBadge kind={webhookEvent.status} compact />
              ) : null}
            </div>
            <h1 className="mt-2 text-xl font-semibold text-ink sm:text-2xl">
              {transaction.description}
            </h1>
            <p className="mt-1 font-mono text-xs text-muted">
              id: {transaction.id} · {formatTimestamp(transaction.createdAt, lang)}
            </p>
          </div>

          <div className="text-left sm:text-right">
            <p className="tabular-money text-2xl font-semibold text-ink">
              {formatMoneyMinor(transaction.amountMinor, lang)}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {replayCount === 0
                ? t("txIdemSingle")
                : t("txIdemMulti", {
                    total: totalRequests,
                    dups: replayCount,
                  })}
            </p>
          </div>
        </div>

        <dl className="mt-4 grid gap-3 border-t lg-border pt-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted">{t("traceSummaryReplays")}</dt>
            <dd className="tabular-money mt-0.5 text-base font-semibold text-primary">
              {replayCount}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t("traceSummaryEvents")}</dt>
            <dd className="tabular-money mt-0.5 text-base font-semibold text-ink">
              {events.length}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t("traceSummaryDuration")}</dt>
            <dd className="tabular-money mt-0.5 text-base font-semibold text-ink">
              {formatLatencyMs(trace.totalDurationMs, lang)}
            </dd>
          </div>
        </dl>
      </div>

      {/* TraceRail populated from real recorded TraceEvents */}
      <TraceRail rail={railState} />

      {/* Double-Entry Ledger Table (Debit / Credit columns + Total footer) */}
      <section className="space-y-2.5">
        <h2 className="text-base font-semibold text-ink">
          {t("traceEntriesHeading")}
        </h2>
        <LedgerTable entries={transaction.entries} />
      </section>

      {/* Idempotency & Webhook Metadata */}
      <div className="grid gap-4 md:grid-cols-2">
        {idempotencyRecord ? (
          <section className="rounded-lg border lg-border bg-surface p-4">
            <h2 className="text-sm font-semibold text-ink">
              {t("traceIdemHeading")}
            </h2>
            <dl className="mt-3 space-y-2 text-xs">
              <div>
                <dt className="text-muted">Idempotency-Key</dt>
                <dd className="mt-0.5 break-all font-mono text-ink">
                  {idempotencyRecord.key}
                </dd>
              </div>
              <div>
                <dt className="text-muted">{t("traceFingerprint")}</dt>
                <dd className="mt-0.5 break-all font-mono text-ink">
                  {idempotencyRecord.requestFingerprint}
                </dd>
              </div>
              <div>
                <dt className="text-muted">{t("traceHits")}</dt>
                <dd className="tabular-money mt-0.5 font-semibold text-ink">
                  {idempotencyRecord.hitCount}
                </dd>
              </div>
            </dl>
          </section>
        ) : null}

        {webhookEvent ? (
          <section className="rounded-lg border lg-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">
                {t("traceWebhookHeading")}
              </h2>
              <StatusBadge kind={webhookEvent.status} compact />
            </div>
            <dl className="mt-3 space-y-2 text-xs">
              <div>
                <dt className="text-muted">Event ID</dt>
                <dd className="mt-0.5 font-mono text-ink">{webhookEvent.id}</dd>
              </div>
              <div>
                <dt className="text-muted">{t("whReceiverBadge")}</dt>
                <dd className="mt-0.5 font-mono text-muted">
                  {webhookEvent.endpointUrl}
                </dd>
              </div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              {webhookEvent.status === "dead_letter" ? (
                <button
                  type="button"
                  disabled={replaying}
                  onClick={() => void handleReplayWebhook(webhookEvent)}
                  className="lg-transition touch-target inline-flex items-center gap-1.5 rounded bg-primary px-3.5 text-xs font-medium text-on-primary hover:bg-primary-hover disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${replaying ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  <span>
                    {replaying ? t("whReplayingBtn") : t("whReplayBtn")}
                  </span>
                </button>
              ) : null}
              <Link
                href={`/studio/webhooks?event=${webhookEvent.id}`}
                className="lg-transition touch-target inline-flex items-center gap-1.5 rounded border lg-border bg-surface px-3.5 text-xs font-medium text-ink hover:border-primary hover:text-primary"
              >
                <Webhook className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("traceOpenWebhook")}</span>
              </Link>
            </div>
          </section>
        ) : null}
      </div>

      {/* Chronological Recorded TraceEvent Timeline */}
      <section className="rounded-lg border lg-border bg-surface p-5">
        <h2 className="text-base font-semibold text-ink">
          {t("traceTimelineHeading")}
        </h2>

        <ol className="mt-4 divide-y divide-line">
          {events.map((ev, index) => (
            <li key={ev.id} className="py-3.5 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="tabular-money font-mono text-xs text-muted">
                    #{index + 1}
                  </span>
                  <span className="text-sm font-semibold text-ink">
                    {stageLabel(ev.stage)}
                  </span>
                  <StatusBadge kind={ev.status} compact />
                </div>
                <div className="tabular-money flex items-center gap-3 font-mono text-xs text-muted">
                  <span>{formatLatencyMs(ev.durationMs, lang)}</span>
                  <span>{formatTimestamp(ev.startedAt, lang)}</span>
                </div>
              </div>

              {ev.errorMessage ? (
                <p className="mt-1.5 text-xs font-medium text-debit">
                  {ev.errorMessage}
                </p>
              ) : null}

              {ev.request || ev.response ? (
                <details className="group mt-2">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-primary hover:underline">
                    <ChevronDown
                      className="h-3.5 w-3.5 transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                    <span>
                      {ev.request && ev.response
                        ? `${t("tracePayloadRequest")} / ${t("tracePayloadResponse")}`
                        : ev.request
                          ? t("tracePayloadRequest")
                          : t("tracePayloadResponse")}
                    </span>
                  </summary>
                  <div className="mt-2 grid gap-2 md:grid-cols-2">
                    {ev.request ? (
                      <pre className="overflow-x-auto rounded border border-code-border bg-code-surface p-3 font-mono text-xs text-code-ink">
                        {JSON.stringify(ev.request, null, 2)}
                      </pre>
                    ) : null}
                    {ev.response ? (
                      <pre className="overflow-x-auto rounded border border-code-border bg-code-surface p-3 font-mono text-xs text-code-ink">
                        {JSON.stringify(ev.response, null, 2)}
                      </pre>
                    ) : null}
                  </div>
                </details>
              ) : null}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
