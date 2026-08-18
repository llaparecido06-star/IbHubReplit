-- v144: add lang column to profiles
-- Stores the user's preferred language code: pt | en | es | it | fr
-- Default is 'pt' (Português / pt-BR) for all existing rows.

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS lang text NOT NULL DEFAULT 'pt';

-- Constrain to known codes (idempotent via DO block)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_lang_check'
      AND conrelid = 'profiles'::regclass
  ) THEN
    ALTER TABLE profiles
      ADD CONSTRAINT profiles_lang_check
      CHECK (lang IN ('pt', 'en', 'es', 'it', 'fr'));
  END IF;
END;
$$;
