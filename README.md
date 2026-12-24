# LEDGERGUARD — Idempotent Payment Ledger & Webhook Reliability Studio

![LedgerGuard Live UI Preview](public/images/preview-home.png)

**Live Sandbox:** https://ledgerguard-iota.vercel.app

**LEDGERGUARD** is a fintech-grade fullstack payment infrastructure studio engineered with **Next.js 16 (App Router)**, **TypeScript**, **PostgreSQL ACID RPCs**, and an **Interactive Reliability Sandbox** (with bilingual `ID | EN` UI) so recruiters and engineers can stress-test concurrency, idempotency, HMAC cryptography, and Dead-Letter Queue recovery live in the browser.

---

## Core Engineering Guarantees

| Invariant | Implementation |
| :--- | :--- |
| **Zero Floating-Point Drift** | All monetary values stored as integer minor units (`BIGINT` cents) with `CHECK (amount_minor > 0)`. |
| **Double-Entry Zero-Sum** | Every transfer posts paired `DEBIT (-n)` and `CREDIT (+n)` entries (`Σ signedAmountMinor === 0`) using deadlock-free ordered `SELECT ... FOR UPDATE` row locks (`supabase/migrations/20261222000001_ledgerguard_schema.sql`). |
| **Race-Safe Idempotency** | Required `Idempotency-Key` header + SHA-256 request payload fingerprinting + in-flight promise coalescing (10 simultaneous requests → 1 commit, 9 replays, `$0.00` double-charged; mutated payloads return `422`). |
| **Cryptographic Webhooks** | Outbox events signed with Stripe-style `t=<unix>,v1=<hmac_sha256>` and verified in constant time via `crypto.timingSafeEqual` + 300s replay-window enforcement. |
| **Exponential Backoff & DLQ** | Failed upstream deliveries (`500` / `504`) follow `1s → 4s → 16s` backoff before promotion to an auditable Dead-Letter Queue with 1-click re-signed replay. |

```mermaid
sequenceDiagram
    participant C as Client (5x Concurrent Clicks)
    participant A as POST /api/v1/transfers
    participant I as Idempotency Guard (SHA-256)
    participant L as Double-Entry Ledger
    participant W as Webhook Outbox + DLQ

    C->>A: 5 simultaneous requests (same Idempotency-Key)
    A->>I: Check fingerprint & in-flight lock
    I->>L: Lock #1 acquires atomic commit (-$150 / +$150)
    L->>W: Enqueue HMAC-SHA256 signed event
    L-->>I: Commit receipt
    I-->>A: 1x HTTP 201 (created) + 4x HTTP 200 (replayed-concurrent)
```

---

## Quick Start

```bash
npm install
npm run dev
```

Visit:
- **Editorial Landing**: `http://localhost:3000`
- **Interactive Chaos Studio**: `http://localhost:3000/studio`
- **Live Ledger Snapshot API**: `http://localhost:3000/api/v1/ledger`

## Verification

```bash
npm run typecheck
npm run lint
npm run test   # Includes 10x concurrent Promise.all race test & HMAC tamper tests
npm run build
```
