-- Additive external Supabase migration. Installs OFF; does not import or activate.
BEGIN;
ALTER TABLE public.omie_finance_batches
 ADD COLUMN origin text NOT NULL DEFAULT 'historical' CHECK(origin IN ('historical','automatic')),
 ADD COLUMN automation_epoch uuid;
CREATE TABLE public.omie_finance_automation (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 mode text NOT NULL DEFAULT 'off' CHECK(mode IN ('off','active','paused')),
 cutoff timestamptz, epoch uuid, activated_by uuid REFERENCES public.profiles(id),
 context jsonb, preview_id uuid, webhook jsonb, history jsonb NOT NULL DEFAULT '[]'
);
INSERT INTO public.omie_finance_automation(singleton) VALUES(true);
CREATE TABLE public.omie_finance_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider_event_id text NOT NULL UNIQUE,
 event_type text NOT NULL, event_created timestamptz NOT NULL, object_id text NOT NULL,
 epoch uuid NOT NULL, payment_id text, batch_id uuid REFERENCES public.omie_finance_batches(id),
 status text NOT NULL CHECK(status IN ('queued','held','processing','retry','review','completed','dead','historical')),
 code text, history jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.omie_finance_automation ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omie_finance_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omie_finance_automation,public.omie_finance_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.omie_finance_automation,public.omie_finance_events TO service_role;
CREATE INDEX omie_finance_events_batch_idx ON public.omie_finance_events(batch_id);

CREATE FUNCTION public.omie_automation_configure(p_actor uuid,p_request uuid,p_action text,p_context jsonb DEFAULT NULL,p_preview uuid DEFAULT NULL,p_webhook jsonb DEFAULT NULL)
RETURNS public.omie_finance_automation LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE c public.omie_finance_automation;
BEGIN
 IF NOT public.omie_finance_authorized(p_actor,true) THEN RAISE EXCEPTION 'access_revoked'; END IF;
 SELECT * INTO c FROM public.omie_finance_automation WHERE singleton FOR UPDATE;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(c.history) h WHERE h->>'request'=p_request::text) THEN
   IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(c.history) h WHERE h->>'request'=p_request::text AND h->>'action'=p_action)
     THEN RAISE EXCEPTION 'request_conflict'; END IF;
   RETURN c;
 END IF;
 IF p_action='pause' THEN
   IF c.mode<>'active' THEN RAISE EXCEPTION 'automation_state_changed'; END IF;
   UPDATE public.omie_finance_automation SET mode='paused' WHERE singleton;
 ELSIF p_action IN ('activate','resume') THEN
   IF p_context IS NULL OR p_preview IS NULL OR p_context->>'merchantId' IS NULL
     OR p_context->>'companyFingerprint' !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'configuration_changed'; END IF;
   IF p_webhook IS NULL OR p_webhook->>'endpointId' IS NULL OR p_webhook->>'urlFingerprint' !~ '^[a-f0-9]{64}$'
     THEN RAISE EXCEPTION 'webhook_configuration_requires_review'; END IF;
   IF p_action='activate' THEN
     IF c.mode<>'off' THEN RAISE EXCEPTION 'automation_state_changed'; END IF;
     -- Round up: a payment from before activation can never enter through second precision.
     UPDATE public.omie_finance_automation SET cutoff=date_trunc('second',clock_timestamp())+interval '1 second',
       epoch=gen_random_uuid(),mode='active',activated_by=p_actor,context=p_context,preview_id=p_preview,webhook=p_webhook WHERE singleton;
   ELSE
     IF c.mode<>'paused' OR c.context IS DISTINCT FROM p_context OR c.webhook IS DISTINCT FROM p_webhook THEN RAISE EXCEPTION 'configuration_changed'; END IF;
     UPDATE public.omie_finance_automation SET mode='active',activated_by=p_actor,preview_id=p_preview WHERE singleton;
   END IF;
 ELSE RAISE EXCEPTION 'invalid_action';
 END IF;
 UPDATE public.omie_finance_automation SET history=history||jsonb_build_array(jsonb_build_object(
   'actor',p_actor,'action',p_action,'at',now(),'request',p_request)) WHERE singleton RETURNING * INTO c;
 RETURN c;
END $$;
REVOKE ALL ON FUNCTION public.omie_automation_configure(uuid,uuid,text,jsonb,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_automation_configure(uuid,uuid,text,jsonb,uuid,jsonb) TO service_role;

CREATE FUNCTION public.omie_automation_capture(p_merchant text,p_event text,p_type text,p_created timestamptz,p_object text)
RETURNS public.omie_finance_events LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE c public.omie_finance_automation; e public.omie_finance_events;
BEGIN
 SELECT * INTO c FROM public.omie_finance_automation WHERE singleton FOR SHARE;
 IF c.mode='off' OR c.context->>'merchantId' IS DISTINCT FROM p_merchant OR p_created<c.cutoff THEN RETURN NULL; END IF;
 IF p_event !~ '^evt_[a-zA-Z0-9]+$' OR p_object !~ '^(ch|in|cs|dp)_[a-zA-Z0-9_]+$'
   OR p_type NOT IN ('invoice.paid','checkout.session.completed','checkout.session.async_payment_succeeded',
    'charge.succeeded','charge.refunded','charge.dispute.created','charge.dispute.updated')
   OR p_created IS NULL OR p_created>now()+interval '5 minutes' THEN RAISE EXCEPTION 'invalid_event'; END IF;
 INSERT INTO public.omie_finance_events(provider_event_id,event_type,event_created,object_id,epoch,status,history)
 VALUES(p_event,p_type,p_created,p_object,c.epoch,CASE WHEN c.mode='active' THEN 'queued' ELSE 'held' END,
   jsonb_build_array(jsonb_build_object('action','authenticated_event_received','at',now())))
 ON CONFLICT(provider_event_id) DO NOTHING RETURNING * INTO e;
 IF NOT FOUND THEN SELECT * INTO e FROM public.omie_finance_events WHERE provider_event_id=p_event; RETURN e; END IF;
 IF c.mode='active' THEN
   INSERT INTO public.artifact_queue(type,payload,idempotency_key,max_attempts,priority)
   VALUES('omieNewSaleFinance',jsonb_build_object('eventId',e.id),'omie-auto:'||e.id,5,-5)
   ON CONFLICT(idempotency_key) DO NOTHING;
 END IF;
 RETURN e;
END $$;
REVOKE ALL ON FUNCTION public.omie_automation_capture(text,text,text,timestamptz,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_automation_capture(text,text,text,timestamptz,text) TO service_role;

-- Keep the historical reservation/outbox transaction; automatic cases use their own outbox.
CREATE OR REPLACE FUNCTION public.omie_finance_approve(p_actor uuid,p_batch uuid,p_fingerprint text)
RETURNS public.omie_finance_batches LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE b public.omie_finance_batches; i jsonb;
BEGIN
 IF NOT public.omie_finance_authorized(p_actor,true) THEN RAISE EXCEPTION 'access_revoked'; END IF;
 SELECT * INTO b FROM public.omie_finance_batches WHERE id=p_batch FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'batch_not_found'; END IF;
 IF b.fingerprint<>p_fingerprint THEN RAISE EXCEPTION 'preview_changed'; END IF;
 IF b.status<>'draft' THEN
   IF b.approved_by=p_actor THEN RETURN b; END IF;
   RAISE EXCEPTION 'already_approved_by_other_actor';
 END IF;
 IF b.expires_at<=now() THEN RAISE EXCEPTION 'fresh_preview_required'; END IF;
 FOR i IN SELECT value FROM jsonb_array_elements(b.plan->'items') LOOP
   INSERT INTO public.omie_finance_payments(merchant_id,company_fingerprint,payment_id,batch_id,title_id)
   VALUES(b.plan#>>'{context,merchantId}',b.plan#>>'{context,companyFingerprint}',i#>>'{payment,paymentId}',b.id,
     NULLIF(i->>'omieTitleId','')::bigint);
 END LOOP;
 UPDATE public.omie_finance_batches SET status='approved',approved_by=p_actor,approved_at=now(),
   events=events||jsonb_build_array(jsonb_build_object('actor',p_actor,'action','batch_approved','at',now()))
   WHERE id=b.id RETURNING * INTO b;
 IF b.origin='historical' THEN
   INSERT INTO public.artifact_queue(type,payload,idempotency_key,max_attempts,priority)
   VALUES('omieApprovedHistoricalBatch',jsonb_build_object('batchId',b.id),'omie-history:'||b.id||':approval',1,-5)
   ON CONFLICT(idempotency_key) DO NOTHING;
 END IF;
 RETURN b;
END $$;
REVOKE ALL ON FUNCTION public.omie_finance_approve(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_finance_approve(uuid,uuid,text) TO service_role;

CREATE FUNCTION public.omie_automation_prepare(p_event uuid,p_plan jsonb,p_fingerprint text,p_paid timestamptz)
RETURNS public.omie_finance_events LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE c public.omie_finance_automation; e public.omie_finance_events; b public.omie_finance_batches;
 payment text; reserved uuid;
BEGIN
 SELECT * INTO c FROM public.omie_finance_automation WHERE singleton FOR SHARE;
 SELECT * INTO e FROM public.omie_finance_events WHERE id=p_event FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'event_not_found'; END IF;
 IF c.mode<>'active' OR c.epoch<>e.epoch OR NOT public.omie_finance_authorized(c.activated_by,true)
   THEN RAISE EXCEPTION 'automation_inactive'; END IF;
 IF p_plan->'context' IS DISTINCT FROM c.context THEN RAISE EXCEPTION 'configuration_changed'; END IF;
 IF p_paid IS NULL OR p_paid>now()+interval '5 minutes' THEN RAISE EXCEPTION 'invalid_event'; END IF;
 IF jsonb_array_length(p_plan->'items')<>1 OR p_paid<c.cutoff THEN RAISE EXCEPTION 'historical_payment'; END IF;
 payment=p_plan#>>'{items,0,payment,paymentId}';
 IF payment !~ '^ch_[a-zA-Z0-9]+$' THEN RAISE EXCEPTION 'invalid_event'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(c.context::text||payment,0));
 SELECT batch_id INTO reserved FROM public.omie_finance_payments
   WHERE merchant_id=c.context->>'merchantId' AND company_fingerprint=c.context->>'companyFingerprint' AND payment_id=payment;
 IF reserved IS NOT NULL THEN
   SELECT * INTO b FROM public.omie_finance_batches WHERE id=reserved FOR UPDATE;
   IF b.origin<>'automatic' OR b.automation_epoch IS DISTINCT FROM c.epoch THEN
     UPDATE public.omie_finance_events SET status='review',code='reserved_by_historical_batch',payment_id=payment,batch_id=b.id
       WHERE id=e.id RETURNING * INTO e; RETURN e;
   END IF;
   IF b.status='review' AND (b.lease_until IS NULL OR b.lease_until<=now()) THEN
     UPDATE public.omie_finance_batches SET status='approved' WHERE id=b.id;
   END IF;
 ELSE
   b=public.omie_finance_create(c.activated_by,e.id,c.preview_id,p_plan,p_fingerprint,now()+interval '30 minutes');
   UPDATE public.omie_finance_batches SET origin='automatic',automation_epoch=c.epoch WHERE id=b.id;
   b=public.omie_finance_approve(c.activated_by,b.id,p_fingerprint);
 END IF;
 UPDATE public.omie_finance_events SET payment_id=payment,batch_id=b.id,
   status=CASE WHEN b.status='completed' THEN 'completed' ELSE 'processing' END,code=NULL,
   history=history||jsonb_build_array(jsonb_build_object('action','payment_reserved','at',now()))
   WHERE id=e.id RETURNING * INTO e;
 RETURN e;
END $$;
REVOKE ALL ON FUNCTION public.omie_automation_prepare(uuid,jsonb,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_automation_prepare(uuid,jsonb,text,timestamptz) TO service_role;

-- Gate every existing processing entry point, including historical recovery of an automatic row.
ALTER FUNCTION public.omie_finance_claim(uuid,text) RENAME TO omie_finance_claim_internal;
REVOKE ALL ON FUNCTION public.omie_finance_claim_internal(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.omie_finance_claim(p_batch uuid,p_owner text) RETURNS public.omie_finance_batches
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE b public.omie_finance_batches; c public.omie_finance_automation;
BEGIN
 SELECT * INTO c FROM public.omie_finance_automation WHERE singleton FOR SHARE;
 SELECT * INTO b FROM public.omie_finance_batches WHERE id=p_batch;
 IF b.origin='automatic' AND (c.mode<>'active' OR c.epoch IS DISTINCT FROM b.automation_epoch
   OR c.context IS DISTINCT FROM b.plan->'context' OR NOT public.omie_finance_authorized(c.activated_by,true))
   THEN RETURN NULL; END IF;
 RETURN public.omie_finance_claim_internal(p_batch,p_owner);
END $$;
REVOKE ALL ON FUNCTION public.omie_finance_claim(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_finance_claim(uuid,text) TO service_role;
ALTER FUNCTION public.omie_finance_checkpoint(uuid,text,jsonb,text,text) RENAME TO omie_finance_checkpoint_internal;
REVOKE ALL ON FUNCTION public.omie_finance_checkpoint_internal(uuid,text,jsonb,text,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.omie_finance_checkpoint(p_batch uuid,p_owner text,p_items jsonb,p_status text,p_code text DEFAULT NULL)
RETURNS public.omie_finance_batches LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE b public.omie_finance_batches; c public.omie_finance_automation;
BEGIN
 SELECT * INTO c FROM public.omie_finance_automation WHERE singleton FOR SHARE;
 SELECT * INTO b FROM public.omie_finance_batches WHERE id=p_batch;
 IF b.origin='automatic' AND p_status<>'review' AND (c.mode<>'active' OR c.epoch IS DISTINCT FROM b.automation_epoch
   OR c.context IS DISTINCT FROM b.plan->'context' OR NOT public.omie_finance_authorized(c.activated_by,true))
   THEN RAISE EXCEPTION 'automation_inactive'; END IF;
 RETURN public.omie_finance_checkpoint_internal(p_batch,p_owner,p_items,p_status,p_code);
END $$;
REVOKE ALL ON FUNCTION public.omie_finance_checkpoint(uuid,text,jsonb,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_finance_checkpoint(uuid,text,jsonb,text,text) TO service_role;

CREATE FUNCTION public.omie_automation_progress(p_event uuid,p_status text,p_code text DEFAULT NULL,p_payment text DEFAULT NULL)
RETURNS public.omie_finance_events LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e public.omie_finance_events;
BEGIN
 IF p_status NOT IN ('held','processing','retry','review','completed','dead','historical')
   OR p_code IS NOT NULL AND p_code !~ '^[a-z_]{1,80}$' THEN RAISE EXCEPTION 'invalid_checkpoint'; END IF;
 SELECT * INTO e FROM public.omie_finance_events WHERE id=p_event FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'event_not_found'; END IF;
 IF p_status='completed' AND NOT EXISTS(SELECT 1 FROM public.omie_finance_batches WHERE id=e.batch_id AND status='completed')
   THEN RAISE EXCEPTION 'completion_not_proven'; END IF;
 IF p_payment IS NOT NULL AND p_payment !~ '^ch_[a-zA-Z0-9]+$' THEN RAISE EXCEPTION 'invalid_event'; END IF;
 UPDATE public.omie_finance_events SET status=p_status,code=p_code,payment_id=COALESCE(p_payment,payment_id),
   batch_id=COALESCE(batch_id,(SELECT l.batch_id FROM public.omie_finance_payments l
     JOIN public.omie_finance_automation c ON c.singleton WHERE l.payment_id=p_payment
       AND l.merchant_id=c.context->>'merchantId' AND l.company_fingerprint=c.context->>'companyFingerprint')),
   history=history||
   jsonb_build_array(jsonb_build_object('action',p_status,'code',p_code,'at',now()))
   WHERE id=p_event RETURNING * INTO e; RETURN e;
END $$;
REVOKE ALL ON FUNCTION public.omie_automation_progress(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_automation_progress(uuid,text,text,text) TO service_role;

CREATE FUNCTION public.omie_automation_recover(p_actor uuid,p_event uuid,p_request uuid)
RETURNS public.omie_finance_events LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE e public.omie_finance_events; c public.omie_finance_automation; b public.omie_finance_batches; k text;
BEGIN
 IF NOT public.omie_finance_authorized(p_actor,true) THEN RAISE EXCEPTION 'access_revoked'; END IF;
 SELECT * INTO c FROM public.omie_finance_automation WHERE singleton FOR SHARE;
 SELECT * INTO e FROM public.omie_finance_events WHERE id=p_event FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'event_not_found'; END IF;
 k='omie-auto-recover:'||e.id||':'||p_request;
 IF EXISTS(SELECT 1 FROM public.artifact_queue WHERE idempotency_key=k) THEN RETURN e; END IF;
 IF c.mode<>'active' OR c.epoch<>e.epoch OR e.status NOT IN ('held','retry','review','dead')
   OR e.code IN ('historical_payment','reserved_by_historical_batch') THEN RAISE EXCEPTION 'automation_inactive'; END IF;
 IF e.batch_id IS NOT NULL THEN
   SELECT * INTO b FROM public.omie_finance_batches WHERE id=e.batch_id FOR UPDATE;
   IF b.origin<>'automatic' OR b.approved_by<>p_actor THEN RAISE EXCEPTION 'original_approver_required'; END IF;
   IF b.lease_until>now() THEN RAISE EXCEPTION 'batch_busy'; END IF;
 END IF;
 UPDATE public.omie_finance_events SET status='queued',code=NULL,history=history||
   jsonb_build_array(jsonb_build_object('actor',p_actor,'action','recovery_requested','at',now()))
   WHERE id=e.id RETURNING * INTO e;
 INSERT INTO public.artifact_queue(type,payload,idempotency_key,max_attempts,priority)
 VALUES('omieNewSaleFinance',jsonb_build_object('eventId',e.id),k,5,-5);
 RETURN e;
END $$;
REVOKE ALL ON FUNCTION public.omie_automation_recover(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_automation_recover(uuid,uuid,uuid) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
