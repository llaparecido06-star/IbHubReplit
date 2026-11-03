-- The published legacy group_mutes identifiers may be text, while chat IDs
-- are UUIDs. Even a direct message parses this predicate before short-circuiting.
-- Preserve the installed transaction contract/owner; patch only these predicates.
begin;
do $$
declare
  definition text;
begin
  select pg_get_functiondef('public.persist_chat_message_with_outbox(jsonb,uuid)'::regprocedure)
    into definition;
  if position('gm.group_id::text = v_conversation::text' in definition) > 0
     and position('gm.user_id::text in (cp.user_id::text, coalesce(p.user_id, cp.user_id)::text)' in definition) > 0 then
    null; -- Already fixed, including a fresh install of v209.
  elsif position('gm.group_id = v_conversation' in definition) > 0
     and position('gm.user_id in (cp.user_id, coalesce(p.user_id, cp.user_id))' in definition) > 0 then
    definition := replace(definition, 'gm.group_id = v_conversation',
      'gm.group_id::text = v_conversation::text');
    definition := replace(definition,
      'gm.user_id in (cp.user_id, coalesce(p.user_id, cp.user_id))',
      'gm.user_id::text in (cp.user_id::text, coalesce(p.user_id, cp.user_id)::text)');
    execute definition;
  else
    raise exception 'Unsupported chat transaction definition; review before applying';
  end if;
end $$;
revoke all on function public.persist_chat_message_with_outbox(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.persist_chat_message_with_outbox(jsonb, uuid) to service_role;
notify pgrst, 'reload schema';
commit;
