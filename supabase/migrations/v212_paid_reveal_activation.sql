BEGIN;

-- Provenance is internal, not a new client-controlled entitlement.
-- No existing profile, wallet, payment or consumption history is backfilled.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS reveal_credits_override_source text
  CHECK (reveal_credits_override_source IN ('free_policy','admin'));
REVOKE INSERT(reveal_credits_override_source), UPDATE(reveal_credits_override_source)
  ON public.profiles FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.mark_explicit_reveal_override()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  NEW.reveal_credits_override_source :=
    CASE WHEN NEW.reveal_credits_override IS NULL THEN NULL ELSE 'admin' END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.mark_explicit_reveal_override() FROM PUBLIC,anon,authenticated,service_role;
-- Runs before the existing free-policy trigger. UPDATE OF detects an explicit
-- zero even when its numerical value did not change.
DROP TRIGGER IF EXISTS a_mark_explicit_reveal_override ON public.profiles;
CREATE TRIGGER a_mark_explicit_reveal_override BEFORE UPDATE OF reveal_credits_override
ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.mark_explicit_reveal_override();

CREATE OR REPLACE FUNCTION public.enforce_free_reveal_override()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF lower(btrim(COALESCE(NEW.plan,'gratuito'))) IN ('','free','gratuito') THEN
    IF NEW.reveal_credits_override = 0 AND NEW.reveal_credits_override_source = 'admin' THEN
      RETURN NEW;
    END IF;
    NEW.reveal_credits_override := 0;
    NEW.reveal_credits_override_source := 'free_policy';
  ELSIF TG_OP = 'UPDATE'
    AND lower(btrim(COALESCE(OLD.plan,'gratuito'))) IN ('','free','gratuito')
    AND OLD.reveal_credits_override = 0
    AND NEW.reveal_credits_override = 0
    AND NEW.reveal_credits_override_source IS DISTINCT FROM 'admin'
  THEN
    -- A plan-only upgrade releases the old mandatory free-policy zero.
    -- Existing paid zeros and explicit overrides are never bulk-cleared.
    NEW.reveal_credits_override := NULL;
    NEW.reveal_credits_override_source := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_free_reveal_override() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.sync_paid_reveal_activation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE synced jsonb; period_value date; quota integer;
  c public.bi_reveal_credits%ROWTYPE; extras integer; remaining integer;
BEGIN
  IF lower(btrim(COALESCE(NEW.plan,'gratuito'))) IN ('','free','gratuito') THEN RETURN NEW; END IF;
  SELECT coalesce(NEW.reveal_credits_override,p.reveal_credits)
    INTO quota FROM public.plans p WHERE p.id=NEW.plan;
  IF quota IS NULL OR quota<0 THEN RAISE EXCEPTION 'Reveal catalogue quota unavailable'; END IF;
  -- Reuse the canonical billing period and its existing row-locked AI sync.
  -- Any failure rolls back profile activation and both wallet synchronizations.
  synced := public.sync_paid_plan_ai_credits(NEW.id);
  period_value := (synced->>'search_period_start')::date;
  IF period_value IS NULL THEN RAISE EXCEPTION 'Reveal billing period unavailable'; END IF;
  INSERT INTO public.bi_reveal_credits(user_id,credits_remaining,credits_total,period_start)
    VALUES(NEW.id,quota,quota,period_value) ON CONFLICT(user_id) DO NOTHING;
  SELECT * INTO STRICT c FROM public.bi_reveal_credits WHERE user_id=NEW.id FOR UPDATE;
  IF c.period_start::date>period_value THEN RAISE EXCEPTION 'Reveal period would move backwards'; END IF;
  -- Historical reveal packs can occupy the amount above the monthly quota.
  -- Preserve that legacy representation too; never manufacture a second pack.
  extras := greatest(0,least(c.credits_remaining,
    greatest(coalesce(c.one_time_credits,0),greatest(0,c.credits_remaining-c.credits_total))));
  IF c.one_time_credits_expires_at IS NOT NULL AND c.one_time_credits_expires_at<=clock_timestamp()
    THEN extras:=0;
  END IF;
  remaining := greatest(0,c.credits_remaining-greatest(coalesce(c.one_time_credits,0),
    greatest(0,c.credits_remaining-c.credits_total)));
  IF c.period_start::date<period_value THEN remaining:=quota;
  ELSE remaining:=greatest(0,quota-greatest(0,c.credits_total-remaining));
  END IF;
  UPDATE public.bi_reveal_credits SET credits_remaining=remaining+extras,credits_total=quota,
    one_time_credits=extras,
    one_time_credits_expires_at=CASE WHEN extras=0 THEN NULL ELSE c.one_time_credits_expires_at END,
    period_start=period_value,updated_at=now() WHERE user_id=NEW.id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_paid_reveal_activation() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS sync_paid_reveal_activation ON public.profiles;
CREATE TRIGGER sync_paid_reveal_activation AFTER INSERT OR UPDATE OF plan
ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.sync_paid_reveal_activation();

COMMIT;
