-- Deploy database first, then switch API to v6. Historical rows stay unlinked:
-- matching content or timestamps cannot identify an individual paid bubble.
ALTER TABLE public.market_ai_messages
  ADD COLUMN IF NOT EXISTS paid_turn_id UUID
    REFERENCES public.market_ai_paid_turns(turn_id);
CREATE UNIQUE INDEX IF NOT EXISTS market_ai_messages_paid_turn_role_uidx
  ON public.market_ai_messages(paid_turn_id, role)
  WHERE paid_turn_id IS NOT NULL;
ALTER TABLE public.market_ai_paid_turns
  ADD COLUMN IF NOT EXISTS user_message_id UUID REFERENCES public.market_ai_messages(id),
  ADD COLUMN IF NOT EXISTS assistant_message_id UUID REFERENCES public.market_ai_messages(id),
  ADD COLUMN IF NOT EXISTS usage_log_id UUID REFERENCES public.ai_credit_usage_log(id);
CREATE UNIQUE INDEX IF NOT EXISTS market_ai_paid_turns_assistant_message_uidx
  ON public.market_ai_paid_turns(assistant_message_id) WHERE assistant_message_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS market_ai_paid_turns_usage_log_uidx
  ON public.market_ai_paid_turns(usage_log_id) WHERE usage_log_id IS NOT NULL;

-- The existing v5 implementation owns the wallet lock and atomic commit.
-- A transaction-local identity tags only messages inserted by this v6 call,
-- never unrelated/free messages, even if their text is identical.
CREATE FUNCTION public.tag_market_ai_paid_message_v1()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_turn_id UUID; v_turn public.market_ai_paid_turns%ROWTYPE;
BEGIN
  IF current_setting('app.market_ai_paid_turn_id', true) IS NULL
     OR current_setting('app.market_ai_paid_turn_id', true) = '' THEN
    RETURN NEW;
  END IF;
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only the paid-turn service may tag messages';
  END IF;
  v_turn_id := current_setting('app.market_ai_paid_turn_id', true)::UUID;
  SELECT * INTO v_turn FROM public.market_ai_paid_turns WHERE turn_id = v_turn_id;
  IF NOT FOUND OR v_turn.session_id <> NEW.session_id
    OR (NEW.role = 'user' AND v_turn.execution_plan->>'question' IS DISTINCT FROM NEW.content)
    OR (NEW.role = 'assistant' AND v_turn.answer_content IS DISTINCT FROM NEW.content)
    OR NEW.role NOT IN ('user', 'assistant')
  THEN RAISE EXCEPTION 'Paid message does not match committed turn'; END IF;
  NEW.paid_turn_id := v_turn_id;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.tag_market_ai_paid_message_v1() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER tag_market_ai_paid_message_v1
  BEFORE INSERT ON public.market_ai_messages
  FOR EACH ROW EXECUTE FUNCTION public.tag_market_ai_paid_message_v1();

CREATE FUNCTION public.commit_market_ai_paid_turn_v6(
  p_actor_id UUID, p_company_id UUID, p_session_id UUID, p_user_content TEXT,
  p_assistant_content TEXT, p_execution_plan JSONB, p_receipt JSONB
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_result JSONB; v_turn_id UUID; v_user_message_id UUID;
  v_assistant_message_id UUID; v_usage_id UUID; v_previous TEXT;
  v_filters JSONB;
BEGIN
  v_turn_id := (p_receipt->>'turn_id')::UUID;
  v_previous := current_setting('app.market_ai_paid_turn_id', true);
  -- Do not tag an unrelated message during a replay. v5 checks the full
  -- receipt, ownership, company wallet and immutable plan as before.
  IF NOT EXISTS (SELECT 1 FROM public.market_ai_paid_turns WHERE turn_id = v_turn_id) THEN
    PERFORM set_config('app.market_ai_paid_turn_id', v_turn_id::TEXT, true);
  END IF;
  v_result := public.commit_market_ai_paid_turn_v5(
    p_actor_id, p_company_id, p_session_id, p_user_content,
    p_assistant_content, p_execution_plan, p_receipt);
  PERFORM set_config('app.market_ai_paid_turn_id', COALESCE(v_previous, ''), true);
  IF v_result->>'charged' = 'false' THEN RETURN v_result; END IF;

  SELECT id INTO v_user_message_id FROM public.market_ai_messages
    WHERE paid_turn_id = v_turn_id AND role = 'user' AND session_id = p_session_id;
  SELECT id INTO v_assistant_message_id FROM public.market_ai_messages
    WHERE paid_turn_id = v_turn_id AND role = 'assistant' AND session_id = p_session_id
      AND content = p_assistant_content;
  SELECT id INTO v_usage_id FROM public.ai_credit_usage_log
    WHERE paid_turn_id = v_turn_id AND credit_type = 'market_ia'
      AND credits_used = 1 AND session_id = p_session_id AND user_id = p_actor_id;
  IF v_result->>'replayed' IS DISTINCT FROM 'true'
    AND (v_user_message_id IS NULL OR v_assistant_message_id IS NULL OR v_usage_id IS NULL)
  THEN RAISE EXCEPTION 'Paid turn missing explicit message or debit identity'; END IF;
  IF v_assistant_message_id IS NOT NULL THEN
    UPDATE public.market_ai_paid_turns SET
      user_message_id = v_user_message_id,
      assistant_message_id = v_assistant_message_id,
      usage_log_id = v_usage_id,
      receipt = receipt || jsonb_build_object(
        'user_message_id', v_user_message_id,
        'assistant_message_id', v_assistant_message_id, 'usage_log_id', v_usage_id)
    WHERE turn_id = v_turn_id AND user_id = p_actor_id AND session_id = p_session_id
      AND (assistant_message_id IS NULL OR assistant_message_id = v_assistant_message_id);
    IF NOT FOUND THEN RAISE EXCEPTION 'Paid turn message identity conflict'; END IF;
    -- The bounded session copy is a convenience; the durable turn is canonical.
    SELECT filtros INTO v_filters FROM public.market_ai_sessions
      WHERE id = p_session_id AND user_id = p_actor_id FOR UPDATE;
    UPDATE public.market_ai_sessions SET filtros = jsonb_set(
      v_filters, '{_marketAiValidationReceipts}',
      (SELECT COALESCE(jsonb_agg(
        CASE WHEN entry->>'turn_id' = v_turn_id::TEXT
          THEN entry || jsonb_build_object('user_message_id', v_user_message_id,
            'assistant_message_id', v_assistant_message_id, 'usage_log_id', v_usage_id)
          ELSE entry END ORDER BY ord), '[]'::JSONB)
       FROM jsonb_array_elements(COALESCE(v_filters->'_marketAiValidationReceipts','[]'::JSONB))
         WITH ORDINALITY AS items(entry, ord)), true)
    WHERE id = p_session_id AND user_id = p_actor_id;
  END IF;
  RETURN v_result || jsonb_build_object(
    'turn_id', v_turn_id, 'assistant_message_id', v_assistant_message_id,
    'user_message_id', v_user_message_id, 'usage_log_id', v_usage_id);
END; $$;
REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn_v6(
  UUID, UUID, UUID, TEXT, TEXT, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_market_ai_paid_turn_v6(
  UUID, UUID, UUID, TEXT, TEXT, JSONB, JSONB) TO service_role;