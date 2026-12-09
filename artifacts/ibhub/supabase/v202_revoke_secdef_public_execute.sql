-- Já aplicada no projeto idealibhub (migração revoke_public_execute_on_security_definer_functions).
-- Funções SECURITY DEFINER do schema public: só service_role (API) executa.
-- Exceções: as que o app chama com o login do usuário e as usadas em políticas RLS.
DO $$
DECLARE
  r record;
  keep_auth text[] := ARRAY[
    'transfer_company_ownership','get_opportunity_applicants','increment_opportunity_views',
    'get_my_conversations_participants','get_conversation_other_participant',
    'decrement_post_likes','increment_post_likes','increment_view_count',
    'increment_post_comments','_trg_increment_post_comments','wine_community_ratings',
    'is_company_page_admin','is_conversation_participant'
  ];
  keep_anon text[] := ARRAY['is_company_page_admin','is_conversation_participant'];
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig, p.proname
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prosecdef AND p.prokind = 'f'
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', r.sig);
    IF NOT (r.proname = ANY (keep_anon)) THEN EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', r.sig); END IF;
    IF NOT (r.proname = ANY (keep_auth)) THEN EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', r.sig); END IF;
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
