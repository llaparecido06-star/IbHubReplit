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
  current_filtros jsonb;
  updated_receipts jsonb;
BEGIN
  SELECT COALESCE(filtros, '{}'::jsonb)
  INTO current_filtros
  FROM market_ai_sessions
  WHERE id = p_session_id
    AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT COALESCE(jsonb_agg(entry ORDER BY ordinality), '[]'::jsonb)
  INTO updated_receipts
  FROM (
    SELECT entry, ordinality
    FROM jsonb_array_elements(
      COALESCE(current_filtros -> '_marketAiValidationReceipts', '[]'::jsonb)
      || jsonb_build_array(p_receipt)
    ) WITH ORDINALITY AS items(entry, ordinality)
    ORDER BY ordinality DESC
    LIMIT 200
  ) kept;

  UPDATE market_ai_sessions
  SET filtros = jsonb_set(
    current_filtros,
    '{_marketAiValidationReceipts}',
    updated_receipts,
    true
  )
  WHERE id = p_session_id
    AND user_id = p_user_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION append_market_ai_validation_receipt(uuid, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION append_market_ai_validation_receipt(uuid, uuid, jsonb) TO service_role;