-- Shared company wallet: the owner's canonical wallet remains the sole balance.
-- Membership and entitlement checks happen inside SECURITY DEFINER functions so
-- revocation/enabling races cannot authorize a debit after the request starts.
CREATE TABLE IF NOT EXISTS public.company_ai_wallet_shares (
  company_id UUID PRIMARY KEY REFERENCES public.company_pages(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS company_ai_one_enabled_per_owner
  ON public.company_ai_wallet_shares(owner_id) WHERE enabled;
ALTER TABLE public.company_ai_wallet_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_ai_wallet_shares FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.set_company_ai_wallet_sharing(
  p_actor_id UUID, p_company_id UUID, p_enabled BOOLEAN
) RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner UUID; v_plan TEXT;
BEGIN
  SELECT owner_id INTO v_owner FROM public.company_pages WHERE id = p_company_id FOR UPDATE;
  IF NOT FOUND OR v_owner <> p_actor_id THEN RAISE EXCEPTION 'Only the company owner may change wallet sharing'; END IF;
  SELECT lower(COALESCE(plan,'')) INTO v_plan FROM public.profiles WHERE id = v_owner FOR UPDATE;
  IF p_enabled AND (v_plan IS NULL OR v_plan IN ('free','gratuito','')) THEN
    RAISE EXCEPTION 'A paid owner subscription is required to share a company wallet';
  END IF;
  IF p_enabled THEN PERFORM public.sync_paid_plan_ai_credits(v_owner); END IF;
  -- A transferred company may leave an old enabled row behind. It must never
  -- reserve the owner's one-company entitlement or remain spendable.
  UPDATE public.company_ai_wallet_shares SET enabled=FALSE, updated_at=now()
    WHERE company_id=p_company_id AND owner_id IS DISTINCT FROM v_owner AND enabled;
  INSERT INTO public.company_ai_wallet_shares(company_id,owner_id,enabled)
  VALUES (p_company_id,v_owner,p_enabled)
  ON CONFLICT (company_id) DO UPDATE SET owner_id=EXCLUDED.owner_id,
    enabled=EXCLUDED.enabled, updated_at=now();
  RETURN p_enabled;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Owner may share only one company wallet at a time';
END; $$;

CREATE OR REPLACE FUNCTION public.resolve_company_ai_wallet(p_actor_id UUID, p_company_id UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner UUID; v_enabled BOOLEAN; v_plan TEXT; v_member BOOLEAN;
BEGIN
  SELECT s.owner_id,s.enabled INTO v_owner,v_enabled FROM public.company_ai_wallet_shares s
    JOIN public.company_pages c ON c.id=s.company_id AND c.owner_id=s.owner_id
    WHERE s.company_id=p_company_id FOR UPDATE;
  IF NOT FOUND OR NOT v_enabled THEN RAISE EXCEPTION 'Company wallet is not enabled'; END IF;
  SELECT lower(COALESCE(plan,'')) INTO v_plan FROM public.profiles WHERE id=v_owner;
  IF v_plan IS NULL OR v_plan IN ('free','gratuito','') THEN RAISE EXCEPTION 'Company wallet owner is not eligible'; END IF;
  v_member := v_owner=p_actor_id OR EXISTS (
    SELECT 1 FROM public.company_page_admins a WHERE a.company_id=p_company_id AND a.user_id=p_actor_id
  );
  IF NOT v_member THEN RAISE EXCEPTION 'User is not an active company member'; END IF;
  RETURN v_owner;
END; $$;

CREATE OR REPLACE FUNCTION public.list_company_ai_wallets(p_actor_id UUID)
RETURNS TABLE(company_id UUID, company_name TEXT, owner_id UUID, credits_remaining INT,
  credits_total INT, enabled BOOLEAN, is_owner BOOLEAN, can_spend BOOLEAN)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id, c.name, c.owner_id,
    CASE WHEN c.owner_id=p_actor_id OR COALESCE(s.enabled,FALSE) THEN COALESCE(w.credits_remaining,0) ELSE 0 END,
    CASE WHEN c.owner_id=p_actor_id OR COALESCE(s.enabled,FALSE) THEN COALESCE(w.credits_total,0) ELSE 0 END,
    COALESCE(s.enabled,FALSE), (c.owner_id=p_actor_id),
    (COALESCE(s.enabled,FALSE) AND (c.owner_id=p_actor_id OR EXISTS
      (SELECT 1 FROM public.company_page_admins a WHERE a.company_id=c.id AND a.user_id=p_actor_id)))
  FROM public.company_pages c
  LEFT JOIN public.company_ai_wallet_shares s
    ON s.company_id=c.id AND s.owner_id=c.owner_id
  LEFT JOIN public.ai_search_credits w ON w.user_id=c.owner_id
  WHERE c.owner_id=p_actor_id OR EXISTS
    (SELECT 1 FROM public.company_page_admins a WHERE a.company_id=c.id AND a.user_id=p_actor_id);
$$;

CREATE OR REPLACE FUNCTION public.consume_company_ai_search_credit(p_actor_id UUID, p_company_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner UUID; v_result JSONB;
BEGIN
  v_owner := public.resolve_company_ai_wallet(p_actor_id,p_company_id);
  PERFORM public.sync_paid_plan_ai_credits(v_owner);
  UPDATE public.ai_search_credits SET credits_remaining=credits_remaining-1,
    one_time_credits=LEAST(one_time_credits,credits_remaining-1),
    one_time_credits_expires_at=CASE WHEN LEAST(one_time_credits,credits_remaining-1)>0
      THEN one_time_credits_expires_at ELSE NULL END, updated_at=now()
    WHERE user_id=v_owner AND credits_remaining>0
    RETURNING jsonb_build_object('credits_remaining',credits_remaining,'credits_total',credits_total) INTO v_result;
  IF v_result IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.ai_credit_usage_log(user_id,credit_type,credits_used)
    VALUES (p_actor_id,'ai_search',1);
  RETURN v_result;
END; $$;

-- v5 preserves v4's validation, durable receipt and idempotency contract while
-- carrying actor identity separately from the debit owner. Deployments should
-- replace the v4 debit owner only after resolving this function's transaction lock.
CREATE OR REPLACE FUNCTION public.commit_market_ai_paid_turn_v5(
  p_actor_id UUID, p_company_id UUID, p_session_id UUID, p_user_content TEXT,
  p_assistant_content TEXT, p_execution_plan JSONB, p_receipt JSONB
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_owner UUID := p_actor_id; v_remaining INT; v_total INT; v_first BOOLEAN;
  v_session public.market_ai_sessions%ROWTYPE; v_turn public.market_ai_paid_turns%ROWTYPE;
  v_pending JSONB; v_filters JSONB; v_receipts JSONB; v_plans JSONB;
BEGIN
  IF p_company_id IS NOT NULL THEN
    BEGIN
      v_owner := public.resolve_company_ai_wallet(p_actor_id,p_company_id);
    EXCEPTION WHEN OTHERS THEN
      -- A revoked member may replay only the exact durable turn they already
      -- committed. Session ownership and all receipt fields are still checked
      -- below; a new turn never reaches this path.
      SELECT (receipt->>'_wallet_owner_id')::UUID INTO v_owner
        FROM public.market_ai_paid_turns
        WHERE turn_id=(p_receipt->>'turn_id')::UUID
          AND user_id=p_actor_id AND session_id=p_session_id
          AND receipt->>'_wallet_company_id'=p_company_id::TEXT;
      IF NOT FOUND THEN RAISE; END IF;
      IF v_owner IS NULL THEN RAISE EXCEPTION 'Stored wallet identity is invalid'; END IF;
    END;
  END IF;
  IF p_session_id IS NULL OR jsonb_typeof(p_execution_plan) IS DISTINCT FROM 'object'
    OR COALESCE(p_execution_plan->>'plan_hash','')='' OR COALESCE(p_execution_plan->>'canonical_payload','')=''
    OR encode(extensions.digest(convert_to(p_execution_plan->>'canonical_payload','UTF8'),'sha256'),'hex') <> p_execution_plan->>'plan_hash'
    OR (p_execution_plan->>'canonical_payload')::JSONB <> p_execution_plan-'plan_hash'-'canonical_payload'
    OR COALESCE((p_execution_plan->>'version')::INT,0)<>1
    OR COALESCE(p_execution_plan->>'table_name','')=''
    OR jsonb_typeof(p_execution_plan->'execution') IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_execution_plan#>'{execution,required_blocks}') IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_execution_plan#>'{execution,required_blocks}')=0
  THEN RAISE EXCEPTION 'A valid immutable Market AI execution plan is required'; END IF;
  IF jsonb_typeof(p_receipt) IS DISTINCT FROM 'object' OR COALESCE(p_receipt->>'turn_id','')=''
    OR p_receipt->>'turn_id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    OR COALESCE((p_receipt->>'pre_ok')::BOOLEAN,FALSE) IS DISTINCT FROM TRUE
    OR COALESCE((p_receipt->>'post_ok')::BOOLEAN,FALSE) IS DISTINCT FROM TRUE
    OR COALESCE((p_receipt->>'charged')::BOOLEAN,FALSE) IS DISTINCT FROM TRUE
    OR COALESCE((p_receipt->>'plan_version')::INT,0)<>COALESCE((p_execution_plan->>'version')::INT,0)
    OR p_receipt->>'plan_hash'<>p_execution_plan->>'plan_hash'
    OR p_receipt->>'table_name'<>p_execution_plan->>'table_name'
    OR p_receipt->>'question'<>p_user_content
    OR p_execution_plan->>'question'<>p_user_content
    OR p_receipt->>'answer_hash'<>encode(extensions.digest(convert_to(p_assistant_content,'UTF8'),'sha256'),'hex')
    OR COALESCE((p_receipt#>>'{evidence,used_tools}')::BOOLEAN,FALSE) IS DISTINCT FROM TRUE
    OR COALESCE((p_receipt#>>'{evidence,tool_returned_data}')::BOOLEAN,FALSE) IS DISTINCT FROM TRUE
    OR jsonb_typeof(p_receipt#>'{evidence,executed_blocks}') IS DISTINCT FROM 'array'
    OR p_receipt#>'{evidence,executed_blocks}' <> p_execution_plan#>'{execution,required_blocks}'
  THEN RAISE EXCEPTION 'An approved receipt matching the execution plan is required'; END IF;
  SELECT * INTO v_session FROM public.market_ai_sessions WHERE id=p_session_id AND user_id=p_actor_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Market AI session does not belong to actor'; END IF;
  v_filters := COALESCE(v_session.filtros,'{}'::JSONB);
  v_pending := v_filters -> '_pendingMarketIntentConfirmation';
  IF COALESCE(p_receipt->>'confirmation_plan_hash','') <> '' THEN
    IF v_pending IS NULL OR v_pending->>'plan_hash' <> p_receipt->>'confirmation_plan_hash'
      OR p_receipt->>'confirmation_plan_hash' <> p_execution_plan->>'plan_hash'
      OR v_pending->>'turn_id' <> p_receipt->>'turn_id'
    THEN RAISE EXCEPTION 'Confirmed Market AI plan no longer matches the executed plan'; END IF;
    v_filters := v_filters - '_pendingMarketIntentConfirmation';
  ELSIF v_pending IS NOT NULL THEN
    RAISE EXCEPTION 'A pending Market AI plan must be confirmed before execution';
  END IF;
  SELECT * INTO v_turn FROM public.market_ai_paid_turns WHERE turn_id=(p_receipt->>'turn_id')::UUID;
  IF FOUND THEN
    IF v_turn.user_id<>p_actor_id OR v_turn.session_id<>p_session_id OR v_turn.plan_hash<>p_execution_plan->>'plan_hash'
      OR v_turn.execution_plan<>p_execution_plan OR v_turn.receipt->>'answer_hash'<>p_receipt->>'answer_hash'
      OR v_turn.receipt->'evidence'<>p_receipt->'evidence'
      OR v_turn.receipt->>'_wallet_owner_id'<>v_owner::TEXT
      OR v_turn.receipt->>'_wallet_company_id'<>COALESCE(p_company_id::TEXT,'')
    THEN RAISE EXCEPTION 'Market AI turn_id was already used for another paid turn'; END IF;
    SELECT credits_remaining,credits_total INTO v_remaining,v_total FROM public.ai_search_credits WHERE user_id=v_owner;
    RETURN jsonb_build_object('replayed',true,'answer_content',v_turn.answer_content,
      'credits_remaining',coalesce(v_remaining,0),'credits_total',coalesce(v_total,0));
  END IF;
  IF EXISTS (SELECT 1 FROM public.market_ai_paid_turns WHERE turn_id=(p_receipt->>'turn_id')::UUID)
    THEN RAISE EXCEPTION 'Market AI turn_id was already used for another paid turn'; END IF;
  PERFORM public.sync_paid_plan_ai_credits(v_owner);
  UPDATE public.ai_search_credits SET credits_remaining=credits_remaining-1,
    one_time_credits=LEAST(one_time_credits,credits_remaining-1),
    one_time_credits_expires_at=CASE WHEN LEAST(one_time_credits,credits_remaining-1)>0 THEN one_time_credits_expires_at ELSE NULL END,
    updated_at=now() WHERE user_id=v_owner AND credits_remaining>0
    RETURNING credits_remaining,credits_total INTO v_remaining,v_total;
  IF v_remaining IS NULL THEN
    RETURN jsonb_build_object('charged',false,'credits_remaining',0,'credits_total',
      COALESCE((SELECT credits_total FROM public.ai_search_credits WHERE user_id=v_owner),0));
  END IF;
  UPDATE public.ai_ia_credits SET credits_remaining=s.credits_remaining,credits_total=s.credits_total,
    one_time_credits=s.one_time_credits,one_time_credits_expires_at=s.one_time_credits_expires_at,updated_at=now()
    FROM public.ai_search_credits s WHERE s.user_id=v_owner AND ai_ia_credits.user_id=v_owner;
  SELECT NOT EXISTS(SELECT 1 FROM public.market_ai_messages WHERE session_id=p_session_id) INTO v_first;
  p_receipt := jsonb_set(jsonb_set(p_receipt,'{_wallet_owner_id}',to_jsonb(v_owner),true),
    '{_wallet_company_id}',to_jsonb(COALESCE(p_company_id::TEXT,'')),true);
  INSERT INTO public.market_ai_paid_turns(turn_id,user_id,session_id,plan_hash,execution_plan,receipt,answer_content)
    VALUES((p_receipt->>'turn_id')::UUID,p_actor_id,p_session_id,p_execution_plan->>'plan_hash',p_execution_plan,p_receipt,p_assistant_content);
  INSERT INTO public.ai_credit_usage_log(user_id,credit_type,credits_used,session_id,paid_turn_id)
    VALUES(p_actor_id,'market_ia',1,p_session_id,(p_receipt->>'turn_id')::UUID);
  INSERT INTO public.market_ai_messages(session_id,role,content) VALUES(p_session_id,'user',p_user_content),(p_session_id,'assistant',p_assistant_content);
  SELECT COALESCE(jsonb_agg(entry ORDER BY ordinality),'[]'::JSONB) INTO v_receipts FROM (
    SELECT entry,ordinality FROM jsonb_array_elements(COALESCE(v_filters->'_marketAiValidationReceipts','[]'::JSONB)
      || jsonb_build_array(p_receipt)) WITH ORDINALITY AS x(entry,ordinality)
    ORDER BY ordinality DESC LIMIT 200) q;
  SELECT COALESCE(jsonb_agg(entry ORDER BY ordinality),'[]'::JSONB) INTO v_plans FROM (
    SELECT entry,ordinality FROM jsonb_array_elements(COALESCE(v_filters->'_marketAiExecutionPlans','[]'::JSONB)
      || jsonb_build_array(p_execution_plan)) WITH ORDINALITY AS x(entry,ordinality)
    ORDER BY ordinality DESC LIMIT 200) q;
  v_filters := jsonb_set(v_filters,'{_marketAiValidationReceipts}',v_receipts,true);
  v_filters := jsonb_set(v_filters,'{_marketAiExecutionPlans}',v_plans,true);
  v_filters := jsonb_set(v_filters,'{_lastMarketAiExecutionPlan}',p_execution_plan,true);
  IF p_execution_plan->'intent' IS NOT NULL AND p_execution_plan->'intent' <> 'null'::JSONB
    THEN v_filters := jsonb_set(v_filters,'{_validatedRankingIntent}',p_execution_plan->'intent',true); END IF;
  UPDATE public.market_ai_sessions SET filtros=v_filters,updated_at=now(),title=CASE WHEN v_first THEN CASE WHEN length(p_user_content)>80 THEN left(p_user_content,77)||'…' ELSE btrim(p_user_content) END ELSE title END WHERE id=p_session_id;
  RETURN jsonb_build_object('charged',true,'replayed',false,'answer_content',p_assistant_content,'credits_remaining',v_remaining,'credits_total',v_total);
END; $$;

REVOKE ALL ON FUNCTION public.set_company_ai_wallet_sharing(UUID,UUID,BOOLEAN),
  public.resolve_company_ai_wallet(UUID,UUID), public.list_company_ai_wallets(UUID),
  public.consume_company_ai_search_credit(UUID,UUID),
  public.commit_market_ai_paid_turn_v5(UUID,UUID,UUID,TEXT,TEXT,JSONB,JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_company_ai_wallet_sharing(UUID,UUID,BOOLEAN),
  public.resolve_company_ai_wallet(UUID,UUID), public.list_company_ai_wallets(UUID),
  public.consume_company_ai_search_credit(UUID,UUID),
  public.commit_market_ai_paid_turn_v5(UUID,UUID,UUID,TEXT,TEXT,JSONB,JSONB) TO service_role;