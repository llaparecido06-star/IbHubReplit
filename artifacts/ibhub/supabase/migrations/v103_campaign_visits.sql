-- v103: Campaign visit tracking
-- Records each time a UTM-tagged link is opened, so we can calculate
-- conversion rate (visits → signups) per campaign in the admin panel.
-- session_id deduplicates multiple loads within the same browser tab session.

CREATE TABLE IF NOT EXISTS campaign_visits (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  utm_source   text,
  utm_medium   text,
  utm_campaign text,
  utm_term     text,
  utm_content  text,
  ref_page     text,
  -- Random ID stored in sessionStorage; prevents double-counting on page reload.
  session_id   text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Deduplication lookup (same session within 30 min)
CREATE INDEX IF NOT EXISTS idx_campaign_visits_session_id
  ON campaign_visits (session_id, created_at);

-- Analytics queries: group by source + campaign
CREATE INDEX IF NOT EXISTS idx_campaign_visits_source_campaign
  ON campaign_visits (utm_source, utm_campaign);

-- RLS: only service-role can read; inserts are handled by the API server
ALTER TABLE campaign_visits ENABLE ROW LEVEL SECURITY;

-- No public SELECT — admin queries go via service-role key on the API server
