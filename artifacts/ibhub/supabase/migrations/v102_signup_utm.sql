-- v102: Add UTM attribution + platform columns to profiles
-- These store where a user came from when they signed up (campaign tracking
-- without a referral code). Captured from URL params on web and deep links
-- on mobile; persisted for 30 days in localStorage/AsyncStorage and written
-- to the profile at the moment of registration.

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS signup_utm_source   TEXT,
  ADD COLUMN IF NOT EXISTS signup_utm_medium   TEXT,
  ADD COLUMN IF NOT EXISTS signup_utm_campaign TEXT,
  ADD COLUMN IF NOT EXISTS signup_utm_term     TEXT,
  ADD COLUMN IF NOT EXISTS signup_utm_content  TEXT,
  ADD COLUMN IF NOT EXISTS signup_ref_page     TEXT,
  -- "web" | "ios" | "android"
  ADD COLUMN IF NOT EXISTS platform            TEXT;

-- Fast lookup for admin campaign analytics
CREATE INDEX IF NOT EXISTS idx_profiles_signup_utm_campaign
  ON profiles (signup_utm_campaign)
  WHERE signup_utm_campaign IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_signup_utm_source
  ON profiles (signup_utm_source)
  WHERE signup_utm_source IS NOT NULL;
