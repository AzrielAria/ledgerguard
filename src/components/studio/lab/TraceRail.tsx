"use client";

import {
  ArrowDown,
  ArrowRight,
  BookOpenCheck,
  KeyRound,
  Webhook,
} from "lucide-react";
import type { RailVisualState } from "@/components/studio/hooks/useScenario";
import { StatusBadge } from "@/components/studio/shared/StatusBadge";
import type { CopyKey } from "@/lib/copy";
import { useT } from "@/lib/copy";
import { formatLatencyMs, formatMoneyMinor, useLang } from "@/lib/i18n";
import type { TraceStatus } from "@/server/domain/ledger.types";
import { cn } from "@/lib/utils";

interface TraceRailProps {
  rail: RailVisualState;
  compact?: boolean;
  className?: string;
}

function strokeClassForStatus(status: TraceStatus): string {
  switch (status) {
    case "success":
      return "text-credit";
    case "failed":
      return "text-debit";
    case "running":
      return "text-primary rail-running";
    case "skipped":
      return "text-line-strong";
    default:
      return "text-line-strong";
  }
}

function nodeBorderClass(status: TraceStatus): string {
  switch (status) {
    case "success":
      return "border-credit/45 bg-surface";
    case "failed":
      return "border-debit/50 bg-debit-soft";
    case "running":
      return "border-primary bg-primary-soft";
    case "skipped":
      return "border-dashed lg-border bg-ground";
    default:
      return "lg-border bg-surface";
  }
}

export function TraceRail({ rail, compact = false, className }: TraceRailProps) {
  const t = useT();
  const [lang] = useLang();
  const count = Math.max(1, Math.min(5, rail.requestCount));
  const reqIndices = Array.from({ length: count }, (_, idx) => idx + 1);
  const incomingStroke = strokeClassForStatus(rail.requestStatus);
  const lockToLedgerStroke = strokeClassForStatus(rail.ledgerStatus);
  const ledgerToHookStroke = strokeClassForStatus(rail.webhookStatus);

  const resolveNote = (
    spec:
      | {
          key: CopyKey;
          vars?: Record<string, string | number>;
          amountMinor?: number;
          latencyMs?: number;
        }
      | undefined,
    fallback: string
  ): string => {
    if (!spec) return fallback;
    const vars: Record<string, string | number> = { ...(spec.vars ?? {}) };
    if (typeof spec.amountMinor === "number") {
      vars.debit = formatMoneyMinor(-spec.amountMinor, lang);
      vars.credit = `+${formatMoneyMinor(spec.amountMinor, lang)}`;
    }
    if (typeof spec.latencyMs === "number") {
      vars.ms = formatLatencyMs(spec.latencyMs, lang);
    }
    return t(spec.key, vars);
  };

  const lockDisplayNote = resolveNote(rail.lockNoteSpec, rail.lockNote);
  const ledgerDisplayNote = resolveNote(rail.ledgerNoteSpec, rail.ledgerNote);
  const webhookDisplayNote = resolveNote(rail.webhookNoteSpec, rail.webhookNote);

  const isIdle =
    rail.requestStatus === "waiting" &&
    rail.lockStatus === "waiting" &&
    rail.ledgerStatus === "waiting" &&
    rail.webhookStatus === "waiting";

  // SVG Y coordinates for converging lines (viewBox height 160)
  const yPositions =
    count === 1
      ? [80]
      : count === 2
        ? [44, 116]
        : [16, 48, 80, 112, 144];

  return (
    <div
      aria-label={t("railTitle")}
      className={cn(
        "rounded-lg border lg-border bg-surface",
        compact ? "p-4" : "p-5",
        className
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b lg-border pb-3">
        <div>
          <h2 className="text-base font-semibold text-ink">{t("railTitle")}</h2>
          {!compact ? (
            <p className="mt-0.5 text-xs text-muted">{t("railSubtitle")}</p>
          ) : null}
        </div>
        <span className="font-mono text-xs text-muted">
          {count > 1 ? t("railReqBurst", { n: count }) : t("railReqSingle")}
        </span>
      </div>

      {/* DESKTOP HORIZONTAL CONVERGING RAIL (md+ or always if compact on sm+) */}
      <div className={cn("hidden pt-5", compact ? "sm:block" : "md:block")}>
        <div className="grid grid-cols-[auto_64px_1fr_28px_1fr_28px_1fr] items-center gap-0">
          {/* Column 1: Incoming Requests */}
          <div className="flex flex-col justify-between gap-1.5 py-1">
            {reqIndices.map((n) => (
              <div
                key={n}
                className={cn(
                  "lg-transition flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded border px-2 font-mono text-xs",
                  rail.requestStatus === "success"
                    ? "border-credit/40 bg-credit-soft text-credit"
                    : rail.requestStatus === "running"
                      ? "border-primary/40 bg-primary-soft text-primary rail-running"
                      : "lg-border bg-ground text-muted"
                )}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                <span>{t("railReqLabel", { n })}</span>
              </div>
            ))}
          </div>

          {/* Column 2: Converging SVG curves (5 -> 1!) */}
          <svg
            viewBox="0 0 64 160"
            className="h-40 w-16 overflow-visible"
            aria-hidden="true"
          >
            {yPositions.map((y, idx) => (
              <path
                key={y}
                d={`M 0 ${y} C 28 ${y}, 34 80, 62 80`}
                fill="none"
                stroke="currentColor"
                strokeWidth={idx === 0 || count === 1 ? 2.25 : 1.75}
                strokeDasharray={
                  rail.requestStatus === "waiting" ? "4 4" : undefined
                }
                className={cn("lg-transition", incomingStroke)}
              />
            ))}
            <polygon
              points="58,75 64,80 58,85"
              fill="currentColor"
              className={cn("lg-transition", incomingStroke)}
            />
          </svg>

          {/* Column 3: Idempotency Lock Node */}
          <div
            className={cn(
              "lg-transition flex min-h-[124px] flex-col justify-between rounded-lg border p-3",
              nodeBorderClass(rail.lockStatus)
            )}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                <KeyRound
                  className="h-3.5 w-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>{t("railStageLockShort")}</span>
              </span>
            </div>
            <p className="my-2 text-xs leading-snug text-muted">
              {lockDisplayNote || t("railStageLock")}
            </p>
            <StatusBadge kind={rail.lockStatus} compact />
          </div>

          {/* Connector: Lock -> Ledger */}
          <div className="flex items-center justify-center">
            <ArrowRight
              className={cn("h-4 w-4", lockToLedgerStroke)}
              aria-hidden="true"
            />
          </div>

          {/* Column 5: Double-Entry Ledger Commit Node */}
          <div
            className={cn(
              "lg-transition flex min-h-[124px] flex-col justify-between rounded-lg border p-3",
              nodeBorderClass(rail.ledgerStatus)
            )}
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <BookOpenCheck
                className="h-3.5 w-3.5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <span>{t("railStageLedger")}</span>
            </span>
            <p className="tabular-money my-2 text-xs leading-snug text-ink">
              {ledgerDisplayNote || "BIGINT · Σ = 0"}
            </p>
            <StatusBadge kind={rail.ledgerStatus} compact />
          </div>

          {/* Connector: Ledger -> Webhook */}
          <div className="flex items-center justify-center">
            <ArrowRight
              className={cn("h-4 w-4", ledgerToHookStroke)}
              aria-hidden="true"
            />
          </div>

          {/* Column 7: Webhook Delivery Node */}
          <div
            className={cn(
              "lg-transition flex min-h-[124px] flex-col justify-between rounded-lg border p-3",
              nodeBorderClass(rail.webhookStatus)
            )}
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Webhook
                className="h-3.5 w-3.5 shrink-0 text-primary"
                aria-hidden="true"
              />
              <span>{t("railStageWebhook")}</span>
            </span>
            <p className="my-2 text-xs leading-snug text-muted">
              {webhookDisplayNote || "HMAC-SHA256"}
            </p>
            <StatusBadge kind={rail.webhookStatus} compact />
          </div>
        </div>
      </div>

      {/* MOBILE VERTICAL RAIL (< md, matches plan §5.6 wireframe) */}
      <div className={cn("space-y-2 pt-4", compact ? "sm:hidden" : "md:hidden")}>
        {/* Incoming Requests */}
        <div
          className={cn(
            "flex items-center justify-between rounded border px-3 py-2.5",
            nodeBorderClass(rail.requestStatus)
          )}
        >
          <span className="font-mono text-xs font-semibold text-ink">
            {count > 1 ? t("railReqBurst", { n: count }) : t("railReqSingle")}
          </span>
          <StatusBadge kind={rail.requestStatus} compact />
        </div>

        <div className="flex justify-center">
          <ArrowDown
            className={cn("h-4 w-4", incomingStroke)}
            aria-hidden="true"
          />
        </div>

        {/* Idempotency Lock */}
        <div
          className={cn(
            "rounded border px-3 py-2.5",
            nodeBorderClass(rail.lockStatus)
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <KeyRound className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>{t("railStageLockShort")}</span>
            </span>
            <StatusBadge kind={rail.lockStatus} compact />
          </div>
          {lockDisplayNote ? (
            <p className="mt-1 text-xs text-muted">{lockDisplayNote}</p>
          ) : null}
        </div>

        <div className="flex justify-center">
          <ArrowDown
            className={cn("h-4 w-4", lockToLedgerStroke)}
            aria-hidden="true"
          />
        </div>

        {/* Ledger Commit */}
        <div
          className={cn(
            "rounded border px-3 py-2.5",
            nodeBorderClass(rail.ledgerStatus)
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <BookOpenCheck
                className="h-3.5 w-3.5 text-primary"
                aria-hidden="true"
              />
              <span>{t("railStageLedger")}</span>
            </span>
            <StatusBadge kind={rail.ledgerStatus} compact />
          </div>
          {ledgerDisplayNote ? (
            <p className="tabular-money mt-1 text-xs text-ink">
              {ledgerDisplayNote}
            </p>
          ) : null}
        </div>

        <div className="flex justify-center">
          <ArrowDown
            className={cn("h-4 w-4", ledgerToHookStroke)}
            aria-hidden="true"
          />
        </div>

        {/* Webhook Delivery */}
        <div
          className={cn(
            "rounded border px-3 py-2.5",
            nodeBorderClass(rail.webhookStatus)
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Webhook className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>{t("railStageWebhook")}</span>
            </span>
            <StatusBadge kind={rail.webhookStatus} compact />
          </div>
          {webhookDisplayNote ? (
            <p className="mt-1 text-xs text-muted">{webhookDisplayNote}</p>
          ) : null}
        </div>
      </div>

      {isIdle && !compact ? (
        <p className="mt-4 border-t lg-border pt-3 text-xs text-muted">
          {t("railIdleHint")}
        </p>
      ) : null}
    </div>
  );
}
