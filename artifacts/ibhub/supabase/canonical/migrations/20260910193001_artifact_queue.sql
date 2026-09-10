-- Persistent artifact work queue. This migration is intentionally additive and
-- must be applied after the cron lease migration.
create table if not exists public.artifact_queue (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  payload jsonb not null,
  idempotency_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'running', 'completed', 'dead')),
  priority integer not null default 0,
  attempts integer not null default 0,
  max_attempts integer not null default 5 check (max_attempts > 0),
  available_at timestamptz not null default now(),
  lease_owner uuid,
  lease_expires_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists artifact_queue_claim_idx
  on public.artifact_queue (status, available_at, priority desc, created_at);
create index if not exists artifact_queue_lease_idx
  on public.artifact_queue (status, lease_expires_at);

alter table public.artifact_queue enable row level security;
revoke all on table public.artifact_queue from public, anon, authenticated;
grant all on table public.artifact_queue to service_role;

create or replace function public.enqueue_artifact(
  p_type text, p_payload jsonb, p_idempotency_key text,
  p_priority integer default 0, p_max_attempts integer default 5,
  p_available_at timestamptz default now()
) returns public.artifact_queue
language plpgsql security definer set search_path = public
as $$
declare result public.artifact_queue;
begin
  insert into public.artifact_queue(type, payload, idempotency_key, priority, max_attempts, available_at)
  values (p_type, p_payload, p_idempotency_key, p_priority, greatest(p_max_attempts, 1), p_available_at)
  on conflict (idempotency_key) do update set idempotency_key = excluded.idempotency_key
  returning * into result;
  return result;
end $$;
revoke execute on function public.enqueue_artifact(text, jsonb, text, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.enqueue_artifact(text, jsonb, text, integer, integer, timestamptz) to service_role;

create or replace function public.claim_artifacts(
  p_owner uuid, p_limit integer default 1, p_lease_seconds integer default 300
) returns setof public.artifact_queue
language plpgsql security definer set search_path = public
as $$
begin
  update public.artifact_queue set status = 'pending', lease_owner = null, lease_expires_at = null, updated_at = now()
   where status = 'running' and lease_expires_at <= now();
  return query
  with picked as (
    select id from public.artifact_queue
     where status = 'pending' and available_at <= now()
     order by priority desc, created_at
     for update skip locked limit greatest(p_limit, 0)
  )
  update public.artifact_queue q
     set status = 'running', attempts = q.attempts + 1, lease_owner = p_owner,
         lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 1)),
         updated_at = now()
    from picked where q.id = picked.id
  returning q.*;
end $$;
revoke execute on function public.claim_artifacts(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_artifacts(uuid, integer, integer) to service_role;

create or replace function public.complete_artifact(p_id uuid, p_owner uuid)
returns boolean language sql security definer set search_path = public
as $$
 update public.artifact_queue set status = 'completed', lease_owner = null, lease_expires_at = null,
   completed_at = now(), updated_at = now()
 where id = p_id and status = 'running' and lease_owner = p_owner
 returning true;
$$;
revoke execute on function public.complete_artifact(uuid, uuid) from public, anon, authenticated;
grant execute on function public.complete_artifact(uuid, uuid) to service_role;

create or replace function public.renew_artifact_lease(p_id uuid, p_owner uuid, p_lease_seconds integer default 300)
returns boolean language sql security definer set search_path = public
as $$
 update public.artifact_queue set lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 1)),
   updated_at = now()
 where id = p_id and status = 'running' and lease_owner = p_owner and lease_expires_at > now()
 returning true;
$$;
revoke execute on function public.renew_artifact_lease(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.renew_artifact_lease(uuid, uuid, integer) to service_role;

create or replace function public.fail_artifact(
  p_id uuid, p_owner uuid, p_error text, p_dead boolean default false,
  p_available_at timestamptz default null
) returns boolean language sql security definer set search_path = public
as $$
 update public.artifact_queue set status = case when p_dead or attempts >= max_attempts then 'dead' else 'pending' end,
   last_error = p_error, available_at = coalesce(p_available_at, now()), lease_owner = null,
   lease_expires_at = null, updated_at = now()
 where id = p_id and status = 'running' and lease_owner = p_owner
 returning true;
$$;
revoke execute on function public.fail_artifact(uuid, uuid, text, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.fail_artifact(uuid, uuid, text, boolean, timestamptz) to service_role;