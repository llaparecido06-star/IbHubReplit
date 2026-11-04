-- External application Supabase only. Additive; never imports provider payments.
BEGIN;
CREATE TABLE public.omie_finance_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by uuid NOT NULL REFERENCES public.profiles(id),
  request_id uuid NOT NULL, preview_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','processing','review','completed')),
  created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
  approved_by uuid REFERENCES public.profiles(id), approved_at timestamptz,
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
  plan jsonb NOT NULL CHECK (jsonb_typeof(plan->'items') = 'array' AND jsonb_array_length(plan->'items') BETWEEN 1 AND 25),
  events jsonb NOT NULL DEFAULT '[]', lease_owner text, lease_until timestamptz,
  UNIQUE(requested_by, request_id)
);
CREATE TABLE public.omie_finance_payments (
  merchant_id text NOT NULL, company_fingerprint text NOT NULL, payment_id text NOT NULL,
  batch_id uuid NOT NULL REFERENCES public.omie_finance_batches(id),
  checkpoint jsonb NOT NULL DEFAULT '{}', title_id bigint, updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(merchant_id, company_fingerprint, payment_id),
  UNIQUE(merchant_id, company_fingerprint, title_id)
);
ALTER TABLE public.omie_finance_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omie_finance_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omie_finance_batches, public.omie_finance_payments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.omie_finance_batches, public.omie_finance_payments FROM service_role;
GRANT SELECT, INSERT, UPDATE ON public.omie_finance_batches, public.omie_finance_payments TO service_role;

CREATE FUNCTION public.omie_finance_authorized(p_actor uuid, p_manage boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND is_admin)
 OR (EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor)
 AND EXISTS(SELECT 1 FROM public.admin_user_roles ur JOIN public.admin_role_permissions rp ON rp.role_id=ur.role_id
   WHERE ur.user_id=p_actor AND rp.permission_key='finance.read')
 AND (NOT p_manage OR EXISTS(SELECT 1 FROM public.admin_user_roles ur JOIN public.admin_role_permissions rp ON rp.role_id=ur.role_id
   WHERE ur.user_id=p_actor AND rp.permission_key='finance.manage')));
$$;
REVOKE ALL ON FUNCTION public.omie_finance_authorized(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_finance_authorized(uuid,boolean) TO service_role;

CREATE FUNCTION public.omie_finance_create(p_actor uuid,p_request uuid,p_preview uuid,p_plan jsonb,p_fingerprint text,p_expires timestamptz)
RETURNS public.omie_finance_batches LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE b public.omie_finance_batches;
BEGIN
 IF NOT public.omie_finance_authorized(p_actor,true) THEN RAISE EXCEPTION 'access_revoked'; END IF;
 -- Serialize concurrent repeat submissions before checking the existing intent.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_actor::text||p_request::text,0));
 SELECT * INTO b FROM public.omie_finance_batches WHERE requested_by=p_actor AND request_id=p_request;
 IF FOUND THEN
   IF b.fingerprint<>p_fingerprint OR b.preview_id<>p_preview THEN RAISE EXCEPTION 'request_conflict'; END IF;
   RETURN b;
 END IF;
 IF p_expires<=now() OR p_expires>now()+interval '31 minutes' THEN RAISE EXCEPTION 'fresh_preview_required'; END IF;
 INSERT INTO public.omie_finance_batches(requested_by,request_id,preview_id,plan,fingerprint,expires_at,events)
 VALUES(p_actor,p_request,p_preview,p_plan,p_fingerprint,p_expires,
 jsonb_build_array(jsonb_build_object('actor',p_actor,'action','draft_created','at',now()))) RETURNING * INTO b;
 RETURN b;
END $$;
REVOKE ALL ON FUNCTION public.omie_finance_create(uuid,uuid,uuid,jsonb,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_finance_create(uuid,uuid,uuid,jsonb,text,timestamptz) TO service_role;

CREATE FUNCTION public.omie_finance_approve(p_actor uuid,p_batch uuid,p_fingerprint text)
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
 -- Transactional outbox: approval and job either both commit or neither does.
 INSERT INTO public.artifact_queue(type,payload,idempotency_key,max_attempts,priority)
 VALUES('omieApprovedHistoricalBatch',jsonb_build_object('batchId',b.id),
 'omie-history:'||b.id||':approval',1,-5) ON CONFLICT(idempotency_key) DO NOTHING;
 RETURN b;
END $$;
REVOKE ALL ON FUNCTION public.omie_finance_approve(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_finance_approve(uuid,uuid,text) TO service_role;

CREATE FUNCTION public.omie_finance_recover(p_actor uuid,p_batch uuid,p_request uuid)
RETURNS public.omie_finance_batches LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE b public.omie_finance_batches; k text;
BEGIN
 IF NOT public.omie_finance_authorized(p_actor,true) THEN RAISE EXCEPTION 'access_revoked'; END IF;
 SELECT * INTO b FROM public.omie_finance_batches WHERE id=p_batch FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'batch_not_found'; END IF;
 IF b.approved_by IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'original_approver_required'; END IF;
 k:='omie-history:'||b.id||':'||p_request;
 IF b.status='completed' OR EXISTS(SELECT 1 FROM public.artifact_queue WHERE idempotency_key=k) THEN RETURN b; END IF;
 IF b.status NOT IN ('review','processing','approved') OR b.lease_until>now() THEN RAISE EXCEPTION 'batch_busy'; END IF;
 UPDATE public.omie_finance_batches SET status='approved',
 events=events||jsonb_build_array(jsonb_build_object('actor',p_actor,'action','recovery_requested','at',now()))
 WHERE id=b.id RETURNING * INTO b;
 INSERT INTO public.artifact_queue(type,payload,idempotency_key,max_attempts,priority)
 VALUES('omieApprovedHistoricalBatch',jsonb_build_object('batchId',b.id),k,1,-5);
 RETURN b;
END $$;
REVOKE ALL ON FUNCTION public.omie_finance_recover(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_finance_recover(uuid,uuid,uuid) TO service_role;

CREATE FUNCTION public.omie_finance_claim(p_batch uuid,p_owner text)
RETURNS public.omie_finance_batches LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE b public.omie_finance_batches;
BEGIN
 IF p_owner IS NULL OR length(p_owner) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid_owner'; END IF;
 SELECT * INTO b FROM public.omie_finance_batches WHERE id=p_batch FOR UPDATE;
 IF NOT FOUND OR b.status NOT IN ('approved','processing') OR b.approved_by IS NULL
   OR b.lease_until>now() THEN RETURN NULL; END IF;
 IF NOT public.omie_finance_authorized(b.approved_by,true) THEN
   UPDATE public.omie_finance_batches SET status='review',
     events=events||jsonb_build_array(jsonb_build_object('actor',b.approved_by,'action','access_revoked','at',now()))
     WHERE id=b.id;
   RETURN NULL;
 END IF;
 UPDATE public.omie_finance_batches SET status='processing',lease_owner=p_owner,lease_until=now()+interval '15 minutes',
 events=events||jsonb_build_array(jsonb_build_object('actor',b.approved_by,'action','processing_started','at',now()))
 WHERE id=b.id RETURNING * INTO b;
 RETURN b;
END $$;
REVOKE ALL ON FUNCTION public.omie_finance_claim(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_finance_claim(uuid,text) TO service_role;

CREATE FUNCTION public.omie_finance_checkpoint(p_batch uuid,p_owner text,p_items jsonb,p_status text,p_code text DEFAULT NULL)
RETURNS public.omie_finance_batches LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE b public.omie_finance_batches; i jsonb;
BEGIN
 SELECT * INTO b FROM public.omie_finance_batches WHERE id=p_batch FOR UPDATE;
 IF NOT FOUND OR p_owner IS NULL OR b.lease_owner IS DISTINCT FROM p_owner
   OR b.lease_until IS NULL OR b.lease_until<=now() THEN RAISE EXCEPTION 'lease_lost'; END IF;
 IF p_status NOT IN ('processing','review','completed') OR p_code IS NOT NULL AND p_code !~ '^[a-z_]{1,80}$'
   OR jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items)<>jsonb_array_length(b.plan->'items')
   OR (SELECT count(DISTINCT entry.value#>>'{payment,paymentId}') FROM jsonb_array_elements(p_items) AS entry(value))<>jsonb_array_length(p_items)
   THEN RAISE EXCEPTION 'invalid_checkpoint'; END IF;
 IF NOT public.omie_finance_authorized(b.approved_by,true) AND p_status<>'review' THEN RAISE EXCEPTION 'access_revoked'; END IF;
 FOR i IN SELECT value FROM jsonb_array_elements(p_items) LOOP
   IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(b.plan->'items') old
      WHERE old->'payment'=i->'payment' AND old-'checkpoint'=i-'checkpoint')
     THEN RAISE EXCEPTION 'immutable_plan_changed'; END IF;
   UPDATE public.omie_finance_payments SET checkpoint=i->'checkpoint',
     title_id=COALESCE(NULLIF(i#>>'{checkpoint,titleId}','')::bigint,title_id),updated_at=now()
     WHERE batch_id=b.id AND payment_id=i#>>'{payment,paymentId}';
 END LOOP;
 UPDATE public.omie_finance_batches SET plan=jsonb_set(plan,'{items}',p_items),status=p_status,
 lease_until=CASE WHEN p_status='processing' THEN now()+interval '15 minutes' ELSE NULL END,
 lease_owner=CASE WHEN p_status='processing' THEN p_owner ELSE NULL END,
 events=events||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
 'actor',b.approved_by,'action',CASE WHEN p_status='processing' THEN 'checkpoint' ELSE p_status END,'code',p_code,'at',now())))
 WHERE id=b.id RETURNING * INTO b;
 RETURN b;
END $$;
REVOKE ALL ON FUNCTION public.omie_finance_checkpoint(uuid,text,jsonb,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_finance_checkpoint(uuid,text,jsonb,text,text) TO service_role;
COMMIT;
