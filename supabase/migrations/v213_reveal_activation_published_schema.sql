BEGIN;

-- The published reveal wallet has no explicit one-time columns. Keep its
-- overflow representation; support installations with BOTH explicit columns
-- without adding columns, rewriting balances or replacing the canonical AI RPC.
CREATE OR REPLACE FUNCTION public.sync_paid_reveal_activation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE synced jsonb; period_value date; quota integer;
  c public.bi_reveal_credits%ROWTYPE; doc jsonb;
  explicit_extra integer; recorded_extra integer; expiry timestamptz;
  extras integer; remaining integer; has_metadata boolean;
BEGIN
  IF lower(btrim(COALESCE(NEW.plan,'gratuito'))) IN ('','free','gratuito') THEN RETURN NEW; END IF;
  SELECT coalesce(NEW.reveal_credits_override,p.reveal_credits)
    INTO quota FROM public.plans p WHERE p.id=NEW.plan;
  IF quota IS NULL OR quota<0 THEN RAISE EXCEPTION 'Reveal catalogue quota unavailable'; END IF;
  synced := public.sync_paid_plan_ai_credits(NEW.id);
  period_value := (synced->>'search_period_start')::date;
  IF period_value IS NULL THEN RAISE EXCEPTION 'Reveal billing period unavailable'; END IF;
  INSERT INTO public.bi_reveal_credits(user_id,credits_remaining,credits_total,period_start)
    VALUES(NEW.id,quota,quota,period_value) ON CONFLICT(user_id) DO NOTHING;
  SELECT * INTO STRICT c FROM public.bi_reveal_credits WHERE user_id=NEW.id FOR UPDATE;
  IF c.period_start::date>period_value THEN RAISE EXCEPTION 'Reveal period would move backwards'; END IF;
  doc := to_jsonb(c);
  IF (doc ? 'one_time_credits') <> (doc ? 'one_time_credits_expires_at') THEN
    RAISE EXCEPTION 'Reveal extra-credit metadata contract incomplete';
  END IF;
  has_metadata := doc ? 'one_time_credits';
  explicit_extra := greatest(0,coalesce((doc->>'one_time_credits')::integer,0));
  expiry := (doc->>'one_time_credits_expires_at')::timestamptz;
  recorded_extra := greatest(explicit_extra,greatest(0,c.credits_remaining-c.credits_total));
  extras := greatest(0,least(c.credits_remaining,recorded_extra));
  IF expiry IS NOT NULL AND expiry<=clock_timestamp() THEN extras:=0; END IF;
  remaining := greatest(0,c.credits_remaining-recorded_extra);
  IF c.period_start::date<period_value THEN remaining:=quota;
  ELSE remaining:=greatest(0,quota-greatest(0,c.credits_total-remaining));
  END IF;
  UPDATE public.bi_reveal_credits SET credits_remaining=remaining+extras,credits_total=quota,
    period_start=period_value,updated_at=now() WHERE user_id=NEW.id;
  -- This statement is planned only on schemas that actually have these fields.
  IF has_metadata THEN
    UPDATE public.bi_reveal_credits SET one_time_credits=extras,
      one_time_credits_expires_at=CASE WHEN extras=0 THEN NULL ELSE expiry END
      WHERE user_id=NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_paid_reveal_activation() FROM PUBLIC,anon,authenticated,service_role;

COMMIT;
