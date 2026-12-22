"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ArrowUpRight,
  Lock,
  Play,
  RefreshCw,
  Scale,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";

gsap.registerPlugin(ScrollTrigger);

const GUARANTEES = [
  {
    index: "01",
    tag: "ACID Double-Entry",
    title: "Integer Minor Units & Zero-Sum Invariant",
    summary:
      "Every movement records paired DEBIT (-n) and CREDIT (+n) entries in integer cents. Global journal delta stays locked at $0.00 with ordered SELECT FOR UPDATE row locks in Postgres.",
  },
  {
    index: "02",
    tag: "Concurrency Guard",
    title: "Promise-Coalesced Idempotency Keys",
    summary:
      "Simultaneous double-clicks or network retries carrying the same Idempotency-Key coalesce onto one atomic commit, while payload tampering under a reused key triggers 422 rejection.",
  },
  {
    index: "03",
    tag: "Cryptographic Integrity",
    title: "HMAC-SHA256 & Constant-Time Verification",
    summary:
      "Outbox webhooks are signed with t=<unix>,v1=<hmac> and verified using crypto.timingSafeEqual with a 300-second replay window to defeat timing and replay attacks.",
  },
  {
    index: "04",
    tag: "Failure Recovery",
    title: "Exponential Backoff & Dead-Letter Queue",
    summary:
      "Transient 500/504 failures follow exponential backoff (1s → 4s → 16s) before promoting to an auditable Dead-Letter Queue with 1-click re-signed replay.",
  },
] as const;

export function LedgerHomeClient() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(".lg-hero-reveal", {
        y: 22,
        opacity: 0,
        duration: 0.7,
        stagger: 0.08,
        ease: "power3.out",
        clearProps: "transform,opacity",
      });

      gsap.from(".lg-card-reveal", {
        y: 24,
        opacity: 0,
        duration: 0.6,
        stagger: 0.09,
        ease: "power2.out",
        clearProps: "transform,opacity",
        scrollTrigger: {
          trigger: ".lg-card-grid",
          start: "top 82%",
          once: true,
        },
      });
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <div ref={containerRef} className="min-h-screen bg-vault text-ink">
      <header className="sticky top-0 z-30 border-b fintech-border bg-vault/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald shadow-[0_0_10px_#10b981]" />
            <span className="font-mono text-lg font-semibold tracking-tight text-ink">
              LEDGERGUARD
            </span>
            <span className="hidden font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted sm:inline">
              Double-Entry &amp; Webhook Reliability
            </span>
          </div>

          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-2 sm:gap-3"
          >
            <a
              href="#guarantees"
              className="touch-target hidden items-center px-3 text-sm font-medium text-ink-muted hover:text-ink md:inline-flex"
            >
              Guarantees
            </a>
            <Link
              href="/studio"
              className="touch-target inline-flex items-center gap-1.5 rounded-md bg-signal px-4 text-sm font-semibold text-vault transition-colors hover:bg-signal-hover"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Launch Chaos Studio</span>
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-8 sm:pb-24 sm:pt-20">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-8">
              <p className="lg-hero-reveal fintech-kicker mb-4">
                Precision Fintech Infrastructure &amp; Chaos Lab
              </p>
              <h1 className="lg-hero-reveal text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-6xl">
                Zero double-charges.{" "}
                <span className="text-emerald">Verifiable</span> double-entry
                money movement.
              </h1>
              <p className="lg-hero-reveal mt-6 max-w-2xl text-base leading-relaxed text-ink-muted sm:text-lg">
                LEDGERGUARD demonstrates production payment-infrastructure
                invariants live in the browser: fire a 5x concurrent
                double-click attack, induce a webhook 500 storm into the
                Dead-Letter Queue, tamper a byte to watch{" "}
                <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-sm text-signal">
                  timingSafeEqual
                </code>{" "}
                reject it, and replay cleanly.
              </p>

              <div className="lg-hero-reveal mt-8 flex flex-wrap items-center gap-4">
                <Link
                  href="/studio"
                  className="touch-target inline-flex items-center gap-2 rounded-md bg-signal px-6 py-3 text-sm font-semibold text-vault transition-colors hover:bg-signal-hover"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>Open Interactive Chaos Studio</span>
                </Link>
                <Link
                  href="/api/v1/ledger"
                  className="touch-target inline-flex items-center gap-2 rounded-md border fintech-border bg-panel px-5 py-3 text-sm font-medium text-ink transition-colors hover:border-signal hover:text-signal"
                >
                  <span>Inspect Live Ledger API</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <aside className="lg-hero-reveal rounded-lg border fintech-border bg-panel p-6 lg:col-span-4">
              <div className="flex items-center justify-between border-b fintech-border pb-3">
                <span className="font-mono text-xs uppercase tracking-[0.12em] text-ink-muted">
                  System Invariants
                </span>
                <span className="tabular-money inline-flex items-center gap-1.5 rounded-full bg-emerald-soft px-2.5 py-1 font-mono text-xs font-medium text-emerald">
                  <span className="h-2 w-2 rounded-full bg-emerald" />
                  Σ Entries = 0
                </span>
              </div>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-ink-muted">Precision</dt>
                  <dd className="font-mono text-xs text-ink">BIGINT Minor Units</dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-ink-muted">Idempotency</dt>
                  <dd className="font-mono text-xs text-signal">SHA-256 + Coalesce</dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-ink-muted">Webhooks</dt>
                  <dd className="font-mono text-xs text-emerald">HMAC-SHA256 + DLQ</dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-ink-muted">Lock Order</dt>
                  <dd className="font-mono text-xs text-ink">Deadlock-Free UUID</dd>
                </div>
              </dl>
            </aside>
          </div>
        </section>

        <section
          id="guarantees"
          className="border-t fintech-border bg-panel/45 py-16 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-8">
            <div className="mb-12 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="fintech-kicker mb-2">Production Reliability Pillars</p>
                <h2 className="text-3xl font-semibold tracking-[-0.02em] text-ink sm:text-4xl">
                  Built to survive retries, races, and partner outages.
                </h2>
              </div>
              <Link
                href="/studio"
                className="touch-target inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.12em] text-signal hover:underline"
              >
                <span>Run Chaos Scenarios</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="lg-card-grid grid gap-6 md:grid-cols-2">
              {GUARANTEES.map((item) => (
                <article
                  key={item.index}
                  className="lg-card-reveal rounded-lg border fintech-border bg-panel p-6 sm:p-8"
                >
                  <div className="mb-5 flex items-center justify-between border-b fintech-border pb-3">
                    <span className="font-mono text-xs uppercase tracking-[0.12em] text-emerald">
                      Invariant {item.index}
                    </span>
                    <span className="font-mono text-xs text-ink-muted">
                      {item.tag}
                    </span>
                  </div>
                  <h3 className="text-xl font-semibold tracking-tight text-ink">
                    {item.title}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                    {item.summary}
                  </p>
                </article>
              ))}
            </div>

            <div className="mt-10 grid gap-6 border-t fintech-border pt-8 sm:grid-cols-3">
              <div className="flex items-start gap-3">
                <Scale className="mt-0.5 h-5 w-5 shrink-0 text-emerald" />
                <div>
                  <h3 className="text-sm font-semibold text-ink">Zero Float Drift</h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    Every cent tracked as signed integers with strict DB constraints.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-signal" />
                <div>
                  <h3 className="text-sm font-semibold text-ink">Timing-Safe HMAC</h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    Timestamped signatures verified in constant time with 300s window.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-warn" />
                <div>
                  <h3 className="text-sm font-semibold text-ink">1-Click DLQ Replay</h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    Exhausted webhook deliveries re-sign cleanly without losing ledger state.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t fintech-border bg-vault py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 text-xs text-ink-muted sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald" />
            <span>
              LEDGERGUARD · Dark-First Precision Fintech Engine on Next.js 16 + Postgres ACID
            </span>
          </div>
          <div className="flex items-center gap-4 font-mono">
            <Link href="/studio" className="hover:text-signal">
              Chaos Studio
            </Link>
            <Link href="/api/v1/health" className="hover:text-signal">
              API Health
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
