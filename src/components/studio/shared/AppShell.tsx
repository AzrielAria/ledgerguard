"use client";

import {
  Code2,
  Database,
  FlaskConical,
  History,
  ListChecks,
  MoreHorizontal,
  RotateCcw,
  Search,
  ShieldCheck,
  Webhook,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { LanguageToggle } from "@/components/common/language-toggle";
import { useLedger } from "@/components/studio/hooks/useLedger";
import { ActivityHistoryDrawer } from "@/components/studio/shared/ActivityHistoryDrawer";
import { CommandPalette } from "@/components/studio/shared/CommandPalette";
import { OnboardingBanner } from "@/components/studio/shared/OnboardingBanner";
import {
  SandboxExportLinks,
  SandboxResetDialog,
} from "@/components/studio/shared/SandboxControls";
import { StatusBadge } from "@/components/studio/shared/StatusBadge";
import { useT } from "@/lib/copy";
import { cn } from "@/lib/utils";

export function AppShell({ children }: { children: ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const {
    snapshot,
    setCommandPaletteOpen,
    setActivityOpen,
    setResetDialogOpen,
    resetSandbox,
  } = useLedger();

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const navItems = [
    {
      href: "/studio",
      label: t("navLab"),
      Icon: FlaskConical,
      active: pathname === "/studio",
    },
    {
      href: "/studio/transactions",
      label: t("navTransactions"),
      Icon: ListChecks,
      active: pathname.startsWith("/studio/transactions"),
    },
    {
      href: "/studio/webhooks",
      label: t("navWebhooks"),
      Icon: Webhook,
      active: pathname.startsWith("/studio/webhooks"),
    },
    {
      href: "/studio/api",
      label: t("navApi"),
      Icon: Code2,
      active: pathname.startsWith("/studio/api"),
    },
  ];

  const isBalanced = snapshot?.invariants.isBalanced ?? true;
  const delta = snapshot?.invariants.ledgerZeroSumDelta ?? 0;
  const isSandboxSecret = snapshot?.sandbox.isSandboxSecret ?? true;

  return (
    <div className="flex min-h-screen flex-col bg-ground text-ink">
      {/* Top Header — desktop 1-row bar (plan §5.5) & compact 1-row mobile bar (plan §5.6) */}
      <header className="sticky top-0 z-30 border-b lg-border bg-surface">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          {/* Left: Brand + Desktop 4-route Navigation */}
          <div className="flex min-w-0 items-center gap-6">
            <Link
              href="/"
              className="touch-target inline-flex shrink-0 items-center gap-2 text-base font-semibold tracking-tight text-ink"
            >
              <span
                className="h-2.5 w-2.5 rounded-full bg-primary"
                aria-hidden="true"
              />
              <span>{t("brand")}</span>
            </Link>

            <nav
              aria-label="Studio navigation"
              className="hidden items-center gap-1 lg:flex"
            >
              {navItems.map(({ href, label, active }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "lg-transition touch-target inline-flex items-center rounded px-3 text-sm font-medium",
                    active
                      ? "bg-primary-soft text-primary"
                      : "text-muted hover:bg-surface-subtle hover:text-ink"
                  )}
                >
                  {label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Right: Zero-sum balance status, Activity, Command Palette, Language, Overflow menu */}
          <div className="flex items-center gap-2">
            {/* Desktop balanced label */}
            <div className="hidden sm:block">
              <StatusBadge
                kind={isBalanced ? "balanced" : "unbalanced"}
                label={
                  isBalanced
                    ? t("balancedShort")
                    : t("unbalancedShort", { delta })
                }
                compact
              />
            </div>
            {/* Mobile compact Δ0 status */}
            <div className="sm:hidden">
              <StatusBadge
                kind={isBalanced ? "balanced" : "unbalanced"}
                label={
                  isBalanced
                    ? t("balancedCompact")
                    : `Δ${delta}`
                }
                compact
              />
            </div>

            {/* Desktop Activity History trigger */}
            <button
              type="button"
              onClick={() => setActivityOpen(true)}
              aria-label={t("activityTitle")}
              className="lg-transition touch-target hidden items-center gap-1.5 rounded border lg-border bg-surface px-2.5 text-xs font-medium text-muted hover:border-line-strong hover:text-ink lg:inline-flex"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("activityTrigger")}</span>
            </button>

            {/* Desktop Command Palette trigger */}
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label={t("cmdTriggerLabel")}
              className="lg-transition touch-target hidden items-center gap-1.5 rounded border lg-border bg-surface px-2.5 text-xs font-medium text-muted hover:border-line-strong hover:text-ink sm:inline-flex"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-mono">⌘K</span>
            </button>

            {/* Desktop Language Toggle */}
            <div className="hidden lg:block">
              <LanguageToggle />
            </div>

            {/* Overflow Menu (Sandbox Reset, Export JSON/CSV, + mobile controls) */}
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label={t("menuLabel")}
                className="lg-transition touch-target inline-flex items-center justify-center rounded border lg-border bg-surface px-2.5 text-ink hover:border-line-strong"
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </button>

              {menuOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 rounded-lg border lg-border bg-surface p-2 shadow-lg"
                >
                  {/* Mobile-only Language + Command Palette + Activity */}
                  <div className="space-y-1 border-b lg-border pb-2 lg:hidden">
                    <div className="flex items-center justify-between px-3 py-1">
                      <span className="text-xs font-medium text-muted">
                        {t("langLabel")}
                      </span>
                      <LanguageToggle />
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setCommandPaletteOpen(true);
                      }}
                      className="lg-transition touch-target flex w-full items-center gap-2 rounded px-3 text-sm text-ink hover:bg-surface-subtle"
                    >
                      <Search className="h-4 w-4 text-muted" aria-hidden="true" />
                      <span>{t("cmdTriggerLabel")}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setActivityOpen(true);
                      }}
                      className="lg-transition touch-target flex w-full items-center gap-2 rounded px-3 text-sm text-ink hover:bg-surface-subtle"
                    >
                      <History className="h-4 w-4 text-muted" aria-hidden="true" />
                      <span>{t("activityTitle")}</span>
                    </button>
                  </div>

                  {/* Sandbox actions */}
                  <div className="space-y-1 pt-2 lg:pt-0">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        void resetSandbox("sample");
                      }}
                      className="lg-transition touch-target flex w-full items-center gap-2 rounded px-3 text-sm text-ink hover:bg-surface-subtle"
                    >
                      <Database className="h-4 w-4 text-muted" aria-hidden="true" />
                      <span>{t("loadSample")}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setResetDialogOpen(true);
                      }}
                      className="lg-transition touch-target flex w-full items-center gap-2 rounded px-3 text-sm text-ink hover:bg-surface-subtle"
                    >
                      <RotateCcw className="h-4 w-4 text-muted" aria-hidden="true" />
                      <span>{t("sandboxResetBtn")}</span>
                    </button>
                    <div className="my-1 border-t lg-border" />
                    <SandboxExportLinks compact />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Quiet honesty strip (L1/L3/L4): session isolation + simulated receiver + signing key status */}
        <div className="border-t lg-border bg-ground px-4 py-1.5 sm:px-6">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck
                  className="h-3.5 w-3.5 text-primary"
                  aria-hidden="true"
                />
                <span>{t("sandboxBarSession")}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>{t("sandboxBarReceiver")}</span>
              <span aria-hidden="true">·</span>
              <span>
                {isSandboxSecret
                  ? t("sandboxBarSecret")
                  : t("sandboxBarEnvSecret")}
              </span>
            </div>
            {snapshot?.sandbox.sessionId ? (
              <span className="hidden font-mono text-xs text-muted md:inline">
                session:{snapshot.sandbox.sessionId.slice(0, 8)}
              </span>
            ) : null}
          </div>
        </div>
      </header>

      {/* Dismissible 3-step contextual onboarding */}
      <OnboardingBanner />

      {/* Active Studio Page Content */}
      <main
        className={cn(
          "flex-1",
          pathname === "/studio" ? "has-mobile-sticky-cta" : "has-mobile-nav"
        )}
      >
        {children}
      </main>

      {/* Mobile Bottom Navigation (< 1024px) */}
      <nav
        aria-label="Mobile studio navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t lg-border bg-surface lg:hidden"
      >
        <div className="grid grid-cols-4">
          {navItems.map(({ href, label, Icon, active }) => (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "lg-transition flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-2 text-xs font-medium",
                active ? "text-primary" : "text-muted hover:text-ink"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </Link>
          ))}
        </div>
      </nav>

      {/* Global Overlays */}
      <CommandPalette />
      <ActivityHistoryDrawer />
      <SandboxResetDialog />
    </div>
  );
}
