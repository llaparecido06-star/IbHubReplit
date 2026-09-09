CREATE TABLE IF NOT EXISTS public.market_ai_audit_findings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.market_ai_sessions(id) ON DELETE CASCADE,
  finding_key text NOT NULL,
  code text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('warning', 'critical')),
  message_index integer,
  detail text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'false_positive', 'corrected')),
  review_note text,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  manual_credit_adjustment integer
    CHECK (manual_credit_adjustment IS NULL OR manual_credit_adjustment >= 0),
  first_detected_at timestamptz NOT NULL DEFAULT now(),
  last_detected_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, finding_key)
);

CREATE INDEX IF NOT EXISTS market_ai_audit_findings_status_idx
  ON public.market_ai_audit_findings (status, last_detected_at DESC);

CREATE INDEX IF NOT EXISTS market_ai_audit_findings_session_idx
  ON public.market_ai_audit_findings (session_id);

ALTER TABLE public.market_ai_audit_findings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.market_ai_audit_findings FROM anon, authenticated;
GRANT ALL ON TABLE public.market_ai_audit_findings TO service_role;

COMMENT ON COLUMN public.market_ai_audit_findings.manual_credit_adjustment IS
  'Quantidade de créditos que um administrador informa ter ajustado manualmente. Este campo nunca altera o saldo.';