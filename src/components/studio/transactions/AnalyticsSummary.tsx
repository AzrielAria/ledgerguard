"use client";

import { useT } from "@/lib/copy";
import { formatLatencyMs, formatNumber, useLang } from "@/lib/i18n";
import type { LedgerAnalytics } from "@/server/domain/ledger.types";

interface AnalyticsSummaryProps {
  analytics: LedgerAnalytics | null;
}

export function AnalyticsSummary({ analytics }: AnalyticsSummaryProps) {
  const t = useT();
  const [lang] = useLang();

  if (!analytics) return null;

  const sampleCount = analytics.webhookAttemptSampleCount;
  const p95Display =
    analytics.p95LatencyMs !== null
      ? formatLatencyMs(analytics.p95LatencyMs, lang)
      : t("analyticsInsufficientData");

  const successRateDisplay =
    analytics.webhookSuccessRate !== null
      ? `${new Intl.NumberFormat(lang === "id" ? "id-ID" : "en-US", {
          maximumFractionDigits: 1,
        }).format(analytics.webhookSuccessRate)}%`
      : t("analyticsNoEvents");

  return (
    <section
      aria-label={t("analyticsHeading")}
      className="rounded-lg border lg-border bg-surface"
    >
      <div className="grid divide-y divide-line sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5 lg:divide-x">
        {/* Total Transactions */}
        <div className="p-4">
          <p className="text-xs font-medium text-muted">
            {t("analyticsTxCount")}
          </p>
          <p className="tabular-money mt-1 text-xl font-semibold text-ink">
            {formatNumber(analytics.totalTransactions, lang)}
          </p>
        </div>

        {/* Duplicates Prevented */}
        <div className="p-4 sm:border-l lg-border lg:border-l-0">
          <p className="text-xs font-medium text-muted">
            {t("analyticsDupsPrevented")}
          </p>
          <p className="tabular-money mt-1 text-xl font-semibold text-primary">
            {formatNumber(analytics.preventedDuplicateCharges, lang)}
          </p>
        </div>

        {/* DLQ Count */}
        <div className="p-4 sm:border-t lg-border lg:border-t-0">
          <p className="text-xs font-medium text-muted">
            {t("analyticsDlqCount")}
          </p>
          <p
            className={
              analytics.deadLetterCount > 0
                ? "tabular-money mt-1 text-xl font-semibold text-warn"
                : "tabular-money mt-1 text-xl font-semibold text-credit"
            }
          >
            {formatNumber(analytics.deadLetterCount, lang)}
          </p>
        </div>

        {/* Webhook Success Rate */}
        <div className="p-4 sm:border-l sm:border-t lg-border lg:border-l-0 lg:border-t-0">
          <p className="text-xs font-medium text-muted">
            {t("analyticsSuccessRate")}
          </p>
          <p className="tabular-money mt-1 text-xl font-semibold text-ink">
            {successRateDisplay}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {t("analyticsSamples", { n: analytics.webhookEventCount })}
          </p>
        </div>

        {/* p95 Latency (Strictly requires N >= 20 samples!) */}
        <div className="p-4 sm:col-span-2 sm:border-t lg-border lg:col-span-1 lg:border-t-0">
          <p className="text-xs font-medium text-muted">{t("analyticsP95")}</p>
          <p
            className={
              analytics.p95LatencyMs !== null
                ? "tabular-money mt-1 text-xl font-semibold text-ink"
                : "mt-1.5 text-sm font-medium text-muted"
            }
          >
            {p95Display}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {t("analyticsSamples", { n: sampleCount })}
          </p>
        </div>
      </div>
    </section>
  );
}
