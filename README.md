# LEDGERGUARD — Payment Reliability & Observability Studio

![LedgerGuard Live UI Preview](public/images/preview-home.png)

**Live Sandbox:** https://ledgerguard-iota.vercel.app

**LEDGERGUARD** is a light-first payment reliability and observability studio engineered with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, and **bilingual `ID | EN` UX** built around the **"Rel Transaksi" (Transaction Rail)** concept — visualizing how concurrent duplicate payment requests converge into a single atomic double-entry commit and verified webhook delivery.

---

## Architecture Honesty & Storage Model

- **Per-Session Isolated Sandbox (Default Live Mode):** Every visitor automatically receives an isolated `LedgerGuardEngine` instance keyed by an `HttpOnly`, `SameSite=Lax`, `Secure` (production) `lg_sandbox_session` cookie (LRU-bounded at 100 active sessions). Scenarios, traces, DLQ replays, and sandbox resets are strictly scoped to the caller's session and never leak across visitors.
- **PostgreSQL ACID Parity:** The live sandbox runs on the session-isolated in-memory engine mirroring the exact integer-minor-unit double-entry and `Idempotency-Key` invariants defined in the included PostgreSQL ACID RPC migration ([`supabase/migrations/20261222000001_ledgerguard_schema.sql`](supabase/migrations/20261222000001_ledgerguard_schema.sql)), ready to bind to a Supabase Postgres instance.
- **Real Internal Webhook Verification & Measured Latency:** Outbox notifications are signed with Stripe-style `t=<unix>,v1=<hmac_sha256>` headers and verified through an internal loopback receiver (`src/server/webhooks/receiver.ts` & `POST /api/v1/webhooks/receiver`) using real `crypto.timingSafeEqual` checks, 300-second replay-window validation, and real elapsed latency measured via `performance.now()`. Failed deliveries (`500` / `504`) wait real bounded sandbox backoff delays (`40ms → 80ms → 160ms`, transparently labeled alongside the production `1s → 4s → 16s` schedule) before entering the Dead-Letter Queue. All UI badges explicitly label the receiver as **Simulated internal receiver** and surface when the **Sandbox signing key** fallback is active.

---

## Core Engineering Guarantees

| Invariant | Proof in Code |
| :--- | :--- |
| **Zero Floating-Point Drift & Double-Entry Zero-Sum** | Integer minor units (`BIGINT` cents), `CHECK (amount_minor > 0)`, ordered `SELECT ... FOR UPDATE` row locks, and `Σ signedAmountMinor === 0` ([`supabase/migrations/20261222000001_ledgerguard_schema.sql`](supabase/migrations/20261222000001_ledgerguard_schema.sql), [`src/server/ledger/engine.ts`](src/server/ledger/engine.ts)). |
| **Race-Safe Idempotency Guard** | Required `Idempotency-Key` header + SHA-256 payload fingerprinting + in-flight promise coalescing (10 simultaneous requests → 1 commit, 9 replays, `$0.00` double-charged; mutated payloads → HTTP `422`) ([`src/server/__tests__/ledger.service.test.ts`](src/server/__tests__/ledger.service.test.ts)). |
| **Constant-Time HMAC-SHA256 Webhooks & DLQ Replay** | `t=<unix>,v1=<hex>` signatures verified with `crypto.timingSafeEqual` + 300s replay window via the internal receiver; 1-click re-signed DLQ replay ([`src/server/webhooks/hmac.ts`](src/server/webhooks/hmac.ts), [`src/server/webhooks/receiver.ts`](src/server/webhooks/receiver.ts)). |
| **Formula-Safe Audit Export & Rate Limiting** | Sliding-window rate limiter (`HTTP 429` + `Retry-After`) on write endpoints; CSV audit export neutralizes spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) ([`src/server/http/rate-limit.ts`](src/server/http/rate-limit.ts), [`src/server/http/csv.ts`](src/server/http/csv.ts)). |

---

## Studio Routes & API Surface

### Web Routes
- `/` — Interactive landing page with live **"Send 5x at once"** TraceRail demo & verifiable code links
- `/studio` — **Reliability Lab** (Scenario Picker, live converging TraceRail, live balances & DLQ count)
- `/studio/transactions` & `/studio/transactions/[id]` — **Transaction Trace Explorer** & honest telemetry (p95 withheld below 20 samples)
- `/studio/webhooks` — **Webhooks, DLQ & Signature Inspector** (signature anatomy, 1-character tamper highlight, stale-timestamp test)
- `/studio/api` — **API Playground** (Zod-aligned forms, 1-click `409` / `422` presets, runnable cURL)

### REST API (`/api/v1`)
- `GET /api/v1/health` — Service health & capability flags
- `GET /api/v1/ledger` — Session ledger snapshot, balances, invariants, and telemetry
- `POST /api/v1/transfers` — Idempotent double-entry transfer (rate-limited)
- `GET /api/v1/transactions?status=&q=` — Filtered session transactions
- `GET /api/v1/transactions/:id/trace` — Full recorded `TraceEvent` timeline for a transaction
- `POST /api/v1/webhooks/receiver` — Real internal HMAC-verifying webhook receiver endpoint
- `POST /api/v1/webhooks/verify` — Constant-time signature & 300s replay-window verifier (rate-limited)
- `POST /api/v1/webhooks/events/:id/replay` — Re-sign and redeliver a DLQ webhook (rate-limited)
- `POST /api/v1/sandbox/reset` — Reset caller's own session (`{ "mode": "sample" | "empty" }`, rate-limited)
- `GET /api/v1/sandbox/export?format=json|csv` — Download caller's session audit log

---

## Quick Start & Verification

```bash
npm install
npm run dev
```

Run the full verification suite:

```bash
npm run typecheck
npm run lint
npm run test      # Vitest: concurrency, trace explorer, HMAC receiver, session LRU, CSV safety, 429 rate-limit
npm run build     # Next.js 16 production build
npm run test:e2e  # Playwright E2E suite (requires browser binaries installed via `npx playwright install`)
```

### Environment Variables

See [`.env.example`](.env.example):
- `LEDGERGUARD_WEBHOOK_SECRET` — Production HMAC signing secret (optional in sandbox mode; UI labels `"Sandbox signing key"` when unset).
- `LEDGERGUARD_STRICT_SECRET=true` — Throws an error if `LEDGERGUARD_WEBHOOK_SECRET` is missing.
- `LEDGERGUARD_ALLOW_SANDBOX_SECRET=false` — Disallows sandbox fallback secret in `NODE_ENV=production`.
