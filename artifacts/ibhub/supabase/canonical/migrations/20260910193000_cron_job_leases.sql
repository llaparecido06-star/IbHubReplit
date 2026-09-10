-- Distributed leases for API scheduled jobs. Apply in an isolated environment first.
create table if not exists public.cron_job_leases (
  job_name text primary key,
  owner_token uuid not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table public.cron_job_leases enable row level security;
revoke all on table public.cron_job_leases from public, anon, authenticated;
grant all on table public.cron_job_leases to service_role;

create or replace function public.acquire_cron_job_lease(
  p_job_name text,
  p_owner_token uuid,
  p_lease_seconds integer default 300
) returns boolean
language sql
security definer
set search_path = public
as $$
  insert into public.cron_job_leases(job_name, owner_token, expires_at)
  values (p_job_name, p_owner_token, now() + make_interval(secs => greatest(p_lease_seconds, 1)))
  on conflict (job_name) do update
    set owner_token = excluded.owner_token,
        expires_at = excluded.expires_at,
        updated_at = now()
    where cron_job_leases.expires_at <= now()
       or cron_job_leases.owner_token = excluded.owner_token
  returning true;
$$;
revoke execute on function public.acquire_cron_job_lease(text, uuid, integer) from public, authenticated;
grant execute on function public.acquire_cron_job_lease(text, uuid, integer) to service_role;

create or replace function public.renew_cron_job_lease(
  p_job_name text,
  p_owner_token uuid,
  p_lease_seconds integer default 300
) returns boolean
language sql
security definer
set search_path = public
as $$
  update public.cron_job_leases
     set expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 1)),
         updated_at = now()
   where job_name = p_job_name and owner_token = p_owner_token and expires_at > now()
  returning true;
$$;
revoke execute on function public.renew_cron_job_lease(text, uuid, integer) from public, authenticated;
grant execute on function public.renew_cron_job_lease(text, uuid, integer) to service_role;

create or replace function public.release_cron_job_lease(
  p_job_name text,
  p_owner_token uuid
) returns boolean
language sql
security definer
set search_path = public
as $$
  delete from public.cron_job_leases
   where job_name = p_job_name and owner_token = p_owner_token
  returning true;
$$;
revoke execute on function public.release_cron_job_lease(text, uuid) from public, authenticated;
grant execute on function public.release_cron_job_lease(text, uuid) to service_role;