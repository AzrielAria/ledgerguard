"use client";

import { ArrowRight, Webhook } from "lucide-react";
import Link from "next/link";
import type { ScenarioRunOutcome } from "@/components/studio/hooks/useScenario";
import { StatusBadge } from "@/components/studio/shared/StatusBadge";
import { useT } from "@/lib/copy";
import { formatLatencyMs, useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface ResultSummaryProps {
  outcome: ScenarioRunOutcome | null;
}

export function ResultSummary({ outcome }: ResultSummaryProps) {
  const t = useT();
  const [lang] = useLang();

  if (!outcome) return null;

  const badgeKind =
    outcome.tone === "ok"
      ? "success"
      : outcome.tone === "warn"
        ? "dead_letter"
        : "failed";

  const headlineText = outcome.headlineSpec
    ? t(outcome.headlineSpec.key, outcome.headlineSpec.vars)
    : outcome.headline;
  const microcopyText = outcome.microcopySpec
    ? t(outcome.microcopySpec.key, outcome.microcopySpec.vars)
    : outcome.microcopy;

  return (
    <section
      aria-live="polite"
      aria-label={t("resultHeading")}
      className={cn(
        "rounded-lg border p-4",
        outcome.tone === "ok"
          ? "border-credit/40 bg-surface"
          : outcome.tone === "warn"
            ? "border-warn/40 bg-surface"
            : "border-debit/40 bg-surface"
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <StatusBadge kind={badgeKind} compact />
          <h3 className="text-sm font-semibold text-ink">{headlineText}</h3>
        </div>
        {outcome.latencyMs !== null ? (
          <span className="tabular-money font-mono text-xs text-muted">
            {formatLatencyMs(outcome.latencyMs, lang)}
          </span>
        ) : null}
      </div>

      {microcopyText ? (
        <p className="mt-2 rounded border lg-border bg-ground px-3 py-2 text-sm text-ink">
          {microcopyText}
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t lg-border pt-3">
        <div className="space-y-0.5 font-mono text-xs text-muted">
          <p>{outcome.httpSummary}</p>
          <p className="truncate">Idempotency-Key: {outcome.idempotencyKey}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {outcome.transactionId ? (
            <Link
              href={`/studio/transactions/${outcome.transactionId}`}
              className="lg-transition touch-target inline-flex items-center gap-1.5 rounded bg-primary px-3.5 text-xs font-medium text-on-primary hover:bg-primary-hover"
            >
              <span>{t("resultViewTrace")}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : null}

          {outcome.webhookId && outcome.tone === "warn" ? (
            <Link
              href={`/studio/webhooks?event=${outcome.webhookId}`}
              className="lg-transition touch-target inline-flex items-center gap-1.5 rounded border lg-border bg-surface px-3.5 text-xs font-medium text-ink hover:border-primary hover:text-primary"
            >
              <Webhook className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("resultReviewWebhook")}</span>
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
