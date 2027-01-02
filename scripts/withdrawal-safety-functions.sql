-- Withdrawal safety functions. Safe to run more than once.
-- Run in the Supabase SQL Editor before deploying the matching app code.

create table if not exists public.withdrawal_password_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  created_at timestamptz not null default now()
);

create index if not exists withdrawal_password_attempts_user_time_idx
  on public.withdrawal_password_attempts (user_id, created_at);

-- RLS on with no policies: only the server (service role) can touch it.
alter table public.withdrawal_password_attempts enable row level security;

-- Reserves one password attempt before the password is checked, so parallel
-- requests can't exceed the limit. Returns the attempt id, or null when the
-- user is over the limit. The app deletes the row when the password is right.
create or replace function public.reserve_withdrawal_password_attempt(
  p_user_id uuid,
  p_max_attempts int,
  p_window_seconds int
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('withdrawal_pw:' || p_user_id::text));

  delete from withdrawal_password_attempts
  where created_at < now() - interval '1 day';

  select count(*) into v_count
  from withdrawal_password_attempts
  where user_id = p_user_id
    and created_at >= now() - make_interval(secs => p_window_seconds);

  if v_count >= p_max_attempts then
    return null;
  end if;

  insert into withdrawal_password_attempts (user_id)
  values (p_user_id)
  returning id into v_id;

  return v_id;
end;
$$;

-- Locks the user's live account row, checks balance minus pending requests,
-- and inserts the withdrawal in one transaction.
create or replace function public.request_withdrawal(
  p_user_id uuid,
  p_amount numeric,
  p_wallet_address text,
  p_coin text,
  p_network text,
  p_notes text
)
returns public.withdrawals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_account trading_accounts%rowtype;
  v_pending numeric;
  v_available numeric;
  v_row withdrawals%rowtype;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  select * into v_account
  from trading_accounts
  where user_id = p_user_id and account_type = 'live'
  order by created_at asc
  limit 1
  for update;

  if not found then
    raise exception 'ACCOUNT_NOT_FOUND';
  end if;

  select coalesce(sum(amount), 0) into v_pending
  from withdrawals
  where account_id = v_account.id and status = 'pending';

  v_available := coalesce(v_account.balance, 0) - v_pending;

  if p_amount > v_available then
    raise exception 'INSUFFICIENT_BALANCE:%:%', greatest(v_available, 0), v_pending;
  end if;

  insert into withdrawals (
    user_id, account_id, amount, wallet_address, coin, network,
    status, requested_at, notes
  )
  values (
    p_user_id, v_account.id, p_amount, p_wallet_address, p_coin, p_network,
    'pending', now(), p_notes
  )
  returning * into v_row;

  return v_row;
end;
$$;

-- Only the server may call these; users must not pass someone else's id.
revoke all on function public.reserve_withdrawal_password_attempt(uuid, int, int) from public, anon, authenticated;
revoke all on function public.request_withdrawal(uuid, numeric, text, text, text, text) from public, anon, authenticated;
grant execute on function public.reserve_withdrawal_password_attempt(uuid, int, int) to service_role;
grant execute on function public.request_withdrawal(uuid, numeric, text, text, text, text) to service_role;
