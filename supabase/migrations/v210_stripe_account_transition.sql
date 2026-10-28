-- Additive only. Does NOT change plans, customers, subscriptions or credit balances.
-- Apply to the external application Supabase before STRIPE_DUAL_ACCOUNT_READY=true.
begin;
alter table public.profiles
  add column if not exists stripe_new_customer_id text,
  add column if not exists stripe_subscription_account text,
  add column if not exists stripe_annual_account text;
alter table public.profiles add constraint profiles_stripe_subscription_account_check
  check (stripe_subscription_account is null or stripe_subscription_account in ('legacy','new'));
alter table public.profiles add constraint profiles_stripe_annual_account_check
  check (stripe_annual_account is null or stripe_annual_account in ('legacy','new'));
create unique index if not exists profiles_stripe_new_customer_unique
  on public.profiles(stripe_new_customer_id) where stripe_new_customer_id is not null;

-- PostgreSQL table-level INSERT/UPDATE supersede column-level REVOKE.
-- Preserve legacy writable columns while withholding the three new ownership columns.
do $$
declare v_role text; v_columns text;
begin
  select string_agg(quote_ident(attname),',' order by attnum) into v_columns
  from pg_attribute where attrelid='public.profiles'::regclass and attnum>0 and not attisdropped
    and attname not in ('stripe_new_customer_id','stripe_subscription_account','stripe_annual_account');
  for v_role in select unnest(array['anon','authenticated']) loop
    if has_table_privilege(v_role,'public.profiles','UPDATE') then
      execute format('revoke update on public.profiles from %I',v_role);
      execute format('grant update (%s) on public.profiles to %I',v_columns,v_role);
    end if;
    if has_table_privilege(v_role,'public.profiles','INSERT') then
      execute format('revoke insert on public.profiles from %I',v_role);
      execute format('grant insert (%s) on public.profiles to %I',v_columns,v_role);
    end if;
    execute format('revoke update (stripe_new_customer_id,stripe_subscription_account,stripe_annual_account) on public.profiles from %I',v_role);
    execute format('revoke insert (stripe_new_customer_id,stripe_subscription_account,stripe_annual_account) on public.profiles from %I',v_role);
  end loop;
end $$;

create table public.stripe_checkout_reservations (
  user_id uuid primary key references public.profiles(id),
  id uuid not null default gen_random_uuid(),
  account text not null check(account in ('legacy','new')),
  intent text not null,
  expires_at timestamptz not null default now()+interval '31 minutes'
);
create table public.stripe_account_events (
  account text not null check(account in ('legacy','new')),
  event_id text not null,
  user_id uuid not null references public.profiles(id),
  token uuid not null,
  state text not null check(state in ('processing','done','retry')),
  lease_until timestamptz not null,
  primary key(account,event_id)
);
alter table public.stripe_checkout_reservations enable row level security;
alter table public.stripe_account_events enable row level security;
revoke all on public.stripe_checkout_reservations, public.stripe_account_events from public,anon,authenticated;
grant all on public.stripe_checkout_reservations, public.stripe_account_events to service_role;

create function public.reserve_stripe_checkout(p_user_id uuid,p_account text,p_intent text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r public.stripe_checkout_reservations;
begin
  perform 1 from public.profiles where id=p_user_id for update;
  if not found then raise exception 'Unknown profile'; end if;
  select * into r from public.stripe_checkout_reservations where user_id=p_user_id for update;
  if r.user_id is not null and r.expires_at>now()+interval '30 seconds' then
    if r.account<>p_account or r.intent<>p_intent then raise exception 'Checkout already pending'; end if;
    return to_jsonb(r);
  end if;
  -- Do not reuse near-expired idempotency keys with a different expiry.
  if r.user_id is not null and r.expires_at>now() then raise exception 'Checkout expiring; retry later'; end if;
  insert into public.stripe_checkout_reservations(user_id,account,intent)
    values(p_user_id,p_account,p_intent)
    on conflict(user_id) do update set id=gen_random_uuid(),account=excluded.account,
      intent=excluded.intent,expires_at=excluded.expires_at returning * into r;
  return to_jsonb(r);
end $$;
revoke all on function public.reserve_stripe_checkout(uuid,text,text) from public,anon,authenticated;
grant execute on function public.reserve_stripe_checkout(uuid,text,text) to service_role;

create function public.claim_stripe_account_event(p_account text,p_event_id text,p_user_id uuid,p_token uuid)
returns text language plpgsql security definer set search_path=public as $$
declare r public.stripe_account_events;
begin
  perform 1 from public.profiles where id=p_user_id for update;
  if not found then raise exception 'Unknown profile'; end if;
  select * into r from public.stripe_account_events where account=p_account and event_id=p_event_id;
  if r.state='done' then return 'done'; end if;
  if exists(select 1 from public.stripe_account_events where user_id=p_user_id
    and state='processing' and lease_until>now()) then return 'busy'; end if;
  insert into public.stripe_account_events(account,event_id,user_id,token,state,lease_until)
    values(p_account,p_event_id,p_user_id,p_token,'processing',now()+interval '10 minutes')
    on conflict(account,event_id) do update set token=p_token,state='processing',lease_until=excluded.lease_until;
  return 'claimed';
end $$;
revoke all on function public.claim_stripe_account_event(text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_stripe_account_event(text,text,uuid,uuid) to service_role;

create function public.finish_stripe_account_event(p_account text,p_event_id text,p_token uuid,p_success boolean)
returns boolean language plpgsql security definer set search_path=public as $$
begin
  update public.stripe_account_events set state=case when p_success then 'done' else 'retry' end,
    lease_until=now()
    where account=p_account and event_id=p_event_id and token=p_token and state='processing';
  return found;
end $$;
revoke all on function public.finish_stripe_account_event(text,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.finish_stripe_account_event(text,text,uuid,boolean) to service_role;
commit;
