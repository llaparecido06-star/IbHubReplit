-- Keep request-time work bounded. Cleanup runs as a persistent daily job.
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

  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.decrement_api_rate_limit(p_key text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  UPDATE public.api_rate_limit_buckets
  SET hits = greatest(hits - 1, 0)
  WHERE key = p_key;
$$;

CREATE OR REPLACE FUNCTION public.reset_api_rate_limit(p_key text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  DELETE FROM public.api_rate_limit_buckets WHERE key = p_key;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_api_rate_limit_buckets(p_limit integer DEFAULT 1000)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted integer;
BEGIN
  IF p_limit < 1 OR p_limit > 10000 THEN
    RAISE EXCEPTION 'invalid cleanup limit';
  END IF;
  DELETE FROM public.api_rate_limit_buckets
  WHERE ctid IN (
    SELECT ctid
    FROM public.api_rate_limit_buckets
    WHERE reset_at < clock_timestamp() - interval '1 day'
    ORDER BY reset_at
    LIMIT p_limit
  );
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_api_rate_limit(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.decrement_api_rate_limit(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reset_api_rate_limit(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cleanup_api_rate_limit_buckets(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_api_rate_limit(text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.decrement_api_rate_limit(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.reset_api_rate_limit(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_api_rate_limit_buckets(integer) TO service_role;
