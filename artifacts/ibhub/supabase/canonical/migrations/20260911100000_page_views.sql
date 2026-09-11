-- First-party page analytics. Events are append-only and contain no network
-- identifiers or user-agent data. Writes are performed by the API service role.
create table if not exists public.page_views (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid null references auth.users(id) on delete set null,
  route_pattern text not null check (length(route_pattern) between 1 and 256 and position('?' in route_pattern) = 0),
  platform text not null check (platform in ('web', 'ios', 'android')),
  session_id text not null check (length(session_id) between 1 and 128),
  app_version text null check (app_version is null or length(app_version) <= 64)
);

create index if not exists page_views_created_at_idx on public.page_views (created_at);
create index if not exists page_views_route_platform_idx on public.page_views (route_pattern, platform, created_at);
create index if not exists page_views_session_idx on public.page_views (platform, session_id, created_at);
create index if not exists page_views_user_idx on public.page_views (user_id, created_at);

alter table public.page_views enable row level security;
revoke all on table public.page_views from public, anon, authenticated;
grant select, insert on table public.page_views to service_role;

create or replace function public.get_page_view_analytics(
  p_from date,
  p_to date,
  p_timezone text default 'America/Sao_Paulo'
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with filtered as (
    select
      (created_at at time zone p_timezone)::date as viewed_date,
      route_pattern,
      platform,
      coalesce('u:' || user_id::text, platform || ':' || session_id) as visitor_key
    from public.page_views
    where created_at >= (p_from::timestamp at time zone p_timezone)
      and created_at < ((p_to + 1)::timestamp at time zone p_timezone)
  )
  select jsonb_build_object(
    'summary', jsonb_build_object(
      'views', (select count(*) from filtered),
      'visitors', (select count(distinct visitor_key) from filtered)
    ),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
        'date', viewed_date,
        'views', views,
        'visitors', visitors
      ) order by viewed_date)
      from (
        select viewed_date, count(*) as views, count(distinct visitor_key) as visitors
        from filtered
        group by viewed_date
      ) daily_rows
    ), '[]'::jsonb),
    'pages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'path', route_pattern,
        'views', views,
        'visitors', visitors
      ) order by views desc, route_pattern)
      from (
        select route_pattern, count(*) as views, count(distinct visitor_key) as visitors
        from filtered
        group by route_pattern
      ) page_rows
    ), '[]'::jsonb),
    'platforms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'platform', platform,
        'views', views,
        'visitors', visitors
      ) order by views desc, platform)
      from (
        select platform, count(*) as views, count(distinct visitor_key) as visitors
        from filtered
        group by platform
      ) platform_rows
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_page_view_analytics(date, date, text) from public, anon, authenticated;
grant execute on function public.get_page_view_analytics(date, date, text) to service_role;
