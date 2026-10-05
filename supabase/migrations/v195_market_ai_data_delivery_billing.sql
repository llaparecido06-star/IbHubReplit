-- Bill delivered source data independently of semantic review. Keep v6 intact
-- for old deployments; v7 preserves the truthful pre/post checks in the audit.
CREATE OR REPLACE FUNCTION public.commit_market_ai_paid_turn_v7(
  p_actor_id UUID, p_company_id UUID, p_session_id UUID,
  p_user_content TEXT, p_assistant_content TEXT,
  p_execution_plan JSONB, p_receipt JSONB
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_previous_filters JSONB;
  v_compatibility_receipt JSONB;
  v_result JSONB;
  v_actual_receipt JSONB;
  v_turn_id UUID;
BEGIN
  IF p_receipt->>'billing_policy' IS DISTINCT FROM 'data_returned'
    OR COALESCE((p_receipt->>'billing_validated')::BOOLEAN, FALSE) IS DISTINCT FROM TRUE
    OR COALESCE((p_receipt->>'charged')::BOOLEAN, FALSE) IS DISTINCT FROM TRUE
    OR COALESCE((p_receipt#>>'{evidence,used_tools}')::BOOLEAN, FALSE) IS DISTINCT FROM TRUE
    OR COALESCE((p_receipt#>>'{evidence,tool_returned_data}')::BOOLEAN, FALSE) IS DISTINCT FROM TRUE
    OR COALESCE(trim(p_assistant_content), '') = ''
  THEN RAISE EXCEPTION 'Delivered source data is required for billing'; END IF;

  SELECT COALESCE(filtros, '{}'::JSONB) INTO v_previous_filters
  FROM public.market_ai_sessions
  WHERE id = p_session_id AND user_id = p_actor_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Session does not belong to actor'; END IF;
  v_turn_id := (p_receipt->>'turn_id')::UUID;

  -- v6 still validates immutable hashes, confirmation, wallet authorization,
  -- executed blocks, idempotency and the atomic message/debit identities.
  -- Its old pre/post gate is adapted ONLY inside this transaction; the actual
  -- semantic checks are restored before anything becomes visible.
  v_compatibility_receipt := p_receipt || '{"pre_ok":true,"post_ok":true}'::JSONB;
  v_result := public.commit_market_ai_paid_turn_v6(
    p_actor_id, p_company_id, p_session_id, p_user_content,
    p_assistant_content, p_execution_plan, v_compatibility_receipt);
  IF v_result->>'charged' = 'false' OR v_result->>'replayed' = 'true' THEN RETURN v_result; END IF;

  SELECT p_receipt || jsonb_build_object(
    'user_message_id', user_message_id, 'assistant_message_id', assistant_message_id,
    'usage_log_id', usage_log_id)
  INTO v_actual_receipt FROM public.market_ai_paid_turns
  WHERE turn_id = v_turn_id AND user_id = p_actor_id AND session_id = p_session_id;
  IF v_actual_receipt IS NULL THEN RAISE EXCEPTION 'Paid delivery audit missing'; END IF;
  UPDATE public.market_ai_paid_turns SET receipt = v_actual_receipt
  WHERE turn_id = v_turn_id AND user_id = p_actor_id AND session_id = p_session_id;
  UPDATE public.market_ai_sessions SET filtros = jsonb_set(
    filtros, '{_marketAiValidationReceipts}',
    (SELECT COALESCE(jsonb_agg(
      CASE WHEN entry->>'turn_id' = v_turn_id::TEXT THEN v_actual_receipt ELSE entry END ORDER BY ord), '[]'::JSONB)
     FROM jsonb_array_elements(COALESCE(filtros->'_marketAiValidationReceipts', '[]'::JSONB))
       WITH ORDINALITY AS items(entry, ord)), true)
  WHERE id = p_session_id AND user_id = p_actor_id;

  -- Charging a wrong understanding must not make that scope authoritative for
  -- the next question. Preserve the most recent semantically valid intent.
  IF COALESCE((p_receipt->>'pre_ok')::BOOLEAN, FALSE) IS DISTINCT FROM TRUE
    OR COALESCE((p_receipt->>'post_ok')::BOOLEAN, FALSE) IS DISTINCT FROM TRUE THEN
    UPDATE public.market_ai_sessions SET filtros =
      CASE WHEN v_previous_filters ? '_validatedRankingIntent'
        THEN jsonb_set(filtros, '{_validatedRankingIntent}', v_previous_filters->'_validatedRankingIntent', true)
        ELSE filtros - '_validatedRankingIntent' END
    WHERE id = p_session_id AND user_id = p_actor_id;
  END IF;
  RETURN v_result;
END; $$;
REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn_v7(
  UUID, UUID, UUID, TEXT, TEXT, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_market_ai_paid_turn_v7(
  UUID, UUID, UUID, TEXT, TEXT, JSONB, JSONB) TO service_role;
NOTIFY pgrst, 'reload schema';
