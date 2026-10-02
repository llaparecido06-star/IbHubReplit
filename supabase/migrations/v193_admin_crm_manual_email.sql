BEGIN;

CREATE TABLE public.admin_crm_email_previews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  scope text NOT NULL CHECK (scope IN ('individual', 'filtered')),
  subject text NOT NULL,
  message text NOT NULL,
  recipients jsonb NOT NULL,
  recipient_count integer NOT NULL CHECK (recipient_count >= 0),
  excluded_count integer NOT NULL CHECK (excluded_count >= 0),
  expires_at timestamptz NOT NULL,
  consumed_campaign_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.admin_crm_email_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  preview_id uuid NOT NULL UNIQUE REFERENCES public.admin_crm_email_previews(id),
  actor_id uuid NOT NULL,
  recipient_count integer NOT NULL CHECK (recipient_count > 0),
  subject text NOT NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'processing', 'completed', 'completed_with_errors', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Keep the immutable body once per campaign rather than duplicating it into
-- every durable recipient job payload.
ALTER TABLE public.admin_crm_email_campaigns
  ADD COLUMN IF NOT EXISTS subject text,
  ADD COLUMN IF NOT EXISTS message text;
UPDATE public.admin_crm_email_campaigns c
  SET subject = p.subject, message = p.message
  FROM public.admin_crm_email_previews p
  WHERE c.preview_id = p.id AND (c.subject IS NULL OR c.message IS NULL);
ALTER TABLE public.admin_crm_email_campaigns
  ALTER COLUMN subject SET NOT NULL,
  ALTER COLUMN message SET NOT NULL;

CREATE TABLE public.admin_crm_email_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.admin_crm_email_campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  email_normalized text NOT NULL,
  name text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sending', 'accepted', 'sent', 'failed', 'skipped')),
  provider_message_id text,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, email_normalized)
);
CREATE INDEX admin_crm_email_recipients_campaign_idx
  ON public.admin_crm_email_recipients(campaign_id, status);

CREATE TABLE public.admin_crm_email_optouts (
  email_normalized text PRIMARY KEY,
  user_id uuid NOT NULL,
  opted_out_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'crm',
  CHECK (source = 'crm')
);

CREATE TABLE public.admin_crm_email_unsubscribe_tokens (
  token_hash text PRIMARY KEY,
  email_normalized text NOT NULL,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_crm_email_previews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_crm_email_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_crm_email_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_crm_email_optouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_crm_email_unsubscribe_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_crm_email_previews, public.admin_crm_email_campaigns,
  public.admin_crm_email_recipients, public.admin_crm_email_optouts,
  public.admin_crm_email_unsubscribe_tokens FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.admin_crm_email_previews, public.admin_crm_email_campaigns,
  public.admin_crm_email_recipients, public.admin_crm_email_optouts,
  public.admin_crm_email_unsubscribe_tokens TO service_role;

-- Preview consumption, immutable recipient fan-out, and queue inserts are one
-- transaction. Replaying a preview returns its original campaign and never
-- creates a second set of jobs.
CREATE OR REPLACE FUNCTION public.admin_crm_enqueue_email_campaign(
  p_preview_id uuid,
  p_actor_id uuid,
  p_confirmation_count integer,
  p_provider_available boolean
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_preview public.admin_crm_email_previews%ROWTYPE;
  v_campaign public.admin_crm_email_campaigns%ROWTYPE;
  v_recipient jsonb;
  v_recipient_id uuid;
  v_email text;
  v_count integer := 0;
BEGIN
  SELECT * INTO v_preview
    FROM public.admin_crm_email_previews
    WHERE id = p_preview_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'preview_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_preview.actor_id <> p_actor_id THEN
    RAISE EXCEPTION 'preview_forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_campaign FROM public.admin_crm_email_campaigns
    WHERE preview_id = p_preview_id;
  IF FOUND THEN
    RETURN jsonb_build_object('campaignId', v_campaign.id, 'queuedCount', v_campaign.recipient_count,
      'status', v_campaign.status, 'replayed', true);
  END IF;
  IF v_preview.expires_at <= now() THEN
    RAISE EXCEPTION 'preview_expired' USING ERRCODE = '22023';
  END IF;
  IF v_preview.recipient_count = 0 OR p_confirmation_count <> v_preview.recipient_count THEN
    RAISE EXCEPTION 'confirmation_count_mismatch' USING ERRCODE = '22023';
  END IF;
  IF NOT COALESCE(p_provider_available, false) THEN
    RAISE EXCEPTION 'brevo_unavailable' USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.admin_crm_email_campaigns(preview_id, actor_id, recipient_count, subject, message)
    VALUES (p_preview_id, p_actor_id, v_preview.recipient_count, v_preview.subject, v_preview.message)
    RETURNING * INTO v_campaign;

  FOR v_recipient IN SELECT value FROM jsonb_array_elements(v_preview.recipients)
  LOOP
    v_email := lower(btrim(v_recipient->>'email'));
    v_recipient_id := gen_random_uuid();
    INSERT INTO public.admin_crm_email_recipients(id, campaign_id, user_id, email_normalized, name)
      VALUES (v_recipient_id, v_campaign.id, (v_recipient->>'userId')::uuid, v_email,
        NULLIF(v_recipient->>'name', ''));
    INSERT INTO public.admin_crm_email_unsubscribe_tokens(token_hash, email_normalized, user_id)
      VALUES (v_recipient->>'tokenHash', v_email, (v_recipient->>'userId')::uuid)
      ON CONFLICT (token_hash) DO NOTHING;
    INSERT INTO public.artifact_queue(type, payload, idempotency_key, priority, max_attempts)
      VALUES ('adminCrmEmailJob',
        jsonb_build_object(
          'campaignId', v_campaign.id, 'recipientId', v_recipient_id,
          'userId', v_recipient->>'userId', 'email', v_email,
          'name', v_recipient->>'name',
          'unsubscribeToken', v_recipient->>'unsubscribeToken'
        ),
        'admin-crm-email:' || v_campaign.id || ':' || v_recipient_id, 0, 5);
    v_count := v_count + 1;
  END LOOP;

  IF v_count <> v_preview.recipient_count THEN
    RAISE EXCEPTION 'preview_recipient_count_invalid' USING ERRCODE = '22023';
  END IF;
  UPDATE public.admin_crm_email_previews SET consumed_campaign_id = v_campaign.id
    WHERE id = p_preview_id;
  RETURN jsonb_build_object('campaignId', v_campaign.id, 'queuedCount', v_count,
    'status', 'queued', 'replayed', false);
END;
$function$;
REVOKE ALL ON FUNCTION public.admin_crm_enqueue_email_campaign(uuid, uuid, integer, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_crm_enqueue_email_campaign(uuid, uuid, integer, boolean)
  TO service_role;

CREATE OR REPLACE FUNCTION public.admin_crm_email_campaign_counts(p_campaign_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $function$
  SELECT jsonb_build_object(
    'recipientCount', c.recipient_count,
    'sentCount', count(r.id) FILTER (WHERE r.status IN ('accepted', 'sent')),
    'failedCount', count(r.id) FILTER (WHERE r.status = 'failed'),
    'pendingCount', count(r.id) FILTER (WHERE r.status IN ('pending', 'sending')),
    'processingCount', count(r.id) FILTER (WHERE r.status = 'sending'),
    'skippedCount', count(r.id) FILTER (WHERE r.status = 'skipped')
  )
  FROM public.admin_crm_email_campaigns c
  LEFT JOIN public.admin_crm_email_recipients r ON r.campaign_id = c.id
  WHERE c.id = p_campaign_id
  GROUP BY c.id, c.recipient_count;
$function$;
REVOKE ALL ON FUNCTION public.admin_crm_email_campaign_counts(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_crm_email_campaign_counts(uuid)
  TO service_role;

COMMIT;