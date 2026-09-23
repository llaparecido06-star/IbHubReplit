-- Keep company-wallet authorization locked through the debit/paid-turn commit.
-- Lock order for company-backed spends and wallet toggles is:
--   company_pages -> company_ai_wallet_shares -> owner profiles
--   -> member row (spends only) -> canonical AI wallet.
-- Transfer uses the first two locks too, so it serializes with a spend.

-- The canonical cp_update RLS policy intentionally lets editors change
-- company_pages, but the historical table-wide UPDATE grant also let any
-- authorized editor change owner_id without using the authenticated transfer
-- function. Preserve ordinary page edits while removing that bypass.
REVOKE UPDATE ON TABLE public.company_pages
  FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_all_columns TEXT;
  v_editable_columns TEXT;
BEGIN
  SELECT
    string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum),
    string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum)
      FILTER (WHERE a.attname <> 'owner_id')
  INTO v_all_columns, v_editable_columns
  FROM pg_attribute a
  WHERE a.attrelid = 'public.company_pages'::regclass
    AND a.attnum > 0
    AND NOT a.attisdropped;

  IF v_all_columns IS NULL OR v_editable_columns IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM pg_attribute
       WHERE attrelid = 'public.company_pages'::regclass
         AND attname = 'owner_id'
         AND attnum > 0
         AND NOT attisdropped
     ) THEN
    RAISE EXCEPTION 'company_pages must contain owner_id and editable columns';
  END IF;

  -- REVOKE table-level UPDATE does not remove column-level grants. Clear all
  -- previous column grants for client roles before granting the safe set.
  EXECUTE format(
    'REVOKE UPDATE (%s) ON TABLE public.company_pages FROM PUBLIC, anon, authenticated',
    v_all_columns
  );
  EXECUTE format(
    'GRANT UPDATE (%s) ON TABLE public.company_pages TO authenticated',
    v_editable_columns
  );
END;
$$;

ALTER TABLE public.ai_credit_usage_log
  ADD COLUMN IF NOT EXISTS wallet_owner_id UUID,
  ADD COLUMN IF NOT EXISTS company_id UUID;

CREATE INDEX IF NOT EXISTS ai_credit_usage_log_wallet_owner_idx
  ON public.ai_credit_usage_log (wallet_owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_credit_usage_log_company_idx
  ON public.ai_credit_usage_log (company_id, created_at DESC)
  WHERE company_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_company_ai_wallet_sharing(
  p_actor_id UUID, p_company_id UUID, p_enabled BOOLEAN
) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_owner UUID;
  v_plan TEXT;
BEGIN
  -- Lock company first, matching resolve and ownership transfer.
  SELECT owner_id INTO v_owner
  FROM public.company_pages
  WHERE id = p_company_id
  FOR UPDATE;
  IF NOT FOUND OR v_owner IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'Only the company owner may change wallet sharing';
  END IF;

  -- Lock the existing share before the owner's profile and canonical wallet.
  PERFORM 1
  FROM public.company_ai_wallet_shares
  WHERE company_id = p_company_id
  FOR UPDATE;

  SELECT lower(COALESCE(plan, '')) INTO v_plan
  FROM public.profiles
  WHERE id = v_owner
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Company wallet owner profile was not found';
  END IF;
  IF p_enabled AND v_plan IN ('free', 'gratuito', '') THEN
    RAISE EXCEPTION 'A paid owner subscription is required to share a company wallet';
  END IF;

  IF p_enabled THEN
    PERFORM public.sync_paid_plan_ai_credits(v_owner);
  END IF;

  -- A stale row from an earlier owner of this same page must not remain enabled.
  UPDATE public.company_ai_wallet_shares
  SET enabled = FALSE, updated_at = now()
  WHERE company_id = p_company_id
    AND owner_id IS DISTINCT FROM v_owner
    AND enabled;

  INSERT INTO public.company_ai_wallet_shares(company_id, owner_id, enabled)
  VALUES (p_company_id, v_owner, p_enabled)
  ON CONFLICT (company_id) DO UPDATE
    SET owner_id = EXCLUDED.owner_id,
        enabled = EXCLUDED.enabled,
        updated_at = now();
  RETURN p_enabled;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Owner may share only one company wallet at a time';
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_company_ai_wallet(
  p_actor_id UUID, p_company_id UUID
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_owner UUID;
  v_share_owner UUID;
  v_enabled BOOLEAN;
  v_plan TEXT;
BEGIN
  -- Lock the canonical company row first. Transfers use the same lock.
  SELECT owner_id INTO v_owner
  FROM public.company_pages
  WHERE id = p_company_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Company wallet is not enabled';
  END IF;

  SELECT owner_id, enabled INTO v_share_owner, v_enabled
  FROM public.company_ai_wallet_shares
  WHERE company_id = p_company_id
  FOR UPDATE;
  IF NOT FOUND OR v_share_owner IS DISTINCT FROM v_owner OR NOT v_enabled THEN
    RAISE EXCEPTION 'Company wallet is not enabled';
  END IF;

  -- This lock prevents a downgrade from committing before the debit transaction.
  SELECT lower(COALESCE(plan, '')) INTO v_plan
  FROM public.profiles
  WHERE id = v_owner
  FOR UPDATE;
  IF NOT FOUND OR v_plan IN ('free', 'gratuito', '') THEN
    RAISE EXCEPTION 'Company wallet owner is not eligible';
  END IF;

  IF v_owner IS DISTINCT FROM p_actor_id THEN
    -- FOR SHARE blocks a concurrent membership delete/update until this
    -- transaction finishes. If revocation committed first, no row is found.
    PERFORM 1
    FROM public.company_page_admins
    WHERE company_id = p_company_id
      AND user_id = p_actor_id
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'User is not an active company member';
    END IF;
  END IF;

  RETURN v_owner;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_company_ai_wallets(p_actor_id UUID)
RETURNS TABLE(
  company_id UUID,
  company_name TEXT,
  owner_id UUID,
  credits_remaining INT,
  credits_total INT,
  enabled BOOLEAN,
  is_owner BOOLEAN,
  can_spend BOOLEAN
)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT
    c.id,
    c.name,
    c.owner_id,
    CASE WHEN c.owner_id = p_actor_id OR COALESCE(s.enabled, FALSE)
      THEN COALESCE(w.credits_remaining, 0) ELSE 0 END,
    CASE WHEN c.owner_id = p_actor_id OR COALESCE(s.enabled, FALSE)
      THEN COALESCE(w.credits_total, 0) ELSE 0 END,
    COALESCE(s.enabled, FALSE),
    (c.owner_id = p_actor_id),
    (
      COALESCE(s.enabled, FALSE)
      AND lower(COALESCE(owner_profile.plan, '')) NOT IN ('free', 'gratuito', '')
      AND (c.owner_id = p_actor_id OR EXISTS (
        SELECT 1
        FROM public.company_page_admins a
        WHERE a.company_id = c.id
          AND a.user_id = p_actor_id
      ))
    )
  FROM public.company_pages c
  LEFT JOIN public.company_ai_wallet_shares s
    ON s.company_id = c.id
   AND s.owner_id = c.owner_id
  LEFT JOIN public.ai_search_credits w
    ON w.user_id = c.owner_id
  LEFT JOIN public.profiles owner_profile
    ON owner_profile.id = c.owner_id
  WHERE c.owner_id = p_actor_id
     OR EXISTS (
       SELECT 1
       FROM public.company_page_admins a
       WHERE a.company_id = c.id
         AND a.user_id = p_actor_id
     );
$$;

CREATE OR REPLACE FUNCTION public.consume_company_ai_search_credit(
  p_actor_id UUID, p_company_id UUID
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_owner UUID;
  v_result JSONB;
BEGIN
  v_owner := public.resolve_company_ai_wallet(p_actor_id, p_company_id);
  PERFORM public.sync_paid_plan_ai_credits(v_owner);

  UPDATE public.ai_search_credits
  SET credits_remaining = credits_remaining - 1,
      one_time_credits = LEAST(one_time_credits, credits_remaining - 1),
      one_time_credits_expires_at = CASE
        WHEN LEAST(one_time_credits, credits_remaining - 1) > 0
          THEN one_time_credits_expires_at ELSE NULL END,
      updated_at = now()
  WHERE user_id = v_owner
    AND credits_remaining > 0
  RETURNING jsonb_build_object(
    'credits_remaining', credits_remaining,
    'credits_total', credits_total
  ) INTO v_result;

  IF v_result IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.ai_credit_usage_log(
    user_id, credit_type, credits_used, wallet_owner_id, company_id
  )
  VALUES (p_actor_id, 'ai_search', 1, v_owner, p_company_id);
  RETURN v_result;
END;
$$;

-- Replacing SECURITY DEFINER functions must not broaden inherited/default ACLs.
REVOKE ALL ON FUNCTION public.set_company_ai_wallet_sharing(UUID, UUID, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_company_ai_wallet_sharing(UUID, UUID, BOOLEAN)
  TO service_role;
REVOKE ALL ON FUNCTION public.resolve_company_ai_wallet(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_company_ai_wallet(UUID, UUID)
  TO service_role;
REVOKE ALL ON FUNCTION public.list_company_ai_wallets(UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_company_ai_wallets(UUID)
  TO service_role;
REVOKE ALL ON FUNCTION public.consume_company_ai_search_credit(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_company_ai_search_credit(UUID, UUID)
  TO service_role;

-- Keep v187's complete immutable-plan validation and idempotent paid-turn
-- implementation, but force authorization locks to be acquired before it runs.
-- Then attach the resolved wallet identity to its single actor-attributed log.
ALTER FUNCTION public.commit_market_ai_paid_turn_v5(
  UUID, UUID, UUID, TEXT, TEXT, JSONB, JSONB
) RENAME TO commit_market_ai_paid_turn_v5_unlocked;

REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn_v5_unlocked(
  UUID, UUID, UUID, TEXT, TEXT, JSONB, JSONB
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.commit_market_ai_paid_turn_v5(
  p_actor_id UUID,
  p_company_id UUID,
  p_session_id UUID,
  p_user_content TEXT,
  p_assistant_content TEXT,
  p_execution_plan JSONB,
  p_receipt JSONB
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_result JSONB;
  v_turn_id UUID;
BEGIN
  IF p_company_id IS NOT NULL THEN
    -- Keep an authorization failure eligible for v187's exact durable replay
    -- path; the unlocked implementation revalidates all replay identity fields.
    BEGIN
      PERFORM public.resolve_company_ai_wallet(p_actor_id, p_company_id);
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  v_result := public.commit_market_ai_paid_turn_v5_unlocked(
    p_actor_id, p_company_id, p_session_id, p_user_content,
    p_assistant_content, p_execution_plan, p_receipt
  );

  -- Read wallet identity from the committed durable receipt, not client input.
  -- This also repairs metadata for an exact replay without adding a second log.
  BEGIN
    v_turn_id := (p_receipt->>'turn_id')::UUID;
    UPDATE public.ai_credit_usage_log l
    SET wallet_owner_id = NULLIF(t.receipt->>'_wallet_owner_id', '')::UUID,
        company_id = NULLIF(t.receipt->>'_wallet_company_id', '')::UUID
    FROM public.market_ai_paid_turns t
    WHERE t.turn_id = v_turn_id
      AND t.user_id = p_actor_id
      AND t.session_id = p_session_id
      AND l.paid_turn_id = t.turn_id
      AND l.user_id = p_actor_id;
  EXCEPTION WHEN invalid_text_representation THEN
    -- The inner function performs the authoritative receipt validation and
    -- returns before this point only for a valid durable turn.
    RAISE;
  END;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn_v5(
  UUID, UUID, UUID, TEXT, TEXT, JSONB, JSONB
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_market_ai_paid_turn_v5(
  UUID, UUID, UUID, TEXT, TEXT, JSONB, JSONB
) TO service_role;

-- The historical v64 implementation trusts caller-supplied p_old_owner and
-- references a nonexistent company_page_id column. Transfer is authenticated
-- against auth.uid(), and uses the canonical company_id schema.
CREATE OR REPLACE FUNCTION public.transfer_company_ownership(
  p_page_id UUID, p_new_owner UUID, p_old_owner UUID
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_current_owner UUID;
BEGIN
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Autenticação obrigatória');
  END IF;

  SELECT owner_id INTO v_current_owner
  FROM public.company_pages
  WHERE id = p_page_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Página não encontrada');
  END IF;
  IF v_current_owner IS DISTINCT FROM v_actor
     OR p_old_owner IS DISTINCT FROM v_actor THEN
    RETURN jsonb_build_object(
      'ok', FALSE, 'error', 'Apenas o proprietário autenticado pode transferir a propriedade'
    );
  END IF;
  IF p_new_owner IS NULL OR p_new_owner = v_current_owner THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Novo proprietário inválido');
  END IF;

  -- Match the debit/toggle lock order and disable sharing atomically on transfer.
  PERFORM 1
  FROM public.company_ai_wallet_shares
  WHERE company_id = p_page_id
  FOR UPDATE;

  PERFORM 1
  FROM public.profiles
  WHERE id = p_new_owner
  FOR SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Novo proprietário não encontrado');
  END IF;

  UPDATE public.company_pages
  SET owner_id = p_new_owner
  WHERE id = p_page_id;

  UPDATE public.company_ai_wallet_shares
  SET owner_id = p_new_owner, enabled = FALSE, updated_at = now()
  WHERE company_id = p_page_id;

  DELETE FROM public.company_page_admins
  WHERE company_id = p_page_id
    AND user_id = p_new_owner;

  INSERT INTO public.company_page_admins(company_id, user_id, role)
  VALUES (p_page_id, v_current_owner, 'editor')
  ON CONFLICT (company_id, user_id) DO UPDATE
    SET role = 'editor';

  RETURN jsonb_build_object('ok', TRUE);
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_company_ownership(UUID, UUID, UUID)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.transfer_company_ownership(UUID, UUID, UUID)
  TO authenticated;