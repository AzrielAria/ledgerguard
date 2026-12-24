"use client";

import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  History,
  X,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  type ActivityKind,
  useActivityLog,
} from "@/components/studio/hooks/useActivityLog";
import { useLedger } from "@/components/studio/hooks/useLedger";
import { type CopyKey, useT } from "@/lib/copy";
import { formatTimeShort, useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function ActivityHistoryDrawer() {
  const t = useT();
  const [lang] = useLang();
  const { activityOpen, setActivityOpen } = useLedger();
  const { items } = useActivityLog();
  const [filter, setFilter] = useState<"all" | ActivityKind>("all");
  const closeRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!activityOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setActivityOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previousFocusRef.current?.focus();
    };
  }, [activityOpen, setActivityOpen]);

  if (!activityOpen) return null;

  const visible =
    filter === "all" ? items : items.filter((item) => item.kind === filter);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/35"
      onClick={(e) => {
        if (e.target === e.currentTarget) setActivityOpen(false);
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="lg-activity-drawer-title"
        className="flex h-full w-full max-w-md flex-col border-l lg-border bg-surface shadow-xl"
      >
        <div className="flex items-center justify-between border-b lg-border px-5 py-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2
              id="lg-activity-drawer-title"
              className="text-base font-semibold text-ink"
            >
              {t("activityTitle")}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={() => setActivityOpen(false)}
            aria-label={t("close")}
            className="touch-target inline-flex items-center justify-center rounded text-muted hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 border-b lg-border bg-ground px-5 py-2.5">
          {(
            [
              { id: "all" as const, label: t("activityFilterAll") },
              { id: "transfer" as const, label: t("activityFilterTransfer") },
              { id: "webhook" as const, label: t("activityFilterWebhook") },
              { id: "sandbox" as const, label: t("activityFilterSandbox") },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              aria-pressed={filter === tab.id}
              className={cn(
                "lg-transition min-h-[36px] rounded border px-3 text-xs font-medium",
                filter === tab.id
                  ? "border-primary bg-primary text-on-primary"
                  : "lg-border bg-surface text-muted hover:text-ink"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {visible.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted">
              {t("activityEmpty")}
            </p>
          ) : (
            <ol className="divide-y divide-line">
              {visible.map((item) => {
                const ToneIcon =
                  item.statusTone === "ok"
                    ? CheckCircle2
                    : item.statusTone === "warn"
                      ? AlertTriangle
                      : XCircle;
                const toneColor =
                  item.statusTone === "ok"
                    ? "text-credit"
                    : item.statusTone === "warn"
                      ? "text-warn"
                      : "text-debit";

                return (
                  <li key={item.id} className="py-3 first:pt-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <ToneIcon
                          className={cn("mt-0.5 h-4 w-4 shrink-0", toneColor)}
                          aria-hidden="true"
                        />
                        <div>
                          <p className="text-sm font-medium text-ink">
                            {t(item.titleKey as CopyKey)}
                          </p>
                          <p className="mt-0.5 text-xs text-muted">
                            {item.summary}
                          </p>
                        </div>
                      </div>
                      <time
                        dateTime={item.timestampIso}
                        className="tabular-money shrink-0 text-xs text-muted"
                      >
                        {formatTimeShort(item.timestampIso, lang)}
                      </time>
                    </div>

                    {item.href ? (
                      <div className="mt-2 pl-6">
                        <Link
                          href={item.href}
                          onClick={() => setActivityOpen(false)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                        >
                          <span>{t("activityOpenItem")}</span>
                          <ArrowUpRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </Link>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </aside>
    </div>
  );
}
