"use client";

import {
  ArrowRight,
  Code2,
  Database,
  Download,
  FlaskConical,
  Globe,
  History,
  Home,
  ListChecks,
  RotateCcw,
  Search,
  Webhook,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLedger } from "@/components/studio/hooks/useLedger";
import { useT } from "@/lib/copy";
import { formatMoneyMinor, useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface PaletteItem {
  id: string;
  section: "nav" | "actions" | "tx";
  label: string;
  subtitle?: string;
  keywords: string;
  icon: "lab" | "tx" | "wh" | "api" | "home" | "action" | "download" | "lang";
  onSelect: () => void;
}

export function CommandPalette() {
  const t = useT();
  const [lang, setLang] = useLang();
  const router = useRouter();
  const {
    snapshot,
    commandPaletteOpen,
    setCommandPaletteOpen,
    setResetDialogOpen,
    setActivityOpen,
    resetSandbox,
  } = useLedger();

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onGlobalKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandPaletteOpen(!commandPaletteOpen);
      }
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, [commandPaletteOpen, setCommandPaletteOpen]);

  // Focus input on open & restore previous focus on close
  useEffect(() => {
    if (!commandPaletteOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setCommandPaletteOpen(false);
      }
    };
    window.addEventListener("keydown", onEscape);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onEscape);
      previousFocusRef.current?.focus();
    };
  }, [commandPaletteOpen, setCommandPaletteOpen]);

  const items = useMemo<PaletteItem[]>(() => {
    const closeAnd = (fn: () => void) => () => {
      setCommandPaletteOpen(false);
      setQuery("");
      fn();
    };

    const navItems: PaletteItem[] = [
      {
        id: "nav-lab",
        section: "nav",
        label: t("navLab"),
        subtitle: "/studio",
        keywords: "lab scenario trace rail studio",
        icon: "lab",
        onSelect: closeAnd(() => router.push("/studio")),
      },
      {
        id: "nav-tx",
        section: "nav",
        label: t("navTransactions"),
        subtitle: "/studio/transactions",
        keywords: "transactions trace explorer ledger journal",
        icon: "tx",
        onSelect: closeAnd(() => router.push("/studio/transactions")),
      },
      {
        id: "nav-wh",
        section: "nav",
        label: t("navWebhooks"),
        subtitle: "/studio/webhooks",
        keywords: "webhooks dlq signature hmac replay",
        icon: "wh",
        onSelect: closeAnd(() => router.push("/studio/webhooks")),
      },
      {
        id: "nav-api",
        section: "nav",
        label: t("navApi"),
        subtitle: "/studio/api",
        keywords: "api playground curl rest endpoints",
        icon: "api",
        onSelect: closeAnd(() => router.push("/studio/api")),
      },
      {
        id: "nav-home",
        section: "nav",
        label: t("navHome"),
        subtitle: "/",
        keywords: "home overview landing",
        icon: "home",
        onSelect: closeAnd(() => router.push("/")),
      },
    ];

    const actionItems: PaletteItem[] = [
      {
        id: "act-run-5x",
        section: "actions",
        label: t("cmdRun5x"),
        subtitle: "/studio?run=duplicate_5x",
        keywords: "run 5x duplicate race idempotency",
        icon: "action",
        onSelect: closeAnd(() => router.push("/studio?run=duplicate_5x")),
      },
      {
        id: "act-run-dlq",
        section: "actions",
        label: t("cmdRunDlq"),
        subtitle: "/studio?run=webhook_fail",
        keywords: "run webhook fail dlq 500",
        icon: "action",
        onSelect: closeAnd(() => router.push("/studio?run=webhook_fail")),
      },
      {
        id: "act-activity",
        section: "actions",
        label: t("activityTitle"),
        keywords: "activity history log riwayat",
        icon: "action",
        onSelect: closeAnd(() => setActivityOpen(true)),
      },
      {
        id: "act-sample",
        section: "actions",
        label: t("cmdLoadSample"),
        keywords: "load sample data muat contoh",
        icon: "action",
        onSelect: closeAnd(() => {
          void resetSandbox("sample");
        }),
      },
      {
        id: "act-reset",
        section: "actions",
        label: t("sandboxResetBtn"),
        keywords: "reset sandbox clear empty",
        icon: "action",
        onSelect: closeAnd(() => setResetDialogOpen(true)),
      },
      {
        id: "act-export-json",
        section: "actions",
        label: t("cmdExportJson"),
        keywords: "export download audit log json",
        icon: "download",
        onSelect: closeAnd(() => {
          const anchor = document.createElement("a");
          anchor.href = "/api/v1/sandbox/export?format=json";
          anchor.download = "ledgerguard-audit-log.json";
          anchor.click();
        }),
      },
      {
        id: "act-export-csv",
        section: "actions",
        label: t("cmdExportCsv"),
        keywords: "export download audit log csv",
        icon: "download",
        onSelect: closeAnd(() => {
          const anchor = document.createElement("a");
          anchor.href = "/api/v1/sandbox/export?format=csv";
          anchor.download = "ledgerguard-audit-log.csv";
          anchor.click();
        }),
      },
      {
        id: "act-lang",
        section: "actions",
        label: t("cmdSwitchLang"),
        keywords: "language bahasa indonesia english id en",
        icon: "lang",
        onSelect: closeAnd(() => setLang(lang === "id" ? "en" : "id")),
      },
    ];

    const txItems: PaletteItem[] = (snapshot?.transactions ?? []).map((tx) => ({
      id: `tx-${tx.id}`,
      section: "tx",
      label: `${tx.referenceCode} · ${tx.description}`,
      subtitle: `${formatMoneyMinor(tx.amountMinor, lang)} · ${tx.idempotencyKey}`,
      keywords: `${tx.id} ${tx.referenceCode} ${tx.idempotencyKey} ${tx.description}`,
      icon: "tx",
      onSelect: closeAnd(() => router.push(`/studio/transactions/${tx.id}`)),
    }));

    return [...navItems, ...actionItems, ...txItems];
  }, [
    lang,
    resetSandbox,
    router,
    setActivityOpen,
    setCommandPaletteOpen,
    setLang,
    setResetDialogOpen,
    snapshot?.transactions,
    t,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          (item.subtitle?.toLowerCase().includes(q) ?? false) ||
          item.keywords.toLowerCase().includes(q)
      )
      .slice(0, 16);
  }, [items, query]);

  const clampedIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1));

  if (!commandPaletteOpen) return null;

  function renderIcon(kind: PaletteItem["icon"]) {
    const cls = "h-4 w-4 shrink-0 text-muted";
    switch (kind) {
      case "lab":
        return <FlaskConical className={cls} aria-hidden="true" />;
      case "tx":
        return <ListChecks className={cls} aria-hidden="true" />;
      case "wh":
        return <Webhook className={cls} aria-hidden="true" />;
      case "api":
        return <Code2 className={cls} aria-hidden="true" />;
      case "home":
        return <Home className={cls} aria-hidden="true" />;
      case "download":
        return <Download className={cls} aria-hidden="true" />;
      case "lang":
        return <Globe className={cls} aria-hidden="true" />;
      default:
        return <History className={cls} aria-hidden="true" />;
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink/40 px-4 pt-16 sm:pt-24"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setCommandPaletteOpen(false);
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("cmdTriggerLabel")}
        className="w-full max-w-xl overflow-hidden rounded-lg border lg-border bg-surface shadow-xl"
      >
        <div className="flex items-center gap-2 border-b lg-border px-3 py-2">
          <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((prev) =>
                  filtered.length === 0 ? 0 : (prev + 1) % filtered.length
                );
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((prev) =>
                  filtered.length === 0
                    ? 0
                    : (prev - 1 + filtered.length) % filtered.length
                );
              } else if (e.key === "Enter" && filtered[clampedIndex]) {
                e.preventDefault();
                filtered[clampedIndex]!.onSelect();
              }
            }}
            placeholder={t("cmdPlaceholder")}
            aria-label={t("cmdPlaceholder")}
            className="min-h-[40px] flex-1 bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              setCommandPaletteOpen(false);
            }}
            aria-label={t("close")}
            className="touch-target inline-flex items-center justify-center rounded text-muted hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          role="listbox"
          aria-label={t("cmdTriggerLabel")}
          className="max-h-80 overflow-y-auto p-2"
        >
          {filtered.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted">
              {t("cmdEmpty")}
            </p>
          ) : (
            <ul className="space-y-1">
              {filtered.map((item, idx) => {
                const isActive = idx === clampedIndex;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={item.onSelect}
                      className={cn(
                        "lg-transition flex min-h-[44px] w-full items-center justify-between gap-3 rounded px-3 py-2 text-left",
                        isActive
                          ? "bg-primary-soft text-ink"
                          : "text-ink hover:bg-surface-subtle"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {item.id === "act-sample" ? (
                          <Database
                            className="h-4 w-4 shrink-0 text-muted"
                            aria-hidden="true"
                          />
                        ) : item.id === "act-reset" ? (
                          <RotateCcw
                            className="h-4 w-4 shrink-0 text-muted"
                            aria-hidden="true"
                          />
                        ) : (
                          renderIcon(item.icon)
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">
                            {item.label}
                          </p>
                          {item.subtitle ? (
                            <p className="truncate font-mono text-xs text-muted">
                              {item.subtitle}
                            </p>
                          ) : null}
                        </div>
                      </div>
                      <ArrowRight
                        className={cn(
                          "h-3.5 w-3.5 shrink-0",
                          isActive ? "text-primary" : "text-muted/50"
                        )}
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t lg-border bg-ground px-3 py-2 text-xs text-muted">
          <span>{t("cmdShortcutHint")}</span>
          <span className="font-mono">Ctrl / ⌘K</span>
        </div>
      </div>
    </div>
  );
}
