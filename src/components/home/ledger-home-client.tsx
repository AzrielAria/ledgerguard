"use client";

import { ArrowRight, ArrowUpRight, CheckCircle2, ChevronDown } from "lucide-react";
import Link from "next/link";
import { LanguageToggle } from "@/components/common/language-toggle";
import { useT } from "@/lib/copy";

export function LedgerHomeClient() {
  const t = useT();

  const trustItems = [
    { title: t("trust1T"), body: t("trust1B") },
    { title: t("trust2T"), body: t("trust2B") },
    { title: t("trust3T"), body: t("trust3B") },
  ];

  const steps = [
    { num: "01", title: t("step1T"), body: t("step1B") },
    { num: "02", title: t("step2T"), body: t("step2B") },
    { num: "03", title: t("step3T"), body: t("step3B") },
    { num: "04", title: t("step4T"), body: t("step4B") },
  ];

  const notes = [
    { title: t("tech1T"), body: t("tech1B") },
    { title: t("tech2T"), body: t("tech2B") },
    { title: t("tech3T"), body: t("tech3B") },
    { title: t("tech4T"), body: t("tech4B") },
    { title: t("tech5T"), body: t("tech5B") },
  ];

  return (
    <div className="min-h-screen bg-vault text-ink">
      {/* Simple, calm header */}
      <header className="sticky top-0 z-30 border-b fintech-border bg-panel/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-8">
          <Link
            href="/"
            className="touch-target inline-flex items-center gap-2 text-base font-semibold tracking-tight text-ink"
          >
            <span
              className="h-2.5 w-2.5 rounded-full bg-signal"
              aria-hidden="true"
            />
            <span>{t("brand")}</span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-2 sm:gap-4"
          >
            <a
              href="#overview"
              className="touch-target hidden items-center px-2 text-sm text-ink-muted hover:text-ink md:inline-flex"
            >
              {t("navOverview")}
            </a>
            <a
              href="#reliability"
              className="touch-target hidden items-center px-2 text-sm text-ink-muted hover:text-ink md:inline-flex"
            >
              {t("navReliability")}
            </a>
            <a
              href="/api/v1/ledger"
              className="touch-target hidden items-center px-2 text-sm text-ink-muted hover:text-ink sm:inline-flex"
            >
              {t("navApi")}
            </a>
            <LanguageToggle />
            <Link
              href="/studio"
              className="fintech-cta touch-target inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-signal px-3 text-xs font-medium text-white hover:bg-signal-hover sm:px-4 sm:text-sm"
            >
              <span>{t("openSandbox")}</span>
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Two-column Hero: plain value proposition + real product receipt preview */}
        <section
          id="overview"
          className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-8 sm:pb-24 sm:pt-20"
        >
          <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              <p className="fintech-kicker mb-3">{t("heroKicker")}</p>
              <h1 className="text-3xl font-semibold leading-[1.12] tracking-[-0.025em] text-ink sm:text-5xl">
                {t("heroTitle")}
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-muted">
                {t("heroBody")}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/studio"
                  className="fintech-cta touch-target inline-flex items-center gap-2 rounded-md bg-signal px-5 py-3 text-sm font-medium text-white hover:bg-signal-hover"
                >
                  <span>{t("ctaPrimary")}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/api/v1/ledger"
                  className="fintech-cta touch-target inline-flex items-center gap-1.5 rounded-md border fintech-border bg-panel px-5 py-3 text-sm font-medium text-ink hover:border-signal hover:text-signal"
                >
                  <span>{t("ctaSecondary")}</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* Real Product UI Preview (Journal Receipt + Webhook Status) */}
            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-xl border fintech-border bg-panel">
                <div className="flex items-center justify-between border-b fintech-border bg-elevated/60 px-5 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-ink">
                      {t("previewTitle")}
                    </span>
                    <span className="font-mono text-xs text-ink-muted">
                      TX-8F4A2C
                    </span>
                  </div>
                  <span className="text-xs text-ink-muted">
                    {t("sampleData")}
                  </span>
                </div>

                <div className="p-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4">
                    <div>
                      <p className="text-sm font-medium text-ink">
                        Merchant Batch Settlement #INV-2026-084
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-ink-muted">
                        Idempotency-Key: idem_seed_settlement_084
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t("statusDelivered")}</span>
                    </span>
                  </div>

                  {/* Double-entry table using actual UI table structure */}
                  <div className="overflow-x-auto rounded-lg border fintech-border">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b fintech-border bg-elevated/60 text-ink-muted">
                        <tr>
                          <th className="px-3.5 py-2.5 font-medium">
                            {t("acctName")}
                          </th>
                          <th className="px-3.5 py-2.5 font-medium">
                            {t("acctType")}
                          </th>
                          <th className="px-3.5 py-2.5 text-right font-medium">
                            {t("acctBalance")}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="tabular-money divide-y divide-line font-mono">
                        <tr>
                          <td className="px-3.5 py-2.5 font-sans text-ink">
                            Treasury Operating Cash
                          </td>
                          <td className="px-3.5 py-2.5 text-danger">
                            {t("debit")}
                          </td>
                          <td className="px-3.5 py-2.5 text-right text-danger">
                            -$2,500.00
                          </td>
                        </tr>
                        <tr>
                          <td className="px-3.5 py-2.5 font-sans text-ink">
                            Merchant Escrow Pool
                          </td>
                          <td className="px-3.5 py-2.5 text-emerald">
                            {t("credit")}
                          </td>
                          <td className="px-3.5 py-2.5 text-right text-emerald">
                            +$2,500.00
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t fintech-border pt-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-emerald">
                      <span className="h-2 w-2 rounded-full bg-emerald" />
                      <span>{t("previewBalanced")}</span>
                    </span>
                    <span className="font-mono text-[11px] text-ink-muted">
                      HMAC-SHA256 · HTTP 200
                    </span>
                  </div>
                </div>
              </div>
              <p className="mt-2.5 text-xs text-ink-muted">{t("previewNote")}</p>
            </div>
          </div>

          {/* Verifiable Trust Strip (no invented uptime/volume numbers) */}
          <div className="mt-16 grid gap-6 border-t fintech-border pt-10 md:grid-cols-3">
            {trustItems.map((item) => (
              <div key={item.title} className="space-y-1.5">
                <h2 className="text-sm font-semibold text-ink">{item.title}</h2>
                <p className="text-sm leading-relaxed text-ink-muted">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* How a transfer holds up: 4-step horizontal timeline (not 4 equal cards) */}
        <section
          id="reliability"
          className="border-t fintech-border bg-panel py-16 sm:py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
                {t("flowTitle")}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted sm:text-base">
                {t("flowIntro")}
              </p>
            </div>

            <ol className="mt-10 grid gap-8 md:grid-cols-4">
              {steps.map((step) => (
                <li
                  key={step.num}
                  className="border-t-2 border-signal/35 pt-4"
                >
                  <span className="font-mono text-xs font-medium text-signal">
                    {step.num}
                  </span>
                  <h3 className="mt-2 text-base font-semibold text-ink">
                    {step.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                    {step.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Failure scenarios: 1 featured focus + 2 alternatives (asymmetric hierarchy) */}
        <section className="border-t fintech-border bg-vault py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-8">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-xl">
                <h2 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
                  {t("scenTitle")}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted sm:text-base">
                  {t("scenIntro")}
                </p>
              </div>
              <Link
                href="/studio"
                className="fintech-cta touch-target inline-flex items-center gap-1.5 text-sm font-medium text-signal hover:underline"
              >
                <span>{t("scenCta")}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-8 grid gap-6 lg:grid-cols-12">
              {/* Primary focus scenario */}
              <article className="flex flex-col justify-between rounded-xl border border-signal/30 bg-panel p-6 sm:p-8 lg:col-span-7">
                <div>
                  <span className="text-xs font-semibold text-signal">
                    {t("sc1Tag")}
                  </span>
                  <h3 className="mt-2 text-xl font-semibold text-ink sm:text-2xl">
                    {t("sc1T")}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">
                    {t("sc1B")}
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t fintech-border">
                  <Link
                    href="/studio"
                    className="fintech-cta touch-target inline-flex items-center gap-2 rounded-md bg-signal px-4 py-2.5 text-sm font-medium text-white hover:bg-signal-hover"
                  >
                    <span>{t("ctaPrimary")}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </article>

              {/* Two secondary scenarios */}
              <div className="flex flex-col gap-6 lg:col-span-5">
                <article className="flex-1 rounded-xl border fintech-border bg-panel p-6">
                  <h3 className="text-base font-semibold text-ink">
                    {t("sc2T")}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                    {t("sc2B")}
                  </p>
                </article>
                <article className="flex-1 rounded-xl border fintech-border bg-panel p-6">
                  <h3 className="text-base font-semibold text-ink">
                    {t("sc3T")}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                    {t("sc3B")}
                  </p>
                </article>
              </div>
            </div>
          </div>
        </section>

        {/* Expandable Engineering Notes (keeps deep jargon out of the hero) */}
        <section className="border-t fintech-border bg-panel py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-8">
            <details className="group rounded-xl border fintech-border bg-vault/60 p-6">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-ink">
                    {t("techTitle")}
                  </h2>
                  <p className="mt-1 text-sm text-ink-muted">
                    {t("techIntro")}
                  </p>
                </div>
                <ChevronDown
                  className="h-5 w-5 shrink-0 text-ink-muted transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>

              <dl className="mt-6 grid gap-5 border-t fintech-border pt-6 md:grid-cols-2">
                {notes.map((note) => (
                  <div key={note.title}>
                    <dt className="font-mono text-xs font-semibold text-ink">
                      {note.title}
                    </dt>
                    <dd className="mt-1 text-sm leading-relaxed text-ink-muted">
                      {note.body}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          </div>
        </section>
      </main>

      <footer className="border-t fintech-border bg-vault py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 text-xs text-ink-muted sm:flex-row sm:items-center sm:px-8">
          <p>
            <strong className="font-medium text-ink">{t("brand")}</strong> ·{" "}
            {t("footerNote")}
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/studio" className="hover:text-signal">
              {t("footerStudio")}
            </Link>
            <Link href="/api/v1/ledger" className="hover:text-signal">
              {t("footerApi")}
            </Link>
            <a
              href="https://github.com/AzrielAria/ledgerguard"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-signal"
            >
              {t("footerRepo")}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
