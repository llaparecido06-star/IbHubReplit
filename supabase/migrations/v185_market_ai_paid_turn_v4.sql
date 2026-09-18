-- v4 keeps the v3 INT contract for rolling deployments and adds a structured
-- result for replay-safe callers. This migration redefines v2 after v184 adds
-- paid_turn_id and answer_content.

-- Redefine v2 after v184 added its columns. This is intentionally the
-- complete atomic commit path used by both v2 compatibility callers and v4.
CREATE OR REPLACE FUNCTION public.commit_market_ai_paid_turn_v2(
  p_user_id UUID, p_session_id UUID, p_user_content TEXT, p_assistant_content TEXT,
  p_execution_plan JSONB, p_receipt JSONB
)
RETURNS INT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_remaining INT; v_total INT; v_is_first BOOLEAN;
  v_filtros JSONB; v_receipts JSONB; v_plans JSONB; v_pending JSONB;
BEGIN
  IF p_session_id IS NULL
    OR jsonb_typeof(p_execution_plan) IS DISTINCT FROM 'object'
    OR COALESCE(p_execution_plan ->> 'plan_hash', '') = ''
    OR COALESCE(p_execution_plan ->> 'canonical_payload', '') = ''
    OR encode(extensions.digest(convert_to(p_execution_plan ->> 'canonical_payload', 'UTF8'), 'sha256'), 'hex')
      <> p_execution_plan ->> 'plan_hash'
    OR (p_execution_plan ->> 'canonical_payload')::JSONB
      <> p_execution_plan - 'plan_hash' - 'canonical_payload'
    OR COALESCE((p_execution_plan ->> 'version')::INT, 0) <> 1
    OR COALESCE(p_execution_plan ->> 'table_name', '') = ''
    OR jsonb_typeof(p_execution_plan -> 'execution') IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_execution_plan #> '{execution,required_blocks}') IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_execution_plan #> '{execution,required_blocks}') = 0
  THEN RAISE EXCEPTION 'A valid immutable Market AI execution plan is required'; END IF;
  IF jsonb_typeof(p_receipt) IS DISTINCT FROM 'object'
    OR COALESCE(p_receipt ->> 'turn_id', '') = ''
    OR COALESCE(p_receipt ->> 'turn_id', '') !~
      '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    OR COALESCE((p_receipt ->> 'pre_ok')::BOOLEAN, FALSE) IS DISTINCT FROM TRUE
    OR COALESCE((p_receipt ->> 'post_ok')::BOOLEAN, FALSE) IS DISTINCT FROM TRUE
    OR COALESCE((p_receipt ->> 'charged')::BOOLEAN, FALSE) IS DISTINCT FROM TRUE
    OR COALESCE((p_receipt ->> 'plan_version')::INT, 0) <> COALESCE((p_execution_plan ->> 'version')::INT, 0)
    OR COALESCE(p_receipt ->> 'plan_hash', '') <> p_execution_plan ->> 'plan_hash'
    OR COALESCE(p_receipt ->> 'table_name', '') <> p_execution_plan ->> 'table_name'
    OR COALESCE(p_receipt ->> 'question', '') <> p_user_content
    OR COALESCE(p_execution_plan ->> 'question', '') <> p_user_content
    OR COALESCE(p_receipt ->> 'answer_hash', '') <>
      encode(extensions.digest(convert_to(p_assistant_content, 'UTF8'), 'sha256'), 'hex')
    OR COALESCE((p_receipt #>> '{evidence,used_tools}')::BOOLEAN, FALSE) IS DISTINCT FROM TRUE
    OR COALESCE((p_receipt #>> '{evidence,tool_returned_data}')::BOOLEAN, FALSE) IS DISTINCT FROM TRUE
    OR jsonb_typeof(p_receipt #> '{evidence,executed_blocks}') IS DISTINCT FROM 'array'
    OR p_receipt #> '{evidence,executed_blocks}'
      <> p_execution_plan #> '{execution,required_blocks}'
  THEN RAISE EXCEPTION 'An approved receipt matching the execution plan is required'; END IF;

  SELECT COALESCE(filtros, '{}'::JSONB),
    NOT EXISTS (SELECT 1 FROM public.market_ai_messages WHERE session_id = p_session_id)
  INTO v_filtros, v_is_first
  FROM public.market_ai_sessions
  WHERE id = p_session_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Market AI session % does not belong to user %', p_session_id, p_user_id; END IF;
  IF EXISTS (SELECT 1 FROM public.market_ai_paid_turns
    WHERE turn_id = (p_receipt ->> 'turn_id')::UUID AND user_id = p_user_id
      AND session_id = p_session_id AND plan_hash = p_execution_plan ->> 'plan_hash'
      AND execution_plan = p_execution_plan AND receipt ->> 'answer_hash' = p_receipt ->> 'answer_hash'
      AND receipt -> 'evidence' = p_receipt -> 'evidence')
  THEN SELECT credits_remaining INTO v_remaining FROM public.ai_search_credits WHERE user_id = p_user_id; RETURN COALESCE(v_remaining, -1); END IF;
  IF EXISTS (SELECT 1 FROM public.market_ai_paid_turns WHERE turn_id = (p_receipt ->> 'turn_id')::UUID)
  THEN RAISE EXCEPTION 'Market AI turn_id was already used for another paid turn'; END IF;
  v_pending := v_filtros -> '_pendingMarketIntentConfirmation';
  IF COALESCE(p_receipt ->> 'confirmation_plan_hash', '') <> '' THEN
    IF v_pending IS NULL OR v_pending ->> 'plan_hash' <> p_receipt ->> 'confirmation_plan_hash'
      OR p_receipt ->> 'confirmation_plan_hash' <> p_execution_plan ->> 'plan_hash'
      OR v_pending ->> 'turn_id' <> p_receipt ->> 'turn_id'
    THEN RAISE EXCEPTION 'Confirmed Market AI plan no longer matches the executed plan'; END IF;
    v_filtros := v_filtros - '_pendingMarketIntentConfirmation';
  ELSIF v_pending IS NOT NULL THEN
    RAISE EXCEPTION 'A pending Market AI plan must be confirmed before execution';
  END IF;
  PERFORM public.sync_paid_plan_ai_credits(p_user_id);
  UPDATE public.ai_search_credits SET credits_remaining = credits_remaining - 1,
    one_time_credits = LEAST(one_time_credits, credits_remaining - 1),
    one_time_credits_expires_at = CASE WHEN LEAST(one_time_credits, credits_remaining - 1) > 0
      THEN one_time_credits_expires_at ELSE NULL END, updated_at = NOW()
  WHERE user_id = p_user_id AND credits_remaining > 0
  RETURNING credits_remaining, credits_total INTO v_remaining, v_total;
  IF v_remaining IS NULL THEN RETURN -1; END IF;
  UPDATE public.ai_ia_credits SET credits_remaining = s.credits_remaining, credits_total = s.credits_total,
    one_time_credits = s.one_time_credits, one_time_credits_expires_at = s.one_time_credits_expires_at,
    updated_at = NOW() FROM public.ai_search_credits s
  WHERE s.user_id = p_user_id AND ai_ia_credits.user_id = s.user_id;
  INSERT INTO public.market_ai_paid_turns (turn_id, user_id, session_id, plan_hash, execution_plan, receipt, answer_content)
  VALUES ((p_receipt ->> 'turn_id')::UUID, p_user_id, p_session_id, p_execution_plan ->> 'plan_hash',
    p_execution_plan, p_receipt, p_assistant_content);
  INSERT INTO public.ai_credit_usage_log (user_id, credit_type, credits_used, session_id, paid_turn_id)
  VALUES (p_user_id, 'market_ia', 1, p_session_id, (p_receipt ->> 'turn_id')::UUID);
  INSERT INTO public.market_ai_messages (session_id, role, content)
  VALUES (p_session_id, 'user', p_user_content), (p_session_id, 'assistant', p_assistant_content);
  SELECT COALESCE(jsonb_agg(entry ORDER BY ordinality), '[]'::JSONB) INTO v_receipts FROM (
    SELECT entry, ordinality FROM jsonb_array_elements(COALESCE(v_filtros -> '_marketAiValidationReceipts', '[]'::JSONB)
      || jsonb_build_array(p_receipt)) WITH ORDINALITY AS items(entry, ordinality)
    ORDER BY ordinality DESC LIMIT 200) kept;
  SELECT COALESCE(jsonb_agg(entry ORDER BY ordinality), '[]'::JSONB) INTO v_plans FROM (
    SELECT entry, ordinality FROM jsonb_array_elements(COALESCE(v_filtros -> '_marketAiExecutionPlans', '[]'::JSONB)
      || jsonb_build_array(p_execution_plan)) WITH ORDINALITY AS items(entry, ordinality)
    ORDER BY ordinality DESC LIMIT 200) kept;
  v_filtros := jsonb_set(v_filtros, '{_marketAiValidationReceipts}', v_receipts, TRUE);
  v_filtros := jsonb_set(v_filtros, '{_marketAiExecutionPlans}', v_plans, TRUE);
  v_filtros := jsonb_set(v_filtros, '{_lastMarketAiExecutionPlan}', p_execution_plan, TRUE);
  IF p_execution_plan -> 'intent' IS NOT NULL AND p_execution_plan -> 'intent' <> 'null'::JSONB
  THEN v_filtros := jsonb_set(v_filtros, '{_validatedRankingIntent}', p_execution_plan -> 'intent', TRUE); END IF;
  UPDATE public.market_ai_sessions SET filtros = v_filtros,
    title = CASE WHEN v_is_first THEN CASE WHEN length(p_user_content) > 80
      THEN left(p_user_content, 77) || '…' ELSE btrim(p_user_content) END ELSE title END,
    updated_at = NOW() WHERE id = p_session_id AND user_id = p_user_id;
  RETURN v_remaining;
END; $$;

REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn_v2(UUID, UUID, TEXT, TEXT, JSONB, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_market_ai_paid_turn_v2(UUID, UUID, TEXT, TEXT, JSONB, JSONB)
  TO service_role;

DROP FUNCTION IF EXISTS public.commit_market_ai_paid_turn_v3(UUID, UUID, TEXT, TEXT, JSONB, JSONB);
CREATE FUNCTION public.commit_market_ai_paid_turn_v3(
  p_user_id UUID, p_session_id UUID, p_user_content TEXT, p_assistant_content TEXT,
  p_execution_plan JSONB, p_receipt JSONB
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(p_receipt ->> 'plan_hash', '') <> COALESCE(p_execution_plan ->> 'plan_hash', '')
    OR (COALESCE(p_receipt ->> 'confirmation_required', 'false')::BOOLEAN
      AND COALESCE(p_receipt ->> 'confirmation_plan_hash', '') <> p_execution_plan ->> 'plan_hash')
  THEN
    RAISE EXCEPTION 'Confirmed Market AI plan does not match the immutable execution plan';
  END IF;
  RETURN public.commit_market_ai_paid_turn_v2(
    p_user_id, p_session_id, p_user_content, p_assistant_content,
    p_execution_plan, p_receipt
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.commit_market_ai_paid_turn_v4(
  p_user_id UUID,
  p_session_id UUID,
  p_user_content TEXT,
  p_assistant_content TEXT,
  p_execution_plan JSONB,
  p_receipt JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_turn public.market_ai_paid_turns%ROWTYPE;
  v_remaining INT;
  v_total INT;
  v_session_exists BOOLEAN;
BEGIN
  IF COALESCE(p_receipt ->> 'plan_hash', '') <> COALESCE(p_execution_plan ->> 'plan_hash', '')
    OR COALESCE(p_receipt ->> 'turn_id', '') = ''
  THEN
    RAISE EXCEPTION 'Market AI plan and turn identity do not match';
  END IF;

  SELECT TRUE INTO v_session_exists
  FROM public.market_ai_sessions
  WHERE id = p_session_id AND user_id = p_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Market AI session % does not belong to user %', p_session_id, p_user_id;
  END IF;

  -- Fast durable replay path. This runs before any debit and returns the
  -- immutable content stored by the original atomic commit.
  SELECT * INTO v_turn
  FROM public.market_ai_paid_turns
  WHERE turn_id = (p_receipt ->> 'turn_id')::UUID;
  IF FOUND THEN
    IF v_turn.user_id <> p_user_id OR v_turn.session_id <> p_session_id
      OR v_turn.plan_hash <> p_execution_plan ->> 'plan_hash'
    THEN
      RAISE EXCEPTION 'Market AI turn_id was already used for another paid turn';
    END IF;
    SELECT credits_remaining, credits_total INTO v_remaining, v_total
    FROM public.ai_search_credits WHERE user_id = p_user_id;
    RETURN jsonb_build_object(
      'replayed', TRUE, 'answer_content', v_turn.answer_content,
      'credits_remaining', COALESCE(v_remaining, 0), 'credits_total', COALESCE(v_total, 0),
      'turn_id', v_turn.turn_id, 'plan_hash', v_turn.plan_hash
    );
  END IF;

  -- v2 remains the single atomic transaction for validation, ownership lock,
  -- confirmation binding, debit, direct usage linkage, messages, receipts,
  -- execution plan and pending-plan clearing.
  BEGIN
    v_remaining := public.commit_market_ai_paid_turn_v2(
      p_user_id, p_session_id, p_user_content, p_assistant_content,
      p_execution_plan, p_receipt
    );
  EXCEPTION WHEN OTHERS THEN
    SELECT * INTO v_turn
    FROM public.market_ai_paid_turns
    WHERE turn_id = (p_receipt ->> 'turn_id')::UUID
      AND user_id = p_user_id AND session_id = p_session_id
      AND plan_hash = p_execution_plan ->> 'plan_hash';
    IF NOT FOUND THEN RAISE; END IF;
    SELECT credits_remaining INTO v_remaining
    FROM public.ai_search_credits WHERE user_id = p_user_id;
    RETURN jsonb_build_object(
      'replayed', TRUE, 'answer_content', v_turn.answer_content,
      'credits_remaining', COALESCE(v_remaining, 0),
      'credits_total', COALESCE((SELECT credits_total FROM public.ai_search_credits WHERE user_id = p_user_id), 0),
      'turn_id', v_turn.turn_id, 'plan_hash', v_turn.plan_hash
    );
  END;

  SELECT * INTO v_turn
  FROM public.market_ai_paid_turns
  WHERE turn_id = (p_receipt ->> 'turn_id')::UUID
    AND user_id = p_user_id AND session_id = p_session_id
    AND plan_hash = p_execution_plan ->> 'plan_hash';
  SELECT credits_total INTO v_total FROM public.ai_search_credits WHERE user_id = p_user_id;
  RETURN jsonb_build_object(
    'replayed', FALSE, 'answer_content', v_turn.answer_content,
    'credits_remaining', v_remaining, 'credits_total', COALESCE(v_total, 0),
    'turn_id', v_turn.turn_id, 'plan_hash', v_turn.plan_hash
  );
END;
$$;

REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn_v3(UUID, UUID, TEXT, TEXT, JSONB, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_market_ai_paid_turn_v3(UUID, UUID, TEXT, TEXT, JSONB, JSONB)
  TO service_role;
REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn_v4(UUID, UUID, TEXT, TEXT, JSONB, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_market_ai_paid_turn_v4(UUID, UUID, TEXT, TEXT, JSONB, JSONB)
  TO service_role;