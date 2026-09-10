-- Shared fixed-window rate-limit counters for all API instances.
CREATE TABLE IF NOT EXISTS public.api_rate_limit_buckets (
  key text PRIMARY KEY,
  hits integer NOT NULL CHECK (hits >= 0),
  reset_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS api_rate_limit_buckets_reset_at_idx
  ON public.api_rate_limit_buckets (reset_at);

ALTER TABLE public.api_rate_limit_buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.api_rate_limit_buckets FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.api_rate_limit_buckets TO service_role;

CREATE OR REPLACE FUNCTION public.consume_api_rate_limit(
  p_key text,
  p_window_seconds integer
)
RETURNS TABLE(total_hits integer, reset_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
BEGIN
  IF p_key IS NULL OR length(p_key) = 0 OR length(p_key) > 500 THEN
    RAISE EXCEPTION 'invalid rate-limit key';
  END IF;
  IF p_window_seconds < 1 OR p_window_seconds > 86400 THEN
    RAISE EXCEPTION 'invalid rate-limit window';
  END IF;

  INSERT INTO public.api_rate_limit_buckets AS bucket (key, hits, reset_at)
  VALUES (p_key, 1, v_now + make_interval(secs => p_window_seconds))
  ON CONFLICT (key) DO UPDATE
  SET
    hits = CASE WHEN bucket.reset_at <= v_now THEN 1 ELSE bucket.hits + 1 END,
    reset_at = CASE
      WHEN bucket.reset_at <= v_now THEN v_now + make_interval(secs => p_window_seconds)
      ELSE bucket.reset_at
    END
  RETURNING bucket.hits, bucket.reset_at
  INTO total_hits, reset_at;

  -- Opportunistic bounded cleanup without requiring another cron.
  IF mod(abs(hashtext(p_key)), 100) = 0 THEN
    DELETE FROM public.api_rate_limit_buckets
    WHERE api_rate_limit_buckets.reset_at < v_now - interval '1 day';
  END IF;

  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_api_rate_limit(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_api_rate_limit(text, integer) TO service_role;
