-- Additive campaign accounting only. No profile, plan, subscription or wallet writes.
begin;
create table public.launch_sales_payments (
  account text not null check (account = 'new'),
  invoice_id text not null,
  subscription_id text not null,
  user_id uuid not null,
  referral_link_id uuid not null references public.event_referral_links(id),
  source_ref text,
  attribution_basis text not null,
  coupon_code text,
  plan text not null,
  billing_interval text,
  initial_payment boolean not null,
  renewal_payment boolean not null,
  paid_cents bigint not null check (paid_cents > 0),
  currency text not null check (currency = 'brl'),
  paid_at timestamptz not null,
  payment_intents text[] not null default '{}',
  recorded_at timestamptz not null default now(),
  primary key(account,invoice_id)
);
create table public.launch_sales_refunds (
  charge_id text primary key,
  payment_intent text not null,
  refunded_cents bigint not null check (refunded_cents >= 0),
  updated_at timestamptz not null default now()
);
create index launch_sales_refunds_intent on public.launch_sales_refunds(payment_intent);
alter table public.launch_sales_payments enable row level security;
alter table public.launch_sales_refunds enable row level security;
revoke all on public.launch_sales_payments,public.launch_sales_refunds from public,anon,authenticated;
grant select,insert on public.launch_sales_payments to service_role;
grant select,insert,update on public.launch_sales_refunds to service_role;
create function public.record_launch_refund(p_charge text,p_intent text,p_cents bigint)
returns void language sql security invoker set search_path=public as $$
  insert into public.launch_sales_refunds(charge_id,payment_intent,refunded_cents)
  values(p_charge,p_intent,p_cents)
  on conflict(charge_id) do update set
    refunded_cents=greatest(launch_sales_refunds.refunded_cents,excluded.refunded_cents),
    updated_at=now()
  where launch_sales_refunds.payment_intent=excluded.payment_intent;
$$;
revoke all on function public.record_launch_refund(text,text,bigint) from public,anon,authenticated;
grant execute on function public.record_launch_refund(text,text,bigint) to service_role;
create function public.launch_sales_summary()
returns table(referral_link_id uuid,closings bigint,monthly bigint,annual bigint,renewals bigint,
  initial_paid_cents bigint,renewal_paid_cents bigint,refunded_cents bigint,net_cents bigint)
language sql stable security invoker set search_path=public as $$
  with payments as (
    select p.*,least(p.paid_cents,coalesce((select sum(r.refunded_cents)
      from launch_sales_refunds r where r.payment_intent=any(p.payment_intents)),0)) refunds
    from launch_sales_payments p
  )
  select p.referral_link_id,
    count(distinct p.subscription_id) filter(where initial_payment),
    count(distinct p.subscription_id) filter(where initial_payment and billing_interval='month'),
    count(distinct p.subscription_id) filter(where initial_payment and billing_interval='year'),
    count(*) filter(where renewal_payment),
    coalesce(sum(paid_cents) filter(where initial_payment),0)::bigint,
    coalesce(sum(paid_cents) filter(where renewal_payment),0)::bigint,
    sum(refunds)::bigint,sum(paid_cents-refunds)::bigint
  from payments p group by p.referral_link_id;
$$;
revoke all on function public.launch_sales_summary() from public,anon,authenticated;
grant execute on function public.launch_sales_summary() to service_role;
commit;
