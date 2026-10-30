-- Additive, opt-in communications. No historical enrollment or financial writes.
BEGIN;
CREATE TABLE public.customer_comms_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  installed_at timestamptz NOT NULL DEFAULT now(),
  enabled_at timestamptz,
  enabled_by uuid REFERENCES public.profiles(id)
);
INSERT INTO public.customer_comms_settings(singleton) VALUES(true);
CREATE TABLE public.customer_engagement (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  activation_key text NOT NULL,
  started_at timestamptz NOT NULL,
  first_used_at timestamptz,
  last_used_at timestamptz,
  last_module text CHECK(last_module IN ('ai','market','presentations'))
);
CREATE TABLE public.customer_comms_releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module text NOT NULL CHECK(module IN ('ai','market','presentations')),
  source_key text NOT NULL,
  version text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  path text NOT NULL CHECK(path LIKE '/%' AND path NOT LIKE '//%'),
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved')),
  created_by uuid REFERENCES public.profiles(id),
  approved_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  UNIQUE(module,source_key,version)
);
CREATE TABLE public.customer_comms_previews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  release_id uuid NOT NULL REFERENCES public.customer_comms_releases(id),
  actor_id uuid NOT NULL REFERENCES public.profiles(id),
  audience uuid[] NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now()+interval '15 minutes',
  approved_at timestamptz
);
CREATE TABLE public.customer_comms_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_key text NOT NULL,
  module text CHECK(module IN ('ai','market','presentations')),
  kind text NOT NULL CHECK(kind IN ('release','no_first_use','inactive')),
  baseline timestamptz,
  release_id uuid REFERENCES public.customer_comms_releases(id),
  status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','accepted','skipped','failed')),
  channels jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE(user_id,event_key)
);
CREATE INDEX ON public.customer_comms_deliveries(status,created_at);
CREATE INDEX ON public.customer_comms_deliveries(user_id,sent_at);

-- Unlike read_corporate_access, this snapshot never renews credit wallets.
CREATE FUNCTION public.customer_comms_corporate_access(p_user uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('features',r.plan_snapshot->'features','ai',
   EXISTS(SELECT 1 FROM corporate_wallets w WHERE w.contract_id=c.id AND w.seat_number=s.seat_number
     AND w.credit_kind='ai' AND w.quota>0))
 FROM corporate_contracts c JOIN corporate_seats s ON s.contract_id=c.id
 JOIN corporate_contract_revisions r ON r.contract_id=c.id AND r.version=c.current_version
 WHERE s.assigned_user_id=p_user AND c.state='active'
 AND (r.terms->>'starts_at')::timestamptz<=now() AND (r.terms->>'ends_at')::timestamptz>now()
 AND NOT EXISTS(SELECT 1 FROM corporate_terminations t WHERE t.contract_id=c.id
   AND t.status='pending' AND t.effective_at<=now())
 ORDER BY c.id LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.customer_comms_corporate_access(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.customer_comms_corporate_access(uuid) TO service_role;

-- API checks nominal admin.crm. Only the server role can access these stores.
ALTER TABLE public.customer_comms_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_engagement ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_comms_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_comms_previews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_comms_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_comms_settings,public.customer_engagement,
  public.customer_comms_releases,public.customer_comms_previews,
  public.customer_comms_deliveries FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.customer_comms_settings,public.customer_engagement,
  public.customer_comms_releases,public.customer_comms_previews,
  public.customer_comms_deliveries TO service_role;

CREATE FUNCTION public.customer_comms_enable(p_actor uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM profiles WHERE id=p_actor AND is_admin)
 AND NOT EXISTS(SELECT 1 FROM admin_user_roles r JOIN admin_role_permissions p ON p.role_id=r.role_id
   WHERE r.user_id=p_actor AND p.permission_key='admin.crm') THEN RAISE insufficient_privilege; END IF;
 UPDATE customer_comms_settings SET enabled_at=coalesce(enabled_at,now()),
   enabled_by=coalesce(enabled_by,p_actor) WHERE singleton;
 RETURN jsonb_build_object('enabled',true);
END $$;
REVOKE ALL ON FUNCTION public.customer_comms_enable(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.customer_comms_enable(uuid) TO service_role;

CREATE FUNCTION public.customer_comms_enroll(p_user uuid,p_activation text,p_started timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM customer_comms_settings WHERE singleton
   AND enabled_at IS NOT NULL AND p_started>=enabled_at AND p_started<=now()) THEN RETURN false; END IF;
 INSERT INTO customer_engagement(user_id,activation_key,started_at)
 VALUES(p_user,p_activation,p_started) ON CONFLICT(user_id) DO UPDATE
 SET activation_key=excluded.activation_key,started_at=excluded.started_at,
   first_used_at=NULL,last_used_at=NULL,last_module=NULL
 WHERE customer_engagement.activation_key<>excluded.activation_key
   AND customer_engagement.started_at<excluded.started_at;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.customer_comms_enroll(uuid,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.customer_comms_enroll(uuid,text,timestamptz) TO service_role;

CREATE FUNCTION public.customer_comms_observe(p_user uuid,p_module text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF p_module NOT IN ('ai','market','presentations') THEN RAISE invalid_parameter_value; END IF;
 UPDATE customer_engagement SET first_used_at=coalesce(first_used_at,now()),
   last_used_at=now(),last_module=p_module WHERE user_id=p_user;
END $$;
REVOKE ALL ON FUNCTION public.customer_comms_observe(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.customer_comms_observe(uuid,text) TO service_role;

-- Preview ownership, immutable audience and approval/fanout commit together.
CREATE FUNCTION public.customer_comms_approve(p_actor uuid,p_release uuid,p_preview uuid,p_count integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r customer_comms_releases; p customer_comms_previews; n integer;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM profiles WHERE id=p_actor AND is_admin)
 AND NOT EXISTS(SELECT 1 FROM admin_user_roles a JOIN admin_role_permissions b ON b.role_id=a.role_id
  WHERE a.user_id=p_actor AND b.permission_key='admin.crm') THEN RAISE insufficient_privilege; END IF;
 SELECT * INTO r FROM customer_comms_releases WHERE id=p_release FOR UPDATE;
 SELECT * INTO p FROM customer_comms_previews WHERE id=p_preview AND release_id=p_release AND actor_id=p_actor FOR UPDATE;
 IF p.id IS NULL OR r.id IS NULL OR cardinality(p.audience)<>p_count OR p_count<1 THEN
  RAISE EXCEPTION 'Invalid confirmation' USING ERRCODE='22023'; END IF;
 IF p.approved_at IS NOT NULL THEN
  RETURN jsonb_build_object('release_id',r.id,'status','approved','queued',p_count); END IF;
 IF p.expires_at<=now() OR r.status<>'draft' THEN RAISE EXCEPTION 'Stale preview' USING ERRCODE='40001'; END IF;
 UPDATE customer_comms_releases SET status='approved',approved_at=now(),approved_by=p_actor WHERE id=r.id;
 UPDATE customer_comms_previews SET approved_at=now() WHERE id=p.id;
 INSERT INTO customer_comms_deliveries(user_id,event_key,module,kind,release_id)
 SELECT u,'release:'||r.id,r.module,'release',r.id FROM unnest(p.audience) u
 ON CONFLICT(user_id,event_key) DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN jsonb_build_object('release_id',r.id,'status','approved','queued',n);
END $$;
REVOKE ALL ON FUNCTION public.customer_comms_approve(uuid,uuid,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.customer_comms_approve(uuid,uuid,uuid,integer) TO service_role;

-- Lock per recipient across different campaigns. Include accepted onboarding
-- jobs, so this feature cannot compete with the existing D2/D5/D7 journey.
CREATE FUNCTION public.customer_comms_frequency(p_delivery uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE d customer_comms_deliveries;
BEGIN
 SELECT * INTO d FROM customer_comms_deliveries WHERE id=p_delivery;
 IF d.id IS NULL OR d.status<>'queued' THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(d.user_id::text,214));
 IF EXISTS(SELECT 1 FROM customer_comms_deliveries WHERE user_id=d.user_id AND id<>d.id
   AND (sent_at>now()-interval '24 hours' OR (channels->>'reserved_at')::timestamptz>now()-interval '20 minutes'))
 OR (SELECT count(*) FROM customer_comms_deliveries WHERE user_id=d.user_id AND id<>d.id
    AND sent_at>now()-interval '7 days')>=3
 OR EXISTS(SELECT 1 FROM artifact_queue WHERE type='paidSubscriberJourneyV1'
   AND payload->>'userId'=d.user_id::text AND payload->>'outcome'='accepted'
   AND updated_at>now()-interval '24 hours') THEN RETURN false; END IF;
 UPDATE customer_comms_deliveries SET channels=jsonb_set(channels,'{reserved_at}',to_jsonb(now())) WHERE id=d.id;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.customer_comms_frequency(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.customer_comms_frequency(uuid) TO service_role;
-- Deleting an account must not become blocked by administrative authorship.
ALTER TABLE public.customer_comms_settings DROP CONSTRAINT customer_comms_settings_enabled_by_fkey,
 ADD CONSTRAINT customer_comms_settings_enabled_by_fkey FOREIGN KEY(enabled_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.customer_comms_releases DROP CONSTRAINT customer_comms_releases_created_by_fkey,
 ADD CONSTRAINT customer_comms_releases_created_by_fkey FOREIGN KEY(created_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.customer_comms_releases DROP CONSTRAINT customer_comms_releases_approved_by_fkey,
 ADD CONSTRAINT customer_comms_releases_approved_by_fkey FOREIGN KEY(approved_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.customer_comms_previews DROP CONSTRAINT customer_comms_previews_actor_id_fkey,
 ADD CONSTRAINT customer_comms_previews_actor_id_fkey FOREIGN KEY(actor_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
COMMIT;
