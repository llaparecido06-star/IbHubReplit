-- Presentation editor pipeline (task 407). Existing content_url remains for legacy clients.
alter table public.market_presentations
  add column if not exists processing_status text not null default 'ready'
    check (processing_status in ('draft', 'processing', 'ready', 'error')),
  add column if not exists processing_error text,
  add column if not exists document_path text,
  add column if not exists document_type text,
  add column if not exists source_type text not null default 'legacy'
    check (source_type in ('legacy', 'upload')),
  add column if not exists slide_count integer not null default 0,
  add column if not exists slides_version integer not null default 0,
  add column if not exists processed_at timestamptz;
create index if not exists market_presentations_processing_idx
  on public.market_presentations(processing_status, published);

-- Bring old rows to an explicit legacy state and fill metadata for existing
-- slide manifests before the editor starts using it.
update public.market_presentations p
set slide_count = coalesce(s.n, 0),
    source_type = case when coalesce(p.document_path, '') <> '' then 'upload' else 'legacy' end,
    processing_status = case when coalesce(p.document_path, '') <> '' then 'ready' else 'ready' end
from (select presentation_id, count(*)::integer n from public.slides group by presentation_id) s
where p.id = s.presentation_id;
update public.market_presentations
set slide_count = 0, source_type = case when coalesce(content_url, '') <> '' then 'legacy' else source_type end
where slide_count is null or slide_count = 0;

-- Atomic replacement preserves each user's progress by sequence position.
create or replace function public.replace_presentation_slides(
  p_presentation_id uuid,
  p_storage_paths text[],
  p_document_path text,
  p_document_type text
) returns public.market_presentations
language plpgsql
security definer
set search_path = public
as $$
declare result public.market_presentations;
begin
  create temporary table _old_unlocks(user_id uuid, sequence_order integer) on commit drop;
  insert into _old_unlocks
    select u.user_id, s.sequence_order
    from public.user_unlocked_slides u
    join public.slides s on s.id = u.slide_id
    where s.presentation_id = p_presentation_id;
  delete from public.slides where presentation_id = p_presentation_id;
  insert into public.slides(presentation_id, storage_path, sequence_order)
    select p_presentation_id, value, ordinality - 1
    from unnest(p_storage_paths) with ordinality as x(value, ordinality);
  insert into public.user_unlocked_slides(user_id, slide_id)
    select distinct o.user_id, s.id
    from _old_unlocks o
    join public.slides s on s.presentation_id = p_presentation_id
      and s.sequence_order = o.sequence_order
    on conflict do nothing;
  update public.market_presentations
    set content_url = p_storage_paths[1], document_path = p_document_path,
        document_type = p_document_type, source_type = 'upload',
        slide_count = cardinality(p_storage_paths),
        slides_version = coalesce(slides_version, 0) + 1,
        processing_status = 'ready', processing_error = null,
        processed_at = now(), updated_at = now()
    where id = p_presentation_id
    returning * into result;
  return result;
end;
$$;
revoke all on function public.replace_presentation_slides(uuid, text[], text, text) from public;
grant execute on function public.replace_presentation_slides(uuid, text[], text, text) to service_role;

create or replace function public.reorder_presentation_slides(
  p_presentation_id uuid,
  p_slide_ids uuid[]
) returns public.market_presentations
language plpgsql
security definer
set search_path = public
as $$
declare result public.market_presentations;
declare expected_count integer;
begin
  if p_slide_ids is null or cardinality(p_slide_ids) = 0
     or cardinality(p_slide_ids) <> (select count(*) from public.slides where presentation_id = p_presentation_id)
     or cardinality(p_slide_ids) <> (select count(distinct x) from unnest(p_slide_ids) x)
     or exists (
       select 1 from unnest(p_slide_ids) x
       where not exists (select 1 from public.slides where id = x and presentation_id = p_presentation_id)
     ) then
    raise exception 'slide_ids must contain every slide exactly once' using errcode = '22023';
  end if;
  update public.slides s
    set sequence_order = x.ordinality - 1
    from unnest(p_slide_ids) with ordinality x(id, ordinality)
    where s.id = x.id and s.presentation_id = p_presentation_id;
  update public.market_presentations
    set slides_version = coalesce(slides_version, 0) + 1, updated_at = now()
    where id = p_presentation_id
    returning * into result;
  return result;
end;
$$;
revoke all on function public.reorder_presentation_slides(uuid, uuid[]) from public;
grant execute on function public.reorder_presentation_slides(uuid, uuid[]) to service_role;

create or replace function public.delete_presentation_slide(
  p_presentation_id uuid,
  p_slide_id uuid
) returns public.market_presentations
language plpgsql
security definer
set search_path = public
as $$
declare result public.market_presentations;
declare remaining integer;
begin
  if not exists (select 1 from public.slides where id = p_slide_id and presentation_id = p_presentation_id) then
    raise exception 'slide does not belong to presentation' using errcode = '22023';
  end if;
  delete from public.slides where id = p_slide_id and presentation_id = p_presentation_id;
  select count(*)::integer into remaining from public.slides where presentation_id = p_presentation_id;
  update public.market_presentations
    set slide_count = remaining,
        slides_version = coalesce(slides_version, 0) + 1,
        published = case when remaining = 0 then false else published end,
        updated_at = now()
    where id = p_presentation_id
    returning * into result;
  return result;
end;
$$;
revoke all on function public.delete_presentation_slide(uuid, uuid) from public;
grant execute on function public.delete_presentation_slide(uuid, uuid) to service_role;
insert into storage.buckets (id, name, public)
values ('presentation-covers', 'presentation-covers', false)
on conflict (id) do nothing;
drop policy if exists "presentation_covers_admin_select" on storage.objects;
create policy "presentation_covers_admin_select" on storage.objects for select using
  (bucket_id = 'presentation-covers' and exists
    (select 1 from public.profiles where id = auth.uid() and is_admin = true));
drop policy if exists "presentation_covers_admin_insert" on storage.objects;
create policy "presentation_covers_admin_insert" on storage.objects for insert with check
  (bucket_id = 'presentation-covers' and exists
    (select 1 from public.profiles where id = auth.uid() and is_admin = true));
drop policy if exists "presentation_covers_admin_delete" on storage.objects;
create policy "presentation_covers_admin_delete" on storage.objects for delete using
  (bucket_id = 'presentation-covers' and exists
    (select 1 from public.profiles where id = auth.uid() and is_admin = true));