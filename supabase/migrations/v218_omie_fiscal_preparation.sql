-- External Supabase. No backfill, emission, collection, or activation.
BEGIN;
CREATE TABLE public.omie_fiscal_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 batch_id uuid NOT NULL REFERENCES public.omie_finance_batches(id),
 merchant_id text NOT NULL, company_fingerprint text NOT NULL, payment_id text NOT NULL,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','processing','review','prepared')),
 attempted boolean NOT NULL DEFAULT false, order_id bigint,
 code text, lease_owner text, lease_until timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 history jsonb NOT NULL DEFAULT '[]',
 UNIQUE(merchant_id,company_fingerprint,payment_id),
 FOREIGN KEY(merchant_id,company_fingerprint,payment_id)
 REFERENCES public.omie_finance_payments(merchant_id,company_fingerprint,payment_id)
);
ALTER TABLE public.omie_fiscal_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omie_fiscal_orders FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.omie_fiscal_orders TO service_role;

CREATE FUNCTION public.omie_fiscal_enqueue() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE i jsonb; f public.omie_fiscal_orders;
BEGIN
 -- Never prepare past/manual historical batches merely by installing this migration.
 IF NEW.origin<>'automatic' OR NEW.status<>'completed' OR OLD.status='completed' THEN RETURN NEW; END IF;
 FOR i IN SELECT value FROM jsonb_array_elements(NEW.plan->'items') LOOP
  INSERT INTO public.omie_fiscal_orders(batch_id,merchant_id,company_fingerprint,payment_id,history)
  VALUES(NEW.id,NEW.plan#>>'{context,merchantId}',NEW.plan#>>'{context,companyFingerprint}',
   i#>>'{payment,paymentId}',jsonb_build_array(jsonb_build_object('action','queued','actor',NEW.approved_by,'at',now())))
  ON CONFLICT(merchant_id,company_fingerprint,payment_id) DO NOTHING RETURNING * INTO f;
  IF f.id IS NOT NULL THEN
   INSERT INTO public.artifact_queue(type,payload,idempotency_key,max_attempts,priority)
   VALUES('omieFiscalPreparation',jsonb_build_object('fiscalId',f.id),'omie-fiscal:'||f.id,5,-5)
   ON CONFLICT(idempotency_key) DO NOTHING;
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.omie_fiscal_enqueue() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER omie_fiscal_after_financial_completion AFTER UPDATE ON public.omie_finance_batches
 FOR EACH ROW EXECUTE FUNCTION public.omie_fiscal_enqueue();

CREATE FUNCTION public.omie_fiscal_step(p_id uuid,p_action text,p_owner text DEFAULT NULL,
 p_actor uuid DEFAULT NULL,p_request uuid DEFAULT NULL,p_order bigint DEFAULT NULL,p_code text DEFAULT NULL)
RETURNS public.omie_fiscal_orders LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE f public.omie_fiscal_orders; b public.omie_finance_batches; c public.omie_finance_automation;
BEGIN
 SELECT * INTO c FROM public.omie_finance_automation WHERE singleton FOR SHARE;
 SELECT * INTO f FROM public.omie_fiscal_orders WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'fiscal_not_found'; END IF;
 SELECT * INTO b FROM public.omie_finance_batches WHERE id=f.batch_id;
 IF p_code IS NOT NULL AND p_code!~'^[a-z_]{1,80}$' THEN RAISE EXCEPTION 'invalid_checkpoint'; END IF;
 IF p_action IN ('claim','attempt','recover') THEN
  IF c.mode<>'active' OR b.origin<>'automatic' OR b.status<>'completed'
    OR c.epoch IS DISTINCT FROM b.automation_epoch OR c.context IS DISTINCT FROM b.plan->'context'
    OR NOT public.omie_finance_authorized(c.activated_by,true)
    THEN RAISE EXCEPTION 'automation_inactive'; END IF;
 END IF;
 IF p_action='recover' THEN
  IF NOT public.omie_finance_authorized(p_actor,true) OR p_actor IS DISTINCT FROM b.approved_by
    THEN RAISE EXCEPTION 'access_revoked'; END IF;
  IF p_request IS NULL THEN RAISE EXCEPTION 'invalid_checkpoint'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(f.history) h WHERE h->>'request'=p_request::text) THEN RETURN f; END IF;
  IF f.status='prepared' THEN RETURN f; END IF;
  IF f.lease_until>now() THEN RAISE EXCEPTION 'batch_busy'; END IF;
  INSERT INTO public.artifact_queue(type,payload,idempotency_key,max_attempts,priority)
  VALUES('omieFiscalPreparation',jsonb_build_object('fiscalId',f.id),
   'omie-fiscal-recover:'||f.id||':'||p_request,5,-5) ON CONFLICT(idempotency_key) DO NOTHING;
  UPDATE public.omie_fiscal_orders SET status='queued',code=NULL,updated_at=now(),
   history=history||jsonb_build_array(jsonb_build_object('action','recover','actor',p_actor,'at',now(),'request',p_request))
   WHERE id=f.id RETURNING * INTO f;
  RETURN f;
 ELSIF p_action='claim' THEN
  IF f.status='prepared' OR f.lease_until>now() THEN RETURN NULL; END IF;
  IF p_owner IS NULL OR length(p_owner)>80 THEN RAISE EXCEPTION 'invalid_checkpoint'; END IF;
  UPDATE public.omie_fiscal_orders SET status='processing',lease_owner=p_owner,lease_until=now()+interval '10 minutes',
   updated_at=now() WHERE id=f.id RETURNING * INTO f;
  RETURN f;
 END IF;
 IF f.lease_owner IS DISTINCT FROM p_owner OR f.lease_until<=now() THEN RAISE EXCEPTION 'lease_lost'; END IF;
 IF p_action='attempt' THEN
  IF f.attempted THEN RAISE EXCEPTION 'fiscal_outcome_unknown'; END IF;
  UPDATE public.omie_fiscal_orders SET attempted=true WHERE id=f.id;
 ELSIF p_action='prepared' THEN
  IF p_order IS NULL OR p_order<=0 THEN RAISE EXCEPTION 'invalid_checkpoint'; END IF;
  UPDATE public.omie_fiscal_orders SET status='prepared',order_id=p_order,code=NULL,lease_owner=NULL,lease_until=NULL WHERE id=f.id;
 ELSIF p_action='review' THEN
  UPDATE public.omie_fiscal_orders SET status='review',code=p_code,lease_owner=NULL,lease_until=NULL WHERE id=f.id;
 ELSE RAISE EXCEPTION 'invalid_action';
 END IF;
 UPDATE public.omie_fiscal_orders SET updated_at=now(),history=history||jsonb_build_array(jsonb_build_object(
  'action',p_action,'actor',b.approved_by,'at',now(),'code',p_code))
 WHERE id=f.id RETURNING * INTO f;
 RETURN f;
END $$;
REVOKE ALL ON FUNCTION public.omie_fiscal_step(uuid,text,text,uuid,uuid,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_fiscal_step(uuid,text,text,uuid,uuid,bigint,text) TO service_role;
COMMIT;
