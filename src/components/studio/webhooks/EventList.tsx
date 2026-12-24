"use client";

import { Database, Eye, RefreshCw, ShieldCheck } from "lucide-react";
import { StatusBadge } from "@/components/studio/shared/StatusBadge";
import { useT } from "@/lib/copy";
import { formatLatencyMs, formatTimestamp, useLang } from "@/lib/i18n";
import type { WebhookEvent } from "@/server/domain/ledger.types";
import { cn } from "@/lib/utils";

export type WebhookFilter = "all" | "dead_letter" | "delivered";

interface EventListProps {
  events: WebhookEvent[];
  filter: WebhookFilter;
  onFilterChange: (next: WebhookFilter) => void;
  onInspect: (event: WebhookEvent, trigger: HTMLElement | null) => void;
  onReplay: (eventId: string) => Promise<void>;
  replayingId: string | null;
  onLoadSample: () => Promise<void>;
  resetting: boolean;
}

export function EventList({
  events,
  filter,
  onFilterChange,
  onInspect,
  onReplay,
  replayingId,
  onLoadSample,
  resetting,
}: EventListProps) {
  const t = useT();
  const [lang] = useLang();

  const visible = events.filter((ev) => {
    if (filter === "dead_letter") return ev.status === "dead_letter";
    if (filter === "delivered") return ev.status === "delivered";
    return true;
  });

  const tabs: { id: WebhookFilter; label: string }[] = [
    { id: "all", label: t("whFilterAll") },
    { id: "dead_letter", label: t("whFilterDlq") },
    { id: "delivered", label: t("whFilterDelivered") },
  ];

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label={t("whFilterAll")} className="flex flex-wrap gap-1.5">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onFilterChange(tab.id)}
              aria-pressed={filter === tab.id}
              className={cn(
                "lg-transition touch-target rounded border px-3 text-xs font-medium",
                filter === tab.id
                  ? "border-primary bg-primary text-on-primary"
                  : "lg-border bg-surface text-muted hover:text-ink"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          <span>{t("whReceiverBadge")}</span>
        </span>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-lg border border-dashed lg-border bg-surface px-6 py-10 text-center">
          <h2 className="text-base font-semibold text-ink">
            {t("whEmptyTitle")}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            {t("whEmptyBody")}
          </p>
          <button
            type="button"
            disabled={resetting}
            onClick={() => void onLoadSample()}
            className="lg-transition touch-target mt-4 inline-flex items-center gap-1.5 rounded bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-60"
          >
            <Database className="h-4 w-4" aria-hidden="true" />
            <span>{t("loadSample")}</span>
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-lg border lg-border bg-surface">
          {visible.map((ev) => {
            const last = ev.attempts[ev.attempts.length - 1];
            const isReplaying = replayingId === ev.id;

            return (
              <li
                key={ev.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-ink">
                      {ev.id}
                    </span>
                    <StatusBadge kind={ev.status} compact />
                    <span className="tabular-money font-mono text-xs text-muted">
                      {ev.attemptCount === 1
                        ? t("whAttemptSingle")
                        : t("whAttemptsLabel", { n: ev.attemptCount })}
                    </span>
                    {last ? (
                      <span className="tabular-money font-mono text-xs text-muted">
                        · HTTP {last.httpStatus ?? "ERR"} ·{" "}
                        {formatLatencyMs(last.latencyMs, lang)}
                      </span>
                    ) : null}
                  </div>
                  <p className="truncate font-mono text-xs text-muted">
                    {ev.endpointUrl} · {formatTimestamp(ev.createdAt, lang)}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {ev.status === "dead_letter" ? (
                    <button
                      type="button"
                      disabled={isReplaying}
                      onClick={() => void onReplay(ev.id)}
                      className="lg-transition touch-target inline-flex items-center gap-1.5 rounded bg-primary px-3.5 text-xs font-medium text-on-primary hover:bg-primary-hover disabled:opacity-60"
                    >
                      <RefreshCw
                        className={cn(
                          "h-3.5 w-3.5",
                          isReplaying && "animate-spin"
                        )}
                        aria-hidden="true"
                      />
                      <span>
                        {isReplaying ? t("whReplayingBtn") : t("whReplayBtn")}
                      </span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={(e) => onInspect(ev, e.currentTarget)}
                    className="lg-transition touch-target inline-flex items-center gap-1.5 rounded border lg-border bg-surface px-3.5 text-xs font-medium text-ink hover:border-primary hover:text-primary"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t("whInspectBtn")}</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
