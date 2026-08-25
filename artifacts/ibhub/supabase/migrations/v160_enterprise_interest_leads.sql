-- v160: enterprise sales-interest leads.
-- Execute manually in the Supabase SQL Editor after deploying the API/UI.

CREATE TABLE IF NOT EXISTS public.enterprise_interest_leads (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name        text NOT NULL,
  company          text NOT NULL,
  cnpj             text NOT NULL,
  email            text NOT NULL,
  phone            text NOT NULL,
  preferred_contact text NOT NULL CHECK (preferred_contact IN ('email', 'phone', 'whatsapp')),
  seats            integer NOT NULL CHECK (seats > 0),
  interest_message text NOT NULL,
  status           text NOT NULL DEFAULT 'new'
                   CHECK (status IN ('new', 'contacted', 'qualified', 'converted', 'closed')),
  internal_notes   text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS enterprise_interest_leads_status_created_idx
  ON public.enterprise_interest_leads (status, created_at DESC);

ALTER TABLE public.enterprise_interest_leads ENABLE ROW LEVEL SECURITY;

-- No direct client policies. Requests are written and managed only through the API
-- (service role), which derives the submitting user from the bearer token and
-- checks is_admin for the sales queue.

CREATE OR REPLACE FUNCTION public.set_enterprise_interest_lead_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enterprise_interest_leads_set_updated_at ON public.enterprise_interest_leads;
CREATE TRIGGER enterprise_interest_leads_set_updated_at
BEFORE UPDATE ON public.enterprise_interest_leads
FOR EACH ROW EXECUTE FUNCTION public.set_enterprise_interest_lead_updated_at();

REVOKE ALL ON TABLE public.enterprise_interest_leads FROM anon, authenticated;