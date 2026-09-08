ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS brevo_synced_at timestamptz,
  ADD COLUMN IF NOT EXISTS confirmation_email_sent_at timestamptz;

CREATE INDEX IF NOT EXISTS event_registrations_event_created_idx
  ON public.event_registrations (event_slug, created_at DESC);