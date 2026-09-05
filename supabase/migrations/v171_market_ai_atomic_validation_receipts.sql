CREATE OR REPLACE FUNCTION append_market_ai_validation_receipt(
  p_session_id uuid,
  p_user_id uuid,
  p_receipt jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_count integer;
BEGIN
  UPDATE market_ai_sessions
  SET filtros = jsonb_set(
    COALESCE(filtros, '{}'::jsonb),
    '{_marketAiValidationReceipts}',
    (
      SELECT COALESCE(jsonb_agg(entry ORDER BY ordinality), '[]'::jsonb)
      FROM (
        SELECT entry, ordinality
        FROM jsonb_array_elements(
          COALESCE(filtros -> '_marketAiValidationReceipts', '[]'::jsonb)
          || jsonb_build_array(p_receipt)
        ) WITH ORDINALITY AS items(entry, ordinality)
        ORDER BY ordinality DESC
        LIMIT 200
      ) kept
    ),
    true
  )
  WHERE id = p_session_id
    AND user_id = p_user_id;

  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count = 1;
END;
$$;

REVOKE ALL ON FUNCTION append_market_ai_validation_receipt(uuid, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION append_market_ai_validation_receipt(uuid, uuid, jsonb) TO service_role;