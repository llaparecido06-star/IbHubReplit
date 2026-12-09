-- Já aplicada no projeto idealibhub (migração harden_rpc_caller_checks).
-- As 3 funções passam a usar auth.uid() em vez de confiar no ID enviado pelo cliente.
CREATE OR REPLACE FUNCTION public.get_my_conversations_participants(p_user_id uuid)
 RETURNS TABLE(conversation_id uuid, other_user_id uuid, my_accepted boolean)
 LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT my_cp.conversation_id, other_cp.user_id AS other_user_id, my_cp.accepted AS my_accepted
  FROM conversation_participants my_cp
  LEFT JOIN conversation_participants other_cp
    ON other_cp.conversation_id = my_cp.conversation_id AND other_cp.user_id != p_user_id
  WHERE my_cp.user_id = p_user_id AND p_user_id = auth.uid();
$function$;

CREATE OR REPLACE FUNCTION public.get_conversation_other_participant(p_conversation_id uuid, p_current_user_id uuid)
 RETURNS TABLE(user_id uuid)
 LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT cp.user_id FROM conversation_participants cp
  WHERE cp.conversation_id = p_conversation_id
    AND cp.user_id != p_current_user_id
    AND p_current_user_id = auth.uid()
    AND EXISTS (SELECT 1 FROM conversation_participants me
                WHERE me.conversation_id = p_conversation_id AND me.user_id = auth.uid())
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_opportunity_applicants(p_opportunity_id uuid)
 RETURNS TABLE(id uuid, applicant_id uuid, cv_url text, message text, status text, created_at timestamp with time zone, full_name text, avatar_url text, headline text, username text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM opportunities o
    WHERE o.id = p_opportunity_id
      AND (o.created_by = auth.uid()
           OR (o.company_page_id IS NOT NULL AND public.is_company_page_admin(o.company_page_id))
           OR EXISTS (SELECT 1 FROM profiles ap WHERE ap.id = auth.uid() AND ap.is_admin = true))
  ) THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT oa.id, oa.applicant_id, oa.cv_url, oa.message, COALESCE(oa.status, 'pending') as status, oa.created_at,
         p.full_name::text, p.avatar_url::text, p.headline::text, p.username::text
  FROM opportunity_applications oa LEFT JOIN profiles p ON p.id = oa.applicant_id
  WHERE oa.opportunity_id = p_opportunity_id ORDER BY oa.created_at DESC;
END;
$function$;
