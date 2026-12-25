"use client";

import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  GitBranch,
  Loader2,
  Play,
  ShieldCheck,
  Terminal,
  Webhook,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LanguageToggle } from "@/components/common/language-toggle";
import type { RailVisualState } from "@/components/studio/hooks/useScenario";
import { TraceRail } from "@/components/studio/lab/TraceRail";
import { useT } from "@/lib/copy";
import {
  formatLatencyMs,
  formatMoneyMinor,
  formatSignedMoneyMinor,
  useLang,
  usePrefersReducedMotion,
} from "@/lib/i18n";
import type { TransferResult } from "@/server/domain/ledger.types";
import type { LedgerSnapshot } from "@/server/ledger/engine";

const GITHUB_BASE = "https://github.com/AzrielAria/ledgerguard/blob/main";

const INITIAL_HERO_RAIL: RailVisualState = {
  requestCount: 5,
  requestStatus: "waiting",
  lockStatus: "waiting",
  lockNote: "",
  replayedCount: 0,
  ledgerStatus: "waiting",
  ledgerNote: "",
  webhookStatus: "waiting",
  webhookNote: "",
};

export function LedgerHomeClient() {
  const t = useT();
  const [lang] = useLang();
  const reducedMotion = usePrefersReducedMotion();

  const [treasuryMinor, setTreasuryMinor] = useState(12_250_000);
  const [payoutMinor, setPayoutMinor] = useState(1_945_000);
  const [deltaApplied, setDeltaApplied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rail, setRail] = useState<RailVisualState>(INITIAL_HERO_RAIL);
  const [lastTxId, setLastTxId] = useState<string | null>(null);
  const [replayedCount, setReplayedCount] = useState<number | null>(null);

  // Sync live session balances gently after mount
  useEffect(() => {
    let active = true;
    async function syncBalances() {
      try {
        const res = await fetch("/api/v1/ledger", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as { data?: LedgerSnapshot };
        if (!active || !json.data) return;
        const treasury = json.data.accounts.find(
          (a) => a.id === "acct-treasury-1000"
        );
        const payout = json.data.accounts.find(
          (a) => a.id === "acct-payout-3000"
        );
        if (treasury) setTreasuryMinor(treasury.balanceMinor);
        if (payout) setPayoutMinor(payout.balanceMinor);
      } catch {
        // fallback defaults remain displayed
      }
    }
    void syncBalances();
    return () => {
      active = false;
    };
  }, []);

  const handleHeroBurst = useCallback(async () => {
    setBusy(true);
    setDeltaApplied(false);
    setReplayedCount(null);
    setLastTxId(null);

    const sharedKey = `idem_hero5x_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;

    setRail({
      requestCount: 5,
      requestStatus: "running",
      lockStatus: "waiting",
      lockNote: "",
      replayedCount: 0,
      ledgerStatus: "waiting",
      ledgerNote: "",
      webhookStatus: "waiting",
      webhookNote: "",
    });

    try {
      const payload = {
        sourceAccountId: "acct-treasury-1000",
        destinationAccountId: "acct-payout-3000",
        amountMinor: 15_000,
        description: "Landing Hero 5x Duplicate Test",
        webhookMode: "healthy" as const,
      };

      const responses = await Promise.all(
        Array.from({ length: 5 }).map(() =>
          fetch("/api/v1/transfers", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": sharedKey,
            },
            body: JSON.stringify(payload),
          }).then(async (res) => ({
            status: res.status,
            idemStatus: res.headers.get("Idempotency-Status") ?? "unknown",
            body: (await res.json()) as { data?: TransferResult },
          }))
        )
      );

      const primary = responses.find((r) => r.body.data)?.body.data;
      if (!primary) return;

      const created = responses.filter(
        (r) => r.idemStatus === "created"
      ).length;
      const replayed = Math.max(0, responses.length - created);
      const lastAttempt =
        primary.webhookEvent.attempts[primary.webhookEvent.attempts.length - 1];

      if (!reducedMotion) {
        setRail((prev) => ({
          ...prev,
          requestStatus: "success",
          lockStatus: "running",
        }));
        await new Promise((resolve) => setTimeout(resolve, 220));
        setRail((prev) => ({
          ...prev,
          lockStatus: "success",
          lockNote: t("railLockReplayed", { n: replayed }),
          replayedCount: replayed,
          ledgerStatus: "running",
        }));
        await new Promise((resolve) => setTimeout(resolve, 220));
      }

      setRail({
        requestCount: 5,
        requestStatus: "success",
        lockStatus: "success",
        lockNote: t("railLockReplayed", { n: replayed }),
        lockNoteSpec: { key: "railLockReplayed", vars: { n: replayed } },
        replayedCount: replayed,
        ledgerStatus: "success",
        ledgerNote: t("railLedgerDelta", {
          debit: formatMoneyMinor(-15_000, lang),
          credit: `+${formatMoneyMinor(15_000, lang)}`,
        }),
        ledgerNoteSpec: { key: "railLedgerDelta", amountMinor: 15_000 },
        webhookStatus: "success",
        webhookNote: t("railWebhookDelivered", {
          ms: formatLatencyMs(lastAttempt?.latencyMs ?? 0, lang),
        }),
        webhookNoteSpec: {
          key: "railWebhookDelivered",
          latencyMs: lastAttempt?.latencyMs ?? 0,
        },
      });

      // Refresh exact live balances from session ledger
      const snapRes = await fetch("/api/v1/ledger", { cache: "no-store" });
      if (snapRes.ok) {
        const snapJson = (await snapRes.json()) as { data?: LedgerSnapshot };
        const treasury = snapJson.data?.accounts.find(
          (a) => a.id === "acct-treasury-1000"
        );
        const payout = snapJson.data?.accounts.find(
          (a) => a.id === "acct-payout-3000"
        );
        if (treasury) setTreasuryMinor(treasury.balanceMinor);
        if (payout) setPayoutMinor(payout.balanceMinor);
      }

      setDeltaApplied(true);
      setReplayedCount(replayed);
      setLastTxId(primary.transaction.id);
    } finally {
      setBusy(false);
    }
  }, [lang, reducedMotion, t]);

  const guarantees = [
    {
      num: "01",
      title: t("g1Title"),
      body: t("g1Body"),
      href: `${GITHUB_BASE}/supabase/migrations/20261222000001_ledgerguard_schema.sql`,
      linkLabel: t("g1LinkLabel"),
      fileTag: "supabase/migrations/20261222000001_ledgerguard_schema.sql",
    },
    {
      num: "02",
      title: t("g2Title"),
      body: t("g2Body"),
      href: `${GITHUB_BASE}/src/server/__tests__/ledger.service.test.ts`,
      linkLabel: t("g2LinkLabel"),
      fileTag: "src/server/__tests__/ledger.service.test.ts",
    },
    {
      num: "03",
      title: t("g3Title"),
      body: t("g3Body"),
      href: `${GITHUB_BASE}/src/server/webhooks/hmac.ts`,
      linkLabel: t("g3LinkLabel"),
      fileTag: "src/server/webhooks/hmac.ts",
    },
  ];

  return (
    <div className="min-h-screen bg-ground text-ink">
      {/* Calm Light-First Header */}
      <header className="sticky top-0 z-30 border-b lg-border bg-surface/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href="/"
            className="touch-target inline-flex items-center gap-2 text-base font-semibold tracking-tight text-ink"
          >
            <span
              className="h-2.5 w-2.5 rounded-full bg-primary"
              aria-hidden="true"
            />
            <span>{t("brand")}</span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-2 sm:gap-3"
          >
            <a
              href="#guarantees"
              className="touch-target hidden items-center px-2 text-sm text-muted hover:text-ink md:inline-flex"
            >
              {t("navGuarantees")}
            </a>
            <Link
              href="/studio/api"
              className="touch-target hidden items-center px-2 text-sm text-muted hover:text-ink sm:inline-flex"
            >
              {t("navApi")}
            </Link>
            <LanguageToggle />
            <Link
              href="/studio"
              className="lg-transition touch-target inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded bg-primary px-3.5 text-xs font-medium text-on-primary hover:bg-primary-hover sm:text-sm"
            >
              <span>{t("openSandbox")}</span>
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero with Live Interactive 5x Converging Mini-Demo (plan §5.9) */}
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pb-20 sm:pt-14">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
            {/* Left: Direct copy + primary navigation */}
            <div className="min-w-0 lg:col-span-5">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>{t("heroKicker")}</span>
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.16] tracking-[-0.02em] text-ink sm:text-4xl">
                {t("heroTitle")}
              </h1>
              <p className="mt-4 text-base leading-relaxed text-muted">
                {t("heroBody")}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/studio"
                  className="lg-transition touch-target inline-flex items-center gap-2 rounded bg-primary px-5 text-sm font-medium text-on-primary hover:bg-primary-hover"
                >
                  <span>{t("ctaOpenLab")}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/studio/api"
                  className="lg-transition touch-target inline-flex items-center gap-1.5 rounded border lg-border bg-surface px-4 text-sm font-medium text-ink hover:border-primary hover:text-primary"
                >
                  <span>{t("ctaOpenApi")}</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>

              {/* Above-the-fold Bespoke Architectural Visual */}
              <figure className="mt-7 overflow-hidden rounded-lg border lg-border bg-surface">
                <div className="relative aspect-[16/9] w-full overflow-hidden">
                  <Image
                    src="/images/ledger-editorial-art.jpg"
                    alt="Architectural balanced ceramic and forest-green blocks symbolizing zero-sum double-entry accounting"
                    width={1408}
                    height={792}
                    priority
                    sizes="(max-width: 1024px) 100vw, 40vw"
                    className="h-full w-full object-cover object-center"
                  />
                </div>
                <figcaption className="flex items-center justify-between gap-2 border-t lg-border bg-surface px-3.5 py-2 text-xs text-muted">
                  <span className="font-medium text-ink">
                    {t("showcaseArtTitle")}
                  </span>
                  <span className="font-mono text-[11px] text-primary">
                    BIGINT · Δ0
                  </span>
                </figcaption>
              </figure>
            </div>

            {/* Right: Live Interactive 5x Mini-Demo */}
            <div className="min-w-0 space-y-3 lg:col-span-7">
              <div className="rounded-lg border lg-border bg-surface p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b lg-border pb-3.5">
                  <div>
                    <p className="text-xs font-semibold text-ink">
                      {t("sandboxBarSession")}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {t("heroDemoCaption")}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleHeroBurst()}
                    className="lg-transition touch-target inline-flex items-center gap-2 rounded bg-primary px-4 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Play className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>
                      {busy
                        ? t("heroDemoRunning")
                        : deltaApplied
                          ? t("heroDemoReset")
                          : t("heroDemoCta")}
                    </span>
                  </button>
                </div>

                {/* Live Converging TraceRail */}
                <div className="mt-4">
                  <TraceRail
                    rail={rail}
                    compact
                    className="border-0 bg-ground p-3.5"
                  />
                </div>

                {/* Live Treasury / Payout Balances (proves 1x charge, never 5x!) */}
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded border lg-border bg-ground px-3.5 py-2.5">
                    <p className="text-xs text-muted">
                      Treasury Operating Cash
                    </p>
                    <div className="mt-1 flex items-baseline justify-between gap-2">
                      <span className="tabular-money text-base font-semibold text-ink">
                        {formatMoneyMinor(treasuryMinor, lang)}
                      </span>
                      {deltaApplied ? (
                        <span className="tabular-money text-xs font-semibold text-debit">
                          {formatSignedMoneyMinor(-15_000, lang)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="rounded border lg-border bg-ground px-3.5 py-2.5">
                    <p className="text-xs text-muted">Vendor Payout Vault</p>
                    <div className="mt-1 flex items-baseline justify-between gap-2">
                      <span className="tabular-money text-base font-semibold text-ink">
                        {formatMoneyMinor(payoutMinor, lang)}
                      </span>
                      {deltaApplied ? (
                        <span className="tabular-money text-xs font-semibold text-credit">
                          {formatSignedMoneyMinor(15_000, lang)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* Outcome & direct link to Transaction Trace */}
                <div
                  aria-live="polite"
                  className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t lg-border pt-3 text-xs"
                >
                  {replayedCount !== null ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-credit">
                      <CheckCircle2
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {t("heroDemoResult", { replayed: replayedCount })}
                      </span>
                    </span>
                  ) : (
                    <span className="text-muted">
                      {t("heroDemoBeforeClick")}
                    </span>
                  )}

                  {lastTxId ? (
                    <Link
                      href={`/studio/transactions/${lastTxId}`}
                      className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                    >
                      <span>{t("heroDemoInspect")}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Mobbin Bento Product Showcase: Real Console Screenshot + Architectural Artwork + 3 Workspace Cards */}
        <section
          aria-labelledby="showcase-heading"
          className="border-t lg-border bg-surface py-14 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                {t("showcaseKicker")}
              </p>
              <h2
                id="showcase-heading"
                className="mt-2 text-xl font-semibold text-ink sm:text-[28px]"
              >
                {t("showcaseTitle")}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">
                {t("showcaseSub")}
              </p>
            </div>

            {/* Asymmetric Bento Row 1: Framed Studio Preview (7) + Bespoke Artwork (5) */}
            <div className="mt-8 grid gap-6 lg:grid-cols-12">
              <article className="flex min-w-0 flex-col overflow-hidden rounded-lg border lg-border bg-ground lg:col-span-7">
                <div className="flex items-center gap-1.5 border-b lg-border bg-surface px-4 py-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-debit/50" aria-hidden="true" />
                  <span className="h-2.5 w-2.5 rounded-full bg-warn/50" aria-hidden="true" />
                  <span className="h-2.5 w-2.5 rounded-full bg-credit/50" aria-hidden="true" />
                  <span className="ml-2 font-mono text-[11px] text-muted">
                    ledgerguard / studio
                  </span>
                </div>
                <div className="relative aspect-[16/10] w-full overflow-hidden border-b lg-border bg-surface">
                  <Image
                    src="/images/preview-home.png"
                    alt="LedgerGuard interactive reliability lab with converging transaction rail"
                    width={1366}
                    height={800}
                    sizes="(max-width: 1024px) 100vw, 58vw"
                    className="h-full w-full object-cover object-top"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between gap-4 p-6">
                  <div>
                    <h3 className="text-base font-semibold text-ink">
                      {t("showcaseStudioTitle")}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">
                      {t("showcaseStudioBody")}
                    </p>
                  </div>
                  <div>
                    <Link
                      href="/studio"
                      className="lg-transition touch-target inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
                    >
                      <span>{t("showcaseStudioCta")}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>

              <article className="flex min-w-0 flex-col overflow-hidden rounded-lg border lg-border bg-ground lg:col-span-5">
                <div className="relative aspect-[16/10] w-full overflow-hidden border-b lg-border bg-surface">
                  <Image
                    src="/images/ledger-webhook-art.jpg"
                    alt="Brushed brass cryptographic seal, forest-green relay modules, and ordered ceramic envelope tiles symbolizing HMAC-SHA256 webhooks and DLQ recovery"
                    width={1408}
                    height={792}
                    sizes="(max-width: 1024px) 100vw, 40vw"
                    className="h-full w-full object-cover object-center"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between gap-4 p-6">
                  <div>
                    <h3 className="text-base font-semibold text-ink">
                      {t("bentoHookTitle")}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">
                      {t("bentoHookBody")}
                    </p>
                  </div>
                  <div>
                    <Link
                      href="/studio/webhooks"
                      className="lg-transition touch-target inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
                    >
                      <span>{t("bentoHookCta")}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            </div>

            {/* Bento Row 2: 3 Scannable Workspace Cards (Mobbin max 3-4 data points per card) */}
            <div className="mt-6 grid gap-6 md:grid-cols-3">
              {[
                {
                  icon: GitBranch,
                  title: t("bentoTraceTitle"),
                  body: t("bentoTraceBody"),
                  cta: t("bentoTraceCta"),
                  href: "/studio/transactions",
                },
                {
                  icon: Webhook,
                  title: t("bentoHookTitle"),
                  body: t("bentoHookBody"),
                  cta: t("bentoHookCta"),
                  href: "/studio/webhooks",
                },
                {
                  icon: Terminal,
                  title: t("bentoApiTitle"),
                  body: t("bentoApiBody"),
                  cta: t("bentoApiCta"),
                  href: "/studio/api",
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <article
                    key={card.href}
                    className="flex min-w-0 flex-col justify-between rounded-lg border lg-border bg-ground p-6"
                  >
                    <div>
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-md border lg-border bg-surface text-primary">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <h3 className="mt-4 text-base font-semibold text-ink">
                        {card.title}
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted">
                        {card.body}
                      </p>
                    </div>
                    <div className="mt-4 pt-2">
                      <Link
                        href={card.href}
                        className="lg-transition touch-target inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                      >
                        <span>{card.cta}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Three Verifiable Guarantees linked directly to source/tests on GitHub */}
        <section
          id="guarantees"
          className="border-t lg-border bg-ground py-14 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-xl font-semibold text-ink sm:text-[28px]">
                {t("guaranteesHeading")}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted sm:text-base">
                {t("guaranteesSub")}
              </p>
            </div>

            <div className="mt-8 grid gap-6 md:grid-cols-3">
              {guarantees.map((item) => (
                <article
                  key={item.num}
                  className="flex min-w-0 flex-col justify-between border-t-2 border-primary pt-4"
                >
                  <div>
                    <span className="font-mono text-xs font-semibold text-primary">
                      {item.num}
                    </span>
                    <h3 className="mt-2 text-base font-semibold text-ink">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">
                      {item.body}
                    </p>
                  </div>
                  <div className="mt-4 pt-3">
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="lg-transition inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      <span>{item.linkLabel}</span>
                      <ArrowUpRight
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    </a>
                    <p className="mt-0.5 truncate font-mono text-xs text-muted">
                      {item.fileTag}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t lg-border bg-ground py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 text-xs text-muted sm:flex-row sm:items-center sm:px-6">
          <p>
            <strong className="font-semibold text-ink">{t("brand")}</strong> ·{" "}
            {t("footerNote")}
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/studio" className="hover:text-primary">
              {t("navLab")}
            </Link>
            <Link href="/studio/transactions" className="hover:text-primary">
              {t("navTransactions")}
            </Link>
            <Link href="/studio/api" className="hover:text-primary">
              {t("navApi")}
            </Link>
            <a href="/api/v1/health" className="hover:text-primary">
              {t("footerApiHealth")}
            </a>
            <a
              href="https://github.com/AzrielAria/ledgerguard"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-primary"
            >
              {t("footerRepo")}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
