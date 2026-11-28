-- One atomic SEC request-start permit across all app instances. No issuer or user data.
-- Operator inserts a SHA-256 digest of a separate random server-only token after deployment review.
create schema if not exists radar_internal;
revoke all on schema radar_internal from public;
create table if not exists radar_internal.sec_gate (
  singleton boolean primary key default true check (singleton),
  token_sha256 text not null check (token_sha256 ~ '^[0-9a-f]{64}$'),
  next_allowed_at timestamptz not null default '-infinity'::timestamptz
);
alter table radar_internal.sec_gate enable row level security;
revoke all on table radar_internal.sec_gate from public, anon, authenticated;

create or replace function radar_internal.reserve_sec_slot(p_token text)
returns integer language plpgsql security definer set search_path = '' as $$
declare gate radar_internal.sec_gate%rowtype; stamp timestamptz; wait_ms integer;
begin
  if p_token is null or length(p_token) < 43 or length(p_token) > 128 or p_token !~ '^[A-Za-z0-9_-]+$' then return -1; end if;
  select * into gate from radar_internal.sec_gate where singleton = true and token_sha256 = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') for update;
  if not found then return -1; end if;
  stamp := clock_timestamp();
  if gate.next_allowed_at > stamp then
    wait_ms := ceil(extract(epoch from (gate.next_allowed_at - stamp)) * 1000)::integer;
    return least(1500, greatest(20, wait_ms));
  end if;
  update radar_internal.sec_gate set next_allowed_at = stamp + interval '300 milliseconds' where singleton = true;
  return 0;
end;
$$;
revoke all on function radar_internal.reserve_sec_slot(text) from public, anon, authenticated;
-- The invoker wrapper can call only this token-gated function; the private table has no API grants.
grant usage on schema radar_internal to anon, authenticated;
grant execute on function radar_internal.reserve_sec_slot(text) to anon, authenticated;
create or replace function public.radar_reserve_sec_slot(p_token text)
returns integer language sql security invoker set search_path = '' as $$
  select radar_internal.reserve_sec_slot(p_token);
$$;
revoke all on function public.radar_reserve_sec_slot(text) from public, anon, authenticated;
grant execute on function public.radar_reserve_sec_slot(text) to anon, authenticated;
