CREATE OR REPLACE FUNCTION public.commit_market_ai_paid_turn_v3(
  p_user_id UUID,
  p_session_id UUID,
  p_user_content TEXT,
  p_assistant_content TEXT,
  p_execution_plan JSONB,
  p_receipt JSONB
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF jsonb_typeof(p_execution_plan) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_receipt) IS DISTINCT FROM 'object'
    OR COALESCE(p_execution_plan ->> 'plan_hash', '') = ''
    OR COALESCE(p_receipt ->> 'plan_hash', '') <> p_execution_plan ->> 'plan_hash'
    OR (
      COALESCE(p_receipt ->> 'confirmation_plan_hash', '') <> ''
      AND p_receipt ->> 'confirmation_plan_hash' <> p_execution_plan ->> 'plan_hash'
    )
    OR (
      COALESCE((p_receipt ->> 'confirmation_required')::BOOLEAN, FALSE)
      AND COALESCE(p_receipt ->> 'confirmation_plan_hash', '') <> p_execution_plan ->> 'plan_hash'
    )
  THEN
    RAISE EXCEPTION 'Confirmed Market AI plan does not match the immutable execution plan';
  END IF;

  RETURN public.commit_market_ai_paid_turn_v2(
    p_user_id,
    p_session_id,
    p_user_content,
    p_assistant_content,
    p_execution_plan,
    p_receipt
  );
END;
$$;

REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn_v3(
  UUID, UUID, TEXT, TEXT, JSONB, JSONB
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_market_ai_paid_turn_v3(
  UUID, UUID, TEXT, TEXT, JSONB, JSONB
) TO service_role;