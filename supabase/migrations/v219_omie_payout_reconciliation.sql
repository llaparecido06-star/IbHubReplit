-- Reconciliation ONLY: no provider writes, revenue, benefits, or automatic backfill.
BEGIN;
CREATE TABLE public.omie_payout_cases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 merchant_id text NOT NULL, company_fingerprint text NOT NULL, payout_id text NOT NULL,
 requested_by uuid NOT NULL, request_id uuid NOT NULL UNIQUE,
 approved_by uuid, approved_at timestamptz,
 status text NOT NULL CHECK(status IN ('draft','review','reconciled')),
 fingerprint text NOT NULL, snapshot jsonb NOT NULL,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 history jsonb NOT NULL DEFAULT '[]',
 UNIQUE(merchant_id,company_fingerprint,payout_id)
);
CREATE TABLE public.omie_payout_links (
 case_id uuid PRIMARY KEY REFERENCES public.omie_payout_cases(id),
 company_fingerprint text NOT NULL, group_id bigint NOT NULL,
 debit_id bigint NOT NULL, credit_id bigint NOT NULL, bank_account_id bigint NOT NULL,
 statement_id text NOT NULL, fingerprint text NOT NULL,
 UNIQUE(company_fingerprint,group_id),
 UNIQUE(company_fingerprint,debit_id),
 UNIQUE(company_fingerprint,credit_id),
 UNIQUE(company_fingerprint,bank_account_id,statement_id)
);
ALTER TABLE public.omie_payout_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omie_payout_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omie_payout_cases,public.omie_payout_links FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.omie_payout_cases,public.omie_payout_links TO service_role;

CREATE FUNCTION public.omie_payout_step(p_actor uuid,p_action text,p_request uuid DEFAULT NULL,
 p_id uuid DEFAULT NULL,p_snapshot jsonb DEFAULT NULL,p_fingerprint text DEFAULT NULL,
 p_expected text DEFAULT NULL,p_note text DEFAULT NULL,p_code text DEFAULT NULL)
RETURNS public.omie_payout_cases
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE b public.omie_payout_cases; l public.omie_payout_links; t jsonb; h jsonb;
BEGIN
 IF NOT public.omie_finance_authorized(p_actor,true) THEN RAISE EXCEPTION 'access_revoked'; END IF;
 IF p_action='preview' THEN
  IF p_request IS NULL OR p_snapshot->>'merchantId'<>'acct_1UQTTwQm4E2r8Aup'
   OR coalesce(p_snapshot->>'payoutId','') !~ '^po_[a-zA-Z0-9]+$'
   OR coalesce(p_snapshot->>'companyFingerprint','') !~ '^[a-f0-9]{64}$'
   OR coalesce(p_fingerprint,'') !~ '^[a-f0-9]{64}$'
   OR jsonb_typeof(p_snapshot->'reasons') IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'invalid_request'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_snapshot->>'merchantId'||':'||
   (p_snapshot->>'companyFingerprint')||':'||(p_snapshot->>'payoutId'),0));
  SELECT * INTO b FROM public.omie_payout_cases WHERE request_id=p_request FOR UPDATE;
  IF FOUND THEN
   IF b.requested_by<>p_actor OR b.payout_id<>p_snapshot->>'payoutId'
    OR (b.snapshot->>'bankAccountId') IS DISTINCT FROM (p_snapshot->>'bankAccountId')
   THEN RAISE EXCEPTION 'request_conflict'; END IF;
   RETURN b;
  END IF;
  SELECT * INTO b FROM public.omie_payout_cases WHERE merchant_id=p_snapshot->>'merchantId'
   AND company_fingerprint=p_snapshot->>'companyFingerprint' AND payout_id=p_snapshot->>'payoutId' FOR UPDATE;
  IF FOUND AND b.requested_by<>p_actor THEN RAISE EXCEPTION 'original_approver_required'; END IF;
  IF b.id IS NOT NULL AND b.status='reconciled' AND b.fingerprint=p_fingerprint THEN RETURN b; END IF;
  h=jsonb_build_object('actor',p_actor,'action','preview','at',now(),'snapshot',p_snapshot);
  INSERT INTO public.omie_payout_cases AS c(merchant_id,company_fingerprint,payout_id,requested_by,request_id,
   status,fingerprint,snapshot,expires_at,history)
  VALUES(p_snapshot->>'merchantId',p_snapshot->>'companyFingerprint',p_snapshot->>'payoutId',p_actor,p_request,
   CASE WHEN jsonb_array_length(p_snapshot->'reasons')=0 THEN 'draft' ELSE 'review' END,
   p_fingerprint,p_snapshot,now()+interval '10 minutes',jsonb_build_array(h))
  ON CONFLICT(merchant_id,company_fingerprint,payout_id) DO UPDATE SET
   status=CASE WHEN c.approved_by IS NOT NULL OR jsonb_array_length(EXCLUDED.snapshot->'reasons')>0 THEN 'review' ELSE 'draft' END,
   request_id=EXCLUDED.request_id,fingerprint=EXCLUDED.fingerprint,snapshot=EXCLUDED.snapshot,
   expires_at=EXCLUDED.expires_at,updated_at=now(),history=c.history||h
  RETURNING * INTO b;
  RETURN b;
 END IF;
 SELECT * INTO b FROM public.omie_payout_cases WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'payout_not_found'; END IF;
 IF b.requested_by<>p_actor THEN RAISE EXCEPTION 'original_approver_required'; END IF;
 IF p_action='uncertain' THEN
  UPDATE public.omie_payout_cases SET status='review',updated_at=now(),
   history=history||jsonb_build_object('actor',p_actor,'action','uncertain','at',now(),'code',p_code)
  WHERE id=b.id RETURNING * INTO b; RETURN b;
 END IF;
 IF p_action<>'reconcile' OR p_expected IS DISTINCT FROM b.fingerprint
  OR p_fingerprint IS DISTINCT FROM b.fingerprint OR p_snapshot IS DISTINCT FROM b.snapshot
  OR b.expires_at<now() OR coalesce(length(trim(p_note)),0)<20
  OR jsonb_array_length(b.snapshot->'reasons')<>0
 THEN RAISE EXCEPTION 'payout_evidence_changed'; END IF;
 IF b.status='reconciled' THEN RETURN b; END IF;
 t=b.snapshot->'transfer';
 IF t IS NULL OR t='null'::jsonb OR (t->>'bankAccountId') IS DISTINCT FROM (b.snapshot->>'bankAccountId')
  OR (t->>'debitId')=(t->>'creditId') OR (b.snapshot->>'clearingAccountId')=(b.snapshot->>'bankAccountId')
  OR (b.snapshot->>'amountCents')::bigint<=0
  OR (b.snapshot->>'amountCents') IS DISTINCT FROM (b.snapshot->>'bankCreditCents')
  OR (b.snapshot->>'amountCents') IS DISTINCT FROM (b.snapshot->>'virtualNetCents')
  OR b.snapshot->>'payoutStatus'<>'paid' OR b.snapshot->>'currency'<>'brl'
  OR coalesce(t->>'statementId','')='' THEN RAISE EXCEPTION 'payout_evidence_changed'; END IF;
 SELECT * INTO l FROM public.omie_payout_links WHERE case_id=b.id;
 IF FOUND THEN
  IF l.fingerprint<>b.fingerprint THEN RAISE EXCEPTION 'payout_link_conflict'; END IF;
 ELSE
  INSERT INTO public.omie_payout_links(case_id,company_fingerprint,group_id,debit_id,credit_id,bank_account_id,statement_id,fingerprint)
  VALUES(b.id,b.company_fingerprint,(t->>'groupId')::bigint,(t->>'debitId')::bigint,(t->>'creditId')::bigint,
   (t->>'bankAccountId')::bigint,t->>'statementId',b.fingerprint);
 END IF;
 UPDATE public.omie_payout_cases SET status='reconciled',approved_by=p_actor,approved_at=now(),updated_at=now(),
  history=history||jsonb_build_object('actor',p_actor,'action','reconciled','at',now(),'note',trim(p_note))
 WHERE id=b.id RETURNING * INTO b;
 RETURN b;
END $$;
REVOKE ALL ON FUNCTION public.omie_payout_step(uuid,text,uuid,uuid,jsonb,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.omie_payout_step(uuid,text,uuid,uuid,jsonb,text,text,text,text) TO service_role;
COMMIT;
