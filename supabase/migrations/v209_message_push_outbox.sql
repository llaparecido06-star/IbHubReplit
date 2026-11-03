-- Apply DB-FIRST, then publish the API, then distribute the mobile update.
-- Existing queue job types are reused: no incompatible worker rollout.
begin;

alter table public.push_tokens
  add column if not exists expo_project_id uuid,
  add column if not exists platform text,
  add column if not exists app_version text,
  add column if not exists native_build_version text;
comment on column public.push_tokens.expo_project_id is
  'Project explicitly supplied during registration; historical NULL must not be inferred from token format.';
comment on column public.push_tokens.app_version is
  'Manifest version reported by the client; native_build_version identifies the installed binary.';

create table if not exists public.push_delivery_checkpoints (
  delivery_key text not null,
  token_fingerprint text not null,
  state text not null check (state in ('accepted', 'terminal')),
  ticket_id text,
  error_code text,
  receipt_status text check (receipt_status in ('ok', 'error')),
  updated_at timestamptz not null default now(),
  primary key (delivery_key, token_fingerprint)
);
create index if not exists push_delivery_checkpoint_ticket_idx
  on public.push_delivery_checkpoints(ticket_id) where ticket_id is not null;
alter table public.push_delivery_checkpoints enable row level security;
revoke all on public.push_delivery_checkpoints from public, anon, authenticated;
grant select, insert, update, delete on public.push_delivery_checkpoints to service_role;

-- Only the authenticated API's service-role connection may call this function.
-- The API checks conversation and company authorization; recheck them here so
-- loss of membership between preflight and persistence cannot create a message.
create or replace function public.persist_chat_message_with_outbox(
  p_message jsonb, p_actor_id uuid
) returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_id uuid := coalesce(nullif(p_message->>'id', '')::uuid, gen_random_uuid());
  v_sender uuid := (p_message->>'sender_id')::uuid;
  v_conversation uuid := (p_message->>'conversation_id')::uuid;
  v_company uuid := nullif(p_message->>'from_company_page_id', '')::uuid;
  v_message public.messages;
  v_inserted boolean;
  v_group boolean;
  v_group_name text;
  v_sender_name text;
  v_preview text;
  v_title text;
  v_type text;
  v_recipient uuid;
  v_payload jsonb;
begin
  if p_actor_id is null or (v_sender <> p_actor_id and not exists (
    select 1 from public.profiles where id = v_sender and user_id = p_actor_id
  )) then raise exception using errcode = '42501', message = 'message_sender_forbidden'; end if;
  if not exists (
    select 1 from public.conversation_participants
    where conversation_id = v_conversation and user_id in (v_sender, p_actor_id)
  ) then raise exception using errcode = '42501', message = 'message_participant_forbidden'; end if;
  if v_company is not null and not exists (
    select 1 from public.company_pages where id = v_company and owner_id in (p_actor_id, v_sender)
  ) and not exists (
    select 1 from public.company_page_admins where company_id = v_company and user_id in (p_actor_id, v_sender)
  ) then raise exception using errcode = '42501', message = 'message_company_forbidden'; end if;

  select is_group, name into strict v_group, v_group_name
    from public.conversations where id = v_conversation;
  insert into public.messages(id, conversation_id, sender_id, content, message_type,
    media_url, reply_to_id, metadata, from_company_page_id)
  values (v_id, v_conversation, v_sender, coalesce(p_message->>'content', ''),
    coalesce(p_message->>'message_type', 'text'), p_message->>'media_url',
    nullif(p_message->>'reply_to_id', '')::uuid, p_message->'metadata', v_company)
  on conflict (id) do nothing returning * into v_message;
  v_inserted := found;
  if not v_inserted then
    select * into strict v_message from public.messages where id = v_id for update;
    if v_message.conversation_id is distinct from v_conversation
      or v_message.sender_id is distinct from v_sender
      or v_message.content is distinct from coalesce(p_message->>'content', '')
      or v_message.message_type is distinct from coalesce(p_message->>'message_type', 'text')
      or v_message.media_url is distinct from (p_message->>'media_url')
      or v_message.reply_to_id is distinct from nullif(p_message->>'reply_to_id', '')::uuid
      or coalesce(v_message.metadata, 'null'::jsonb) is distinct from coalesce(p_message->'metadata', 'null'::jsonb)
      or v_message.from_company_page_id is distinct from v_company
    then raise exception using errcode = '23505', message = 'message_idempotency_conflict'; end if;
    return jsonb_build_object('data', to_jsonb(v_message), 'replayed', true);
  end if;

  select coalesce(full_name, username) into v_sender_name
    from public.profiles where id = v_sender;
  v_sender_name := coalesce(v_sender_name, 'Alguém');
  v_type := case when v_group then 'group_message' else 'direct_message' end;
  v_title := case when v_group then v_sender_name || ' em ' || coalesce(v_group_name, 'Grupo') else v_sender_name end;
  v_preview := case v_message.message_type
    when 'text' then left(v_message.content, 80)
    when 'image' then '📷 Foto' when 'video' then '🎥 Vídeo'
    when 'audio' then '🎤 Áudio' else 'Nova mensagem' end;
  for v_recipient in
    select distinct coalesce(p.user_id, cp.user_id)
    from public.conversation_participants cp
    left join public.profiles p on p.id = cp.user_id
    where cp.conversation_id = v_conversation
      and cp.user_id not in (p_actor_id, v_sender)
      and coalesce(p.user_id, cp.user_id) <> p_actor_id
      and (not v_group or not exists (
        select 1 from public.group_mutes gm where gm.group_id::text = v_conversation::text
          and gm.user_id::text in (cp.user_id::text, coalesce(p.user_id, cp.user_id)::text)
      ))
  loop
    v_payload := jsonb_build_object(
      'type', v_type, 'attachmentKind', v_message.message_type,
      'preserveBody', v_message.message_type = 'text', 'senderName', v_sender_name,
      'conversationId', v_conversation,
      'deepLink', case when v_group then '/group-chat/' else '/mensagens/' end || v_conversation::text
    );
    if v_group then v_payload := v_payload || jsonb_build_object('groupName', coalesce(v_group_name, 'Grupo')); end if;
    perform public.enqueue_artifact('expoPushUser', jsonb_build_object(
      'userId', v_recipient, 'title', v_title, 'body', v_preview, 'data', v_payload
    ), 'message:' || v_conversation || ':' || v_id || ':expo:' || v_recipient);
    perform public.enqueue_artifact('webPushUser', jsonb_build_object(
      'userId', v_recipient, 'payload', jsonb_build_object(
        'title', v_title, 'body', v_preview,
        'url', case when v_group then '/app/grupo-chat/' else '/app/mensagens/' end || v_conversation::text,
        'tag', case when v_group then 'group-' else 'dm-' end || v_conversation::text,
        'notificationType', v_type, 'localizationData', v_payload
      )
    ), 'message:' || v_conversation || ':' || v_id || ':web:' || v_recipient);
  end loop;
  -- Any enqueue failure rolls back the message and all jobs in this transaction.
  return jsonb_build_object('data', to_jsonb(v_message), 'replayed', false);
end $$;
revoke all on function public.persist_chat_message_with_outbox(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.persist_chat_message_with_outbox(jsonb, uuid) to service_role;

notify pgrst, 'reload schema';
commit;
