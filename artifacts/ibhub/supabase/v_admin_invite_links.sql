-- Admin Invite Links — campaign tracking for internal use
-- Run in the Supabase SQL editor.

-- 1. Table for admin-created campaign invite links
CREATE TABLE IF NOT EXISTS admin_invite_links (
  id          uuid    DEFAULT gen_random_uuid() PRIMARY KEY,
  code        text    UNIQUE NOT NULL,                    -- e.g. "LINKEDIN2024", "EVENTO-SP"
  label       text    NOT NULL,                           -- display name, e.g. "LinkedIn Bio"
  description text,                                       -- optional notes
  is_active   boolean DEFAULT true NOT NULL,
  created_by  uuid    REFERENCES profiles(id) ON DELETE SET NULL,
  created_at  timestamptz DEFAULT now() NOT NULL
);

-- 2. Track which admin campaign link a user came from (separate from user referral codes)
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS admin_link_ref text;

-- 3. Index for fast count queries
CREATE INDEX IF NOT EXISTS idx_profiles_admin_link_ref ON profiles(admin_link_ref)
  WHERE admin_link_ref IS NOT NULL;

-- 4. RLS: only admins can read/write this table
ALTER TABLE admin_invite_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin invite links: admins read all"
  ON admin_invite_links FOR SELECT
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

CREATE POLICY "Admin invite links: admins insert"
  ON admin_invite_links FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

CREATE POLICY "Admin invite links: admins delete"
  ON admin_invite_links FOR DELETE
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- Verify
SELECT column_name FROM information_schema.columns
WHERE table_name = 'profiles' AND column_name = 'admin_link_ref';

SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public' AND table_name = 'admin_invite_links';
