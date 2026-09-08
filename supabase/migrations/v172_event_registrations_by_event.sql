ALTER TABLE public.event_registrations
  ADD COLUMN IF NOT EXISTS event_slug text;

UPDATE public.event_registrations
SET event_slug = 'mercado-vinhos-junho-2026'
WHERE event_slug IS NULL;

ALTER TABLE public.event_registrations
  ALTER COLUMN event_slug SET NOT NULL;

DO $$
DECLARE
  constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace ns ON ns.oid = rel.relnamespace
    WHERE ns.nspname = 'public'
      AND rel.relname = 'event_registrations'
      AND con.contype = 'u'
      AND (
        SELECT array_agg(att.attname::text ORDER BY key_columns.ordinality)
        FROM unnest(con.conkey) WITH ORDINALITY AS key_columns(attnum, ordinality)
        JOIN pg_attribute att
          ON att.attrelid = con.conrelid
         AND att.attnum = key_columns.attnum
      ) = ARRAY['email']::text[]
  LOOP
    EXECUTE format(
      'ALTER TABLE public.event_registrations DROP CONSTRAINT %I',
      constraint_name
    );
  END LOOP;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS event_registrations_event_email_unique
  ON public.event_registrations (event_slug, email);