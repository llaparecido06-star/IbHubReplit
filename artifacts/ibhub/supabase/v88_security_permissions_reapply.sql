-- ═══════════════════════════════════════════════════════════════════════════
-- Migration v88 — Re-aplicação de permissões SECURITY DEFINER
-- Execute no Supabase Dashboard → SQL Editor
-- Seguro para rodar mais de uma vez (REVOKE/GRANT são idempotentes).
-- ═══════════════════════════════════════════════════════════════════════════
--
-- CONTEXTO: CREATE OR REPLACE FUNCTION reseta as permissões de EXECUTE
-- para o padrão PUBLIC (qualquer role, incluindo anon). As migrations v52
-- e v54 fizeram REVOKE FROM PUBLIC, mas qualquer recriação de função desde
-- então (inclusive via novas migrations) anula esses REVOKEs.
--
-- Esta migration consolida e re-aplica TODAS as permissões para garantir
-- o estado correto independentemente da ordem de aplicação das migrations.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── PARTE 1: Funções de TRIGGER ─────────────────────────────────────────────
-- Trigger functions nunca devem ser chamadas via REST — apenas pelo sistema.
-- REVOKE FROM PUBLIC (cobre anon + authenticated + qualquer outro role).

REVOKE EXECUTE ON FUNCTION public.add_group_owner_as_member()                FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.auto_add_group_owner()                     FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.handle_new_user()                          FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_on_comment()                        FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_on_company_follow()                 FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_on_connection()                     FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_on_like()                           FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_on_market_comment()                 FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_on_market_like()                    FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.prevent_profile_privilege_escalation()     FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_on_follow()                         FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_on_comment_like()                   FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_on_connection_accepted()            FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.update_likes_count()                       FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.update_comments_count()                    FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.update_follow_counts()                     FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.update_connections_count()                 FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.update_comment_likes_count()               FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.update_opportunity_interests_count()       FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.update_opportunity_applications_count()    FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.update_event_attendees_count()             FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.set_wine_cellar_updated_at()               FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.sync_group_members_count()                 FROM PUBLIC;

-- ── PARTE 2: Funções RPC — REVOKE FROM PUBLIC primeiro ──────────────────────
-- Apaga qualquer grant herdado de PUBLIC (inclui anon).

REVOKE EXECUTE ON FUNCTION public.create_notification(uuid, uuid, text, uuid, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.decrement_market_comment_likes(uuid)              FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.decrement_post_comments(uuid)                     FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.decrement_post_likes(uuid)                        FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_conversation_messages(uuid)                   FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_conversation_other_participant(uuid, uuid)    FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_direct_conversation(uuid, uuid)               FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_direct_conversation(uuid, uuid, uuid)         FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_group_member_count(uuid)                      FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_my_conversations_participants(uuid)           FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_opportunity_applicants(uuid)                  FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_post_author(uuid)                             FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.increment_market_comment_likes(uuid)              FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.increment_opportunity_views(uuid)                 FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.increment_post_comments(uuid)                     FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.increment_post_likes(uuid)                        FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.increment_view_count(uuid)                        FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_company_page_admin(uuid)                       FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_conversation_participant(uuid, uuid)           FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_plan_active(public.profiles)                   FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.notify_comment_reply(uuid, uuid, uuid)            FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.transfer_company_ownership(uuid, uuid, uuid)      FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.wine_community_ratings(text)                      FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_welcome_pending(int)                          FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_digest_recipients()                           FROM PUBLIC;

-- ── PARTE 3: Funções RPC — GRANT TO authenticated ───────────────────────────
-- Re-concede apenas para usuários autenticados (app usa via supabase.rpc()).
-- Funções de trigger (Parte 1) NÃO recebem re-grant.

GRANT EXECUTE ON FUNCTION public.create_notification(uuid, uuid, text, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decrement_market_comment_likes(uuid)              TO authenticated;
GRANT EXECUTE ON FUNCTION public.decrement_post_comments(uuid)                     TO authenticated;
GRANT EXECUTE ON FUNCTION public.decrement_post_likes(uuid)                        TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_conversation_messages(uuid)                   TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_conversation_other_participant(uuid, uuid)    TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_direct_conversation(uuid, uuid)               TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_direct_conversation(uuid, uuid, uuid)         TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_group_member_count(uuid)                      TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_conversations_participants(uuid)           TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_opportunity_applicants(uuid)                  TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_post_author(uuid)                             TO authenticated;
GRANT EXECUTE ON FUNCTION public.increment_market_comment_likes(uuid)              TO authenticated;
GRANT EXECUTE ON FUNCTION public.increment_opportunity_views(uuid)                 TO authenticated;
GRANT EXECUTE ON FUNCTION public.increment_post_comments(uuid)                     TO authenticated;
GRANT EXECUTE ON FUNCTION public.increment_post_likes(uuid)                        TO authenticated;
GRANT EXECUTE ON FUNCTION public.increment_view_count(uuid)                        TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_company_page_admin(uuid)                       TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_conversation_participant(uuid, uuid)           TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_plan_active(public.profiles)                   TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_comment_reply(uuid, uuid, uuid)            TO authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_company_ownership(uuid, uuid, uuid)      TO authenticated;
GRANT EXECUTE ON FUNCTION public.wine_community_ratings(text)                      TO authenticated;

-- get_welcome_pending e get_digest_recipients: apenas service_role
GRANT EXECUTE ON FUNCTION public.get_welcome_pending(int)   TO service_role;
GRANT EXECUTE ON FUNCTION public.get_digest_recipients()    TO service_role;

-- ── Verificação ──────────────────────────────────────────────────────────────
SELECT
  routine_name,
  grantee,
  privilege_type
FROM information_schema.role_routine_grants
WHERE routine_schema = 'public'
  AND grantee IN ('anon', 'authenticated', 'PUBLIC', 'public')
  AND routine_name IN (
    'sync_group_members_count','handle_new_user','is_company_page_admin',
    'create_notification','transfer_company_ownership'
  )
ORDER BY routine_name, grantee;
