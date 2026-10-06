-- Free accounts have no recurring quota. Existing valid extras are retained.
-- Database guards also protect older deployed clients and monthly renewal jobs.
BEGIN;

CREATE OR REPLACE FUNCTION public.enforce_free_plan_credit_quota()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF lower(btrim(COALESCE(NEW.id, ''))) IN ('', 'free', 'gratuito') THEN
    NEW.ai_search_credits := 0;
    NEW.ia_credits := 0;
    NEW.reveal_credits := 0;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_free_plan_credit_quota() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS enforce_free_plan_credit_quota ON public.plans;
CREATE TRIGGER enforce_free_plan_credit_quota BEFORE INSERT OR UPDATE ON public.plans
FOR EACH ROW EXECUTE FUNCTION public.enforce_free_plan_credit_quota();

UPDATE public.plans SET ai_search_credits = 0, ia_credits = 0, reveal_credits = 0
WHERE lower(btrim(id)) IN ('', 'free', 'gratuito');

ALTER TABLE public.ai_search_credits ALTER COLUMN credits_remaining SET DEFAULT 0;
ALTER TABLE public.ai_search_credits ALTER COLUMN credits_total SET DEFAULT 0;
ALTER TABLE public.ai_ia_credits ALTER COLUMN credits_remaining SET DEFAULT 0;
ALTER TABLE public.ai_ia_credits ALTER COLUMN credits_total SET DEFAULT 0;

CREATE OR REPLACE FUNCTION public.enforce_free_wallet_credit_quota()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_plan TEXT;
  v_extra INTEGER;
BEGIN
  SELECT lower(btrim(COALESCE(plan, 'gratuito'))) INTO v_plan
  FROM public.profiles WHERE id = NEW.user_id;
  IF v_plan IN ('', 'free', 'gratuito') THEN
    IF TG_TABLE_NAME = 'bi_reveal_credits' THEN
      -- Reveal extras historically occupy the balance above the monthly quota.
      IF TG_OP = 'INSERT' THEN
        v_extra := GREATEST(0, NEW.credits_remaining - NEW.credits_total);
      ELSE
        v_extra := GREATEST(0, OLD.credits_remaining - OLD.credits_total);
      END IF;
    ELSE
      v_extra := CASE WHEN NEW.one_time_credits_expires_at IS NULL
        OR NEW.one_time_credits_expires_at > now()
        THEN GREATEST(0, NEW.one_time_credits) ELSE 0 END;
      NEW.one_time_credits := LEAST(v_extra, GREATEST(0, NEW.credits_remaining));
      IF NEW.one_time_credits = 0 THEN
        NEW.one_time_credits_expires_at := NULL;
      END IF;
    END IF;
    NEW.credits_total := 0;
    NEW.credits_remaining := LEAST(GREATEST(0, NEW.credits_remaining), v_extra);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_free_wallet_credit_quota() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS enforce_free_wallet_credit_quota ON public.ai_search_credits;
CREATE TRIGGER enforce_free_wallet_credit_quota BEFORE INSERT OR UPDATE ON public.ai_search_credits
FOR EACH ROW EXECUTE FUNCTION public.enforce_free_wallet_credit_quota();
DROP TRIGGER IF EXISTS enforce_free_wallet_credit_quota ON public.ai_ia_credits;
CREATE TRIGGER enforce_free_wallet_credit_quota BEFORE INSERT OR UPDATE ON public.ai_ia_credits
FOR EACH ROW EXECUTE FUNCTION public.enforce_free_wallet_credit_quota();
DROP TRIGGER IF EXISTS enforce_free_wallet_credit_quota ON public.bi_reveal_credits;
CREATE TRIGGER enforce_free_wallet_credit_quota BEFORE INSERT OR UPDATE ON public.bi_reveal_credits
FOR EACH ROW EXECUTE FUNCTION public.enforce_free_wallet_credit_quota();

CREATE OR REPLACE FUNCTION public.enforce_free_reveal_override()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF lower(btrim(COALESCE(NEW.plan, 'gratuito'))) IN ('', 'free', 'gratuito') THEN
    NEW.reveal_credits_override := 0;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_free_reveal_override() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS enforce_free_reveal_override ON public.profiles;
CREATE TRIGGER enforce_free_reveal_override BEFORE INSERT OR UPDATE OF plan, reveal_credits_override
ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.enforce_free_reveal_override();

-- Downgrades must not retain a paid monthly balance until the next renewal.
CREATE OR REPLACE FUNCTION public.clear_free_plan_monthly_balances()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF lower(btrim(COALESCE(NEW.plan, 'gratuito'))) IN ('', 'free', 'gratuito')
    AND NEW.plan IS DISTINCT FROM OLD.plan THEN
    PERFORM public.sync_paid_plan_ai_credits(NEW.id);
    UPDATE public.bi_reveal_credits SET credits_total = 0,
      credits_remaining = GREATEST(0, credits_remaining - credits_total),
      updated_at = now() WHERE user_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.clear_free_plan_monthly_balances() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS clear_free_plan_monthly_balances ON public.profiles;
CREATE TRIGGER clear_free_plan_monthly_balances AFTER UPDATE OF plan ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.clear_free_plan_monthly_balances();

-- Legacy renewal callers may still send the former free quota; ignore it.
CREATE OR REPLACE FUNCTION public.renew_free_ia_credits_for_period(
  p_user_id uuid, p_monthly_credits integer, p_period_start timestamptz
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_updated_count INTEGER;
BEGIN
  UPDATE public.ai_ia_credits SET credits_remaining = one_time_credits,
    credits_total = 0, period_start = p_period_start, updated_at = now()
  WHERE user_id = p_user_id
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_user_id
      AND lower(btrim(COALESCE(p.plan, 'gratuito'))) IN ('', 'free', 'gratuito'))
    AND to_char(period_start AT TIME ZONE 'UTC', 'YYYY-MM')
      < to_char(p_period_start AT TIME ZONE 'UTC', 'YYYY-MM');
  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  RETURN v_updated_count > 0;
END;
$$;
REVOKE ALL ON FUNCTION public.renew_free_ia_credits_for_period(uuid, integer, timestamptz)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.renew_free_ia_credits_for_period(uuid, integer, timestamptz)
TO service_role;

-- Lock profile -> canonical wallet -> mirror, matching the consumption RPC.
DO $$
DECLARE v_user uuid;
BEGIN
  FOR v_user IN SELECT id FROM public.profiles
    WHERE lower(btrim(COALESCE(plan, 'gratuito'))) IN ('', 'free', 'gratuito')
    ORDER BY id FOR UPDATE
  LOOP
    PERFORM public.sync_paid_plan_ai_credits(v_user);
  END LOOP;
END;
$$;

UPDATE public.bi_reveal_credits b SET
  credits_remaining = GREATEST(0, b.credits_remaining - b.credits_total),
  credits_total = 0, updated_at = now()
FROM public.profiles p WHERE p.id = b.user_id
  AND lower(btrim(COALESCE(p.plan, 'gratuito'))) IN ('', 'free', 'gratuito');
UPDATE public.profiles SET reveal_credits_override = 0
WHERE lower(btrim(COALESCE(plan, 'gratuito'))) IN ('', 'free', 'gratuito');

NOTIFY pgrst, 'reload schema';
COMMIT;
