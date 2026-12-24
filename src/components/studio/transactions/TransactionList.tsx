"use client";

import {
  AlertTriangle,
  ArrowRight,
  Database,
  RefreshCw,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useLedger } from "@/components/studio/hooks/useLedger";
import { SandboxExportLinks } from "@/components/studio/shared/SandboxControls";
import { StatusBadge } from "@/components/studio/shared/StatusBadge";
import { AnalyticsSummary } from "@/components/studio/transactions/AnalyticsSummary";
import { useT } from "@/lib/copy";
import { formatMoneyMinor, formatTimestamp, useLang } from "@/lib/i18n";
import type {
  LedgerAnalytics,
  TransactionListItem,
} from "@/server/domain/ledger.types";
import { cn } from "@/lib/utils";

type StatusFilter = "all" | "delivered" | "dead_letter" | "replayed";

export function TransactionList() {
  const t = useT();
  const [lang] = useLang();
  const { snapshot, resetSandbox, resetting } = useLedger();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<TransactionListItem[]>([]);
  const [analytics, setAnalytics] = useState<LedgerAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async (status: StatusFilter, q: string) => {
    try {
      const params = new URLSearchParams();
      if (status !== "all") params.set("status", status);
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/v1/transactions?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        data: {
          transactions: TransactionListItem[];
          total: number;
          analytics: LedgerAnalytics;
        };
      };
      setItems(json.data.transactions);
      setAnalytics(json.data.analytics);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      void loadList(statusFilter, query);
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [statusFilter, query, loadList, snapshot?.invariants.totalTransactions]);

  const filterTabs: { id: StatusFilter; label: string }[] = [
    { id: "all", label: t("txFilterAll") },
    { id: "delivered", label: t("txFilterDelivered") },
    { id: "dead_letter", label: t("txFilterDlq") },
    { id: "replayed", label: t("txFilterReplayed") },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-semibold text-ink sm:text-[28px] sm:leading-tight">
            {t("txPageTitle")}
          </h1>
          <p className="mt-1 text-sm text-muted">{t("txPageSub")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SandboxExportLinks />
        </div>
      </div>

      {/* Honest Analytics Strip (Stage 6C) */}
      <AnalyticsSummary analytics={analytics ?? snapshot?.analytics ?? null} />

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 rounded-lg border lg-border bg-surface p-4 md:flex-row md:items-center md:justify-between">
        <div
          role="group"
          aria-label={t("txFilterAll")}
          className="flex flex-wrap gap-1.5"
        >
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              aria-pressed={statusFilter === tab.id}
              className={cn(
                "lg-transition touch-target rounded border px-3 text-xs font-medium",
                statusFilter === tab.id
                  ? "border-primary bg-primary text-on-primary"
                  : "lg-border bg-surface text-muted hover:border-line-strong hover:text-ink"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("txSearchPlaceholder")}
            aria-label={t("txSearchPlaceholder")}
            className="min-h-[44px] w-full rounded border lg-border bg-ground pl-9 pr-3 text-sm text-ink placeholder:text-muted"
          />
        </div>
      </div>

      {/* Error State */}
      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-debit/40 bg-surface p-5"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-debit"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-semibold text-ink">{t("errTitle")}</p>
              <p className="mt-0.5 text-xs text-muted">{error}</p>
              <button
                type="button"
                onClick={() => void loadList(statusFilter, query)}
                className="touch-target mt-3 inline-flex items-center gap-1.5 rounded bg-primary px-3 text-xs font-medium text-on-primary"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("retry")}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Loading Skeleton */}
      {loading ? (
        <div
          aria-busy="true"
          aria-label={t("loading")}
          className="space-y-2 rounded-lg border lg-border bg-surface p-4"
        >
          <div className="h-12 animate-pulse rounded bg-ground" />
          <div className="h-12 animate-pulse rounded bg-ground" />
          <div className="h-12 animate-pulse rounded bg-ground" />
        </div>
      ) : items.length === 0 ? (
        /* Empty State with 1-click Load Sample (Principle 7) */
        <div className="rounded-lg border border-dashed lg-border bg-surface px-6 py-12 text-center">
          <h2 className="text-base font-semibold text-ink">
            {t("txEmptyTitle")}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">
            {t("txEmptyBody")}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              disabled={resetting}
              onClick={async () => {
                await resetSandbox("sample");
                setStatusFilter("all");
                setQuery("");
                await loadList("all", "");
              }}
              className="lg-transition touch-target inline-flex items-center gap-1.5 rounded bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-60"
            >
              <Database className="h-4 w-4" aria-hidden="true" />
              <span>{t("loadSample")}</span>
            </button>
            <Link
              href="/studio"
              className="lg-transition touch-target inline-flex items-center gap-1.5 rounded border lg-border bg-surface px-4 text-sm font-medium text-ink hover:border-primary hover:text-primary"
            >
              <span>{t("navLab")}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : (
        /* Transaction Table (Desktop) + Stacked Cards (Mobile) */
        <div className="overflow-hidden rounded-lg border lg-border bg-surface">
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b lg-border bg-ground text-xs font-semibold text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    {t("txColRef")}
                  </th>
                  <th scope="col" className="px-4 py-3">
                    {t("txColDesc")}
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    {t("txColAmount")}
                  </th>
                  <th scope="col" className="px-4 py-3">
                    {t("txColIdem")}
                  </th>
                  <th scope="col" className="px-4 py-3">
                    {t("txColWebhook")}
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    {t("txColAction")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((tx) => {
                  const dups = Math.max(0, tx.idempotencyHitCount - 1);
                  const idemLabel =
                    dups === 0
                      ? t("txIdemSingle")
                      : t("txIdemMulti", {
                          total: tx.idempotencyHitCount,
                          dups,
                        });

                  return (
                    <tr
                      key={tx.id}
                      className="lg-transition hover:bg-ground/60"
                    >
                      <td className="px-4 py-3 align-top">
                        <p className="font-mono text-xs font-semibold text-ink">
                          {tx.referenceCode}
                        </p>
                        <p className="tabular-money mt-0.5 text-xs text-muted">
                          {formatTimestamp(tx.createdAt, lang)}
                        </p>
                      </td>
                      <td className="max-w-xs px-4 py-3 align-top">
                        <p className="truncate font-medium text-ink">
                          {tx.description}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-xs text-muted">
                          {tx.idempotencyKey}
                        </p>
                      </td>
                      <td className="tabular-money px-4 py-3 text-right align-top font-semibold text-ink">
                        {formatMoneyMinor(tx.amountMinor, lang)}
                      </td>
                      <td className="px-4 py-3 align-top text-xs text-muted">
                        {idemLabel}
                      </td>
                      <td className="px-4 py-3 align-top">
                        {tx.webhookStatus ? (
                          <StatusBadge kind={tx.webhookStatus} compact />
                        ) : (
                          <span className="text-xs text-muted">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right align-top">
                        <Link
                          href={`/studio/transactions/${tx.id}`}
                          className="lg-transition inline-flex min-h-[36px] items-center gap-1 rounded border lg-border bg-surface px-3 text-xs font-medium text-ink hover:border-primary hover:text-primary"
                        >
                          <span>{t("txViewTrace")}</span>
                          <ArrowRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked List (< md) */}
          <ul className="divide-y divide-line md:hidden">
            {items.map((tx) => {
              const dups = Math.max(0, tx.idempotencyHitCount - 1);
              const idemLabel =
                dups === 0
                  ? t("txIdemSingle")
                  : t("txIdemMulti", {
                      total: tx.idempotencyHitCount,
                      dups,
                    });

              return (
                <li key={tx.id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-ink">
                        {tx.referenceCode}
                      </p>
                      <p className="mt-0.5 text-sm font-medium text-ink">
                        {tx.description}
                      </p>
                    </div>
                    <p className="tabular-money shrink-0 text-sm font-semibold text-ink">
                      {formatMoneyMinor(tx.amountMinor, lang)}
                    </p>
                  </div>

                  <p className="mt-1 truncate font-mono text-xs text-muted">
                    {tx.idempotencyKey}
                  </p>
                  <p className="mt-1 text-xs text-muted">{idemLabel}</p>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    {tx.webhookStatus ? (
                      <StatusBadge kind={tx.webhookStatus} compact />
                    ) : (
                      <span />
                    )}
                    <Link
                      href={`/studio/transactions/${tx.id}`}
                      className="lg-transition touch-target inline-flex items-center gap-1 rounded border lg-border bg-surface px-3 text-xs font-medium text-ink hover:border-primary hover:text-primary"
                    >
                      <span>{t("txViewTrace")}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
