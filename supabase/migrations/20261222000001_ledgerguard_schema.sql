-- ============================================================================
-- LEDGERGUARD — ACID Double-Entry Payment Ledger, Idempotency & Webhook DLQ
-- Migration: 20261222000001_ledgerguard_schema.sql
-- Standards:
--   * All monetary quantities stored as BIGINT minor units (zero float drift)
--   * Balanced double-entry invariant enforced atomically with SELECT FOR UPDATE
--   * Strict RLS (TO authenticated / TO anon, (select auth.uid()), USING + WITH CHECK)
--   * SECURITY INVOKER + explicit search_path on all functions
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ----------------------------------------------------------------------------
-- 1. ledger_accounts
-- ----------------------------------------------------------------------------
create table if not exists public.ledger_accounts (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  code text not null unique,
  name text not null check (char_length(name) between 2 and 120),
  account_type text not null check (account_type in ('asset', 'liability', 'revenue', 'escrow')),
  currency text not null default 'USD' check (char_length(currency) = 3),
  balance_minor bigint not null default 0,
  allow_negative boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  constraint chk_non_negative_balance check (allow_negative = true or balance_minor >= 0)
);

create index if not exists idx_ledger_accounts_user
  on public.ledger_accounts (user_id);

-- ----------------------------------------------------------------------------
-- 2. journal_transactions
-- ----------------------------------------------------------------------------
create table if not exists public.journal_transactions (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  idempotency_key text not null,
  reference_code text not null unique,
  description text not null check (char_length(description) between 2 and 240),
  currency text not null default 'USD' check (char_length(currency) = 3),
  amount_minor bigint not null check (amount_minor > 0),
  status text not null default 'committed' check (status in ('committed', 'reversed')),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_journal_tx_user_created
  on public.journal_transactions (user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 3. ledger_entries (immutable double-entry rows: DEBIT = -amount, CREDIT = +amount)
-- ----------------------------------------------------------------------------
create table if not exists public.ledger_entries (
  id uuid primary key default extensions.gen_random_uuid(),
  transaction_id uuid not null references public.journal_transactions(id) on delete cascade,
  account_id uuid not null references public.ledger_accounts(id) on delete restrict,
  user_id uuid references auth.users(id) on delete cascade,
  direction text not null check (direction in ('debit', 'credit')),
  signed_amount_minor bigint not null check (signed_amount_minor <> 0),
  created_at timestamptz not null default timezone('utc', now()),
  constraint chk_direction_sign check (
    (direction = 'debit' and signed_amount_minor < 0) or
    (direction = 'credit' and signed_amount_minor > 0)
  )
);

create index if not exists idx_ledger_entries_tx
  on public.ledger_entries (transaction_id);

create index if not exists idx_ledger_entries_account
  on public.ledger_entries (account_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 4. idempotency_keys (stripe-grade payload fingerprint lock table)
-- ----------------------------------------------------------------------------
create table if not exists public.idempotency_keys (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  key text not null,
  request_fingerprint text not null,
  status text not null check (status in ('in_progress', 'completed', 'failed')),
  response_status integer,
  response_body jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  expires_at timestamptz not null default (timezone('utc', now()) + interval '24 hours'),
  unique (user_id, key)
);

create index if not exists idx_idempotency_expires
  on public.idempotency_keys (expires_at);

-- ----------------------------------------------------------------------------
-- 5. webhook_events & webhook_attempts (Outbox + Exponential Backoff + DLQ)
-- ----------------------------------------------------------------------------
create table if not exists public.webhook_events (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  transaction_id uuid references public.journal_transactions(id) on delete set null,
  event_type text not null,
  endpoint_url text not null,
  payload jsonb not null,
  signature_header text not null,
  status text not null default 'pending'
    check (status in ('pending', 'retrying', 'delivered', 'dead_letter')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 3 check (max_attempts between 1 and 10),
  last_http_status integer,
  last_error text,
  created_at timestamptz not null default timezone('utc', now()),
  delivered_at timestamptz
);

create index if not exists idx_webhook_events_status_created
  on public.webhook_events (status, created_at desc);

create table if not exists public.webhook_attempts (
  id uuid primary key default extensions.gen_random_uuid(),
  event_id uuid not null references public.webhook_events(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  attempt_number integer not null check (attempt_number >= 1),
  http_status integer,
  latency_ms integer not null default 0,
  backoff_ms integer not null default 0,
  outcome text not null check (outcome in ('success', 'http_error', 'timeout', 'signature_rejected')),
  error_message text,
  attempted_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_webhook_attempts_event
  on public.webhook_attempts (event_id, attempt_number asc);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================

alter table public.ledger_accounts enable row level security;
alter table public.journal_transactions enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.idempotency_keys enable row level security;
alter table public.webhook_events enable row level security;
alter table public.webhook_attempts enable row level security;

create policy "accounts_select_own_or_demo"
  on public.ledger_accounts for select to authenticated, anon
  using (is_demo = true or (select auth.uid()) = user_id);

create policy "accounts_insert_own"
  on public.ledger_accounts for insert to authenticated
  with check ((select auth.uid()) = user_id and is_demo = false);

create policy "accounts_update_own"
  on public.ledger_accounts for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and is_demo = false);

create policy "journal_tx_select_own"
  on public.journal_transactions for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "journal_tx_insert_own"
  on public.journal_transactions for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "ledger_entries_select_own"
  on public.ledger_entries for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "ledger_entries_insert_own"
  on public.ledger_entries for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "idempotency_all_own"
  on public.idempotency_keys for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "webhook_events_select_own"
  on public.webhook_events for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "webhook_events_insert_own"
  on public.webhook_events for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "webhook_events_update_own"
  on public.webhook_events for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "webhook_attempts_select_own"
  on public.webhook_attempts for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "webhook_attempts_insert_own"
  on public.webhook_attempts for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- ============================================================================
-- ATOMIC DOUBLE-ENTRY TRANSFER RPC (Deadlock-Free Ordered Row Locking)
-- Locks accounts in deterministic UUID order (LEAST/GREATEST) to avoid deadlocks.
-- ============================================================================
create or replace function public.commit_double_entry_transfer(
  p_source_account_id uuid,
  p_destination_account_id uuid,
  p_amount_minor bigint,
  p_idempotency_key text,
  p_reference_code text,
  p_description text
)
returns uuid
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_src public.ledger_accounts%rowtype;
  v_dst public.ledger_accounts%rowtype;
  v_tx_id uuid;
begin
  if p_source_account_id = p_destination_account_id then
    raise exception 'SELF_TRANSFER_FORBIDDEN';
  end if;

  if p_amount_minor <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  -- Deterministic lock ordering prevents A->B vs B->A deadlocks
  if p_source_account_id < p_destination_account_id then
    select * into v_src from public.ledger_accounts where id = p_source_account_id for update;
    select * into v_dst from public.ledger_accounts where id = p_destination_account_id for update;
  else
    select * into v_dst from public.ledger_accounts where id = p_destination_account_id for update;
    select * into v_src from public.ledger_accounts where id = p_source_account_id for update;
  end if;

  if v_src.id is null or v_dst.id is null then
    raise exception 'ACCOUNT_NOT_FOUND';
  end if;

  if not v_src.allow_negative and v_src.balance_minor < p_amount_minor then
    raise exception 'INSUFFICIENT_FUNDS';
  end if;

  insert into public.journal_transactions (
    user_id, idempotency_key, reference_code, description, currency, amount_minor, status
  ) values (
    v_user_id, p_idempotency_key, p_reference_code, p_description, v_src.currency, p_amount_minor, 'committed'
  ) returning id into v_tx_id;

  insert into public.ledger_entries (transaction_id, account_id, user_id, direction, signed_amount_minor)
  values
    (v_tx_id, v_src.id, v_user_id, 'debit', -p_amount_minor),
    (v_tx_id, v_dst.id, v_user_id, 'credit', p_amount_minor);

  update public.ledger_accounts set balance_minor = balance_minor - p_amount_minor where id = v_src.id;
  update public.ledger_accounts set balance_minor = balance_minor + p_amount_minor where id = v_dst.id;

  return v_tx_id;
end;
$$;
