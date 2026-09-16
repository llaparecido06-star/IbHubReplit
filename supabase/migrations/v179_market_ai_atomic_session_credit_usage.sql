-- v179: debit a Market AI credit and link it to its session atomically.
-- Apply manually in the Supabase SQL Editor in development and production.

CREATE OR REPLACE FUNCTION public.commit_market_ai_paid_turn(
  p_user_id UUID,
  p_session_id UUID,
  p_user_content TEXT,
  p_assistant_content TEXT
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_remaining INT;
  v_is_first BOOLEAN;
BEGIN
  IF p_session_id IS NULL THEN
    RAISE EXCEPTION 'session_id is required for Market AI credit consumption';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.market_ai_sessions
    WHERE id = p_session_id
      AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Market AI session % does not belong to user %', p_session_id, p_user_id;
  END IF;

  UPDATE public.ai_ia_credits
  SET
    credits_remaining = credits_remaining - 1,
    one_time_credits = LEAST(one_time_credits, credits_remaining - 1),
    updated_at = NOW()
  WHERE user_id = p_user_id
    AND credits_remaining > 0
  RETURNING credits_remaining INTO v_remaining;

  IF v_remaining IS NULL THEN
    RETURN -1;
  END IF;

  SELECT NOT EXISTS (
    SELECT 1
    FROM public.market_ai_messages
    WHERE session_id = p_session_id
  )
  INTO v_is_first;

  INSERT INTO public.ai_credit_usage_log (
    user_id,
    credit_type,
    credits_used,
    session_id
  )
  VALUES (
    p_user_id,
    'market_ia',
    1,
    p_session_id
  );

  INSERT INTO public.market_ai_messages (session_id, role, content)
  VALUES
    (p_session_id, 'user', p_user_content),
    (p_session_id, 'assistant', p_assistant_content);

  IF v_is_first THEN
    UPDATE public.market_ai_sessions
    SET title = CASE
      WHEN length(p_user_content) > 80
        THEN left(p_user_content, 77) || '…'
      ELSE btrim(p_user_content)
    END
    WHERE id = p_session_id;
  END IF;

  RETURN v_remaining;
END;
$$;

REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn(UUID, UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn(UUID, UUID, TEXT, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn(UUID, UUID, TEXT, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.commit_market_ai_paid_turn(UUID, UUID, TEXT, TEXT) TO service_role;