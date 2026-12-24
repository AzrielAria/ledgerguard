"use client";

import { AlertTriangle, ArrowRight, Loader2, Play, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { useLedger } from "@/components/studio/hooks/useLedger";
import { useScenario } from "@/components/studio/hooks/useScenario";
import { ResultSummary } from "@/components/studio/lab/ResultSummary";
import { ScenarioPicker } from "@/components/studio/lab/ScenarioPicker";
import { TraceRail } from "@/components/studio/lab/TraceRail";
import { StatusBadge } from "@/components/studio/shared/StatusBadge";
import { useT } from "@/lib/copy";
import { formatMoneyMinor, formatSignedMoneyMinor, useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function LabView() {
  const t = useT();
  const [lang] = useLang();
  const searchParams = useSearchParams();
  const { snapshot, loading, error, lastBalanceDeltas, refresh } = useLedger();
  const {
    selectedScenario,
    selectScenario,
    busy,
    rail,
    outcome,
    runPresetScenario,
    runManualTransfer,
  } = useScenario();

  const autoRanRef = useRef<string | null>(null);
  const runParam = searchParams.get("run");

  useEffect(() => {
    if (!runParam || autoRanRef.current === runParam) return;
    if (runParam === "duplicate_5x" || runParam === "webhook_fail") {
      autoRanRef.current = runParam;
      void runPresetScenario(runParam);
    }
  }, [runParam, runPresetScenario]);

  if (loading && !snapshot) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div
          className="grid gap-4 lg:grid-cols-12"
          aria-busy="true"
          aria-label={t("loading")}
        >
          <div className="h-72 animate-pulse rounded-lg border lg-border bg-surface lg:col-span-3" />
          <div className="h-72 animate-pulse rounded-lg border lg-border bg-surface lg:col-span-6" />
          <div className="h-72 animate-pulse rounded-lg border lg-border bg-surface lg:col-span-3" />
        </div>
      </div>
    );
  }

  if (error && !snapshot) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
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
                onClick={() => void refresh()}
                className="lg-transition touch-target mt-4 inline-flex items-center gap-2 rounded bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover"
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

  const accounts = snapshot?.accounts ?? [];
  const dlqCount = snapshot?.invariants.deadLetterCount ?? 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
      <h1 className="sr-only">{t("navLab")}</h1>

      {/* 3-Column Desktop Operations Layout (plan §5.5 wireframe) */}
      <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
        {/* Left: Scenario Picker (3 cols) */}
        <div className="lg:col-span-3">
          <ScenarioPicker
            selected={selectedScenario}
            onSelect={selectScenario}
            onRunPreset={() => void runPresetScenario()}
            onRunManual={runManualTransfer}
            accounts={accounts}
            busy={busy}
          />
        </div>

        {/* Center: Live Rel Transaksi TraceRail + Immediate Result Summary (6 cols) */}
        <div className="space-y-4 lg:col-span-6">
          <TraceRail rail={rail} />
          <ResultSummary outcome={outcome} />
        </div>

        {/* Right: Live Balances + Failed Webhook DLQ Count (3 cols) */}
        <aside className="space-y-4 lg:col-span-3">
          {/* Balances */}
          <section
            aria-label={t("balancesHeading")}
            className="rounded-lg border lg-border bg-surface p-4"
          >
            <div className="flex items-center justify-between gap-2 border-b lg-border pb-2.5">
              <h2 className="text-sm font-semibold text-ink">
                {t("balancesHeading")}
              </h2>
              <span className="font-mono text-xs text-muted">USD</span>
            </div>

            <ul className="mt-2 divide-y divide-line">
              {accounts.map((account) => {
                const delta = lastBalanceDeltas[account.id] ?? 0;
                return (
                  <li key={account.id} className="py-2.5 first:pt-1 last:pb-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">
                          {account.name}
                        </p>
                        <p className="font-mono text-xs text-muted">
                          {account.code}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="tabular-money text-sm font-semibold text-ink">
                          {formatMoneyMinor(account.balanceMinor, lang)}
                        </p>
                        {delta !== 0 ? (
                          <p
                            className={cn(
                              "tabular-money text-xs font-medium",
                              delta < 0 ? "text-debit" : "text-credit"
                            )}
                          >
                            {formatSignedMoneyMinor(delta, lang)}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* DLQ Queue Box */}
          <section
            aria-label={t("dlqHeading")}
            className="rounded-lg border lg-border bg-surface p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">
                {t("dlqHeading")}
              </h2>
              <StatusBadge
                kind={dlqCount > 0 ? "dead_letter" : "delivered"}
                label={String(dlqCount)}
                compact
              />
            </div>

            <p className="mt-2 text-xs text-muted">
              {dlqCount === 0
                ? t("dlqClear")
                : dlqCount === 1
                  ? t("dlqWaitingCount", { n: dlqCount })
                  : t("dlqWaitingCountPlural", { n: dlqCount })}
            </p>

            <Link
              href="/studio/webhooks"
              className="lg-transition touch-target mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded border lg-border bg-surface px-3 text-xs font-medium text-ink hover:border-primary hover:text-primary"
            >
              <span>{t("dlqReview")}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </section>
        </aside>
      </div>

      {/* Mobile Sticky Bottom Run CTA (plan §5.6 — anchored cleanly above mobile nav) */}
      {selectedScenario !== "manual" ? (
        <div className="fixed inset-x-0 bottom-[56px] z-20 border-t lg-border bg-surface/95 px-4 py-2.5 backdrop-blur-xs lg:hidden">
          <button
            type="button"
            disabled={busy}
            onClick={() => void runPresetScenario()}
            className="lg-transition touch-target inline-flex w-full items-center justify-center gap-2 rounded bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{busy ? t("labRunning") : t("labRun")}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
