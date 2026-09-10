-- BASELINE CANÔNICA GERADA DO SCHEMA REAL DE PRODUÇÃO.
-- SOMENTE PARA PROJETO SUPABASE NOVO E VAZIO.
-- Não contém dados de usuários ou de negócio.

--
-- PostgreSQL database dump
--

-- Dumped from database version 17.6
-- Dumped by pg_dump version 17.5

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

DO $baseline_guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','S')
  ) THEN
    RAISE EXCEPTION 'Baseline recusada: o schema public não está vazio';
  END IF;
END
$baseline_guard$;

-- O schema public já existe em projetos Supabase novos.



--
-- Name: SCHEMA "public"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA "public" IS 'standard public schema';


--
-- Name: _market_ai_fold_text("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_market_ai_fold_text"("p_value" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT lower(translate(coalesce(p_value, ''),
    'ÁÀÃÂÄÅáàãâäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñÝŸýÿ',
    'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNnYYyy'
  ));
$$;


--
-- Name: _mes_num("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_mes_num"("mes_text" "text") RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT CASE
    WHEN mes_text ILIKE '%JAN%'                           THEN 1
    WHEN mes_text ILIKE '%FEV%' OR mes_text ILIKE '%FEB%' THEN 2
    WHEN mes_text ILIKE '%MAR%'                           THEN 3
    WHEN mes_text ILIKE '%ABR%' OR mes_text ILIKE '%APR%' THEN 4
    WHEN mes_text ILIKE '%MAI%' OR mes_text ILIKE '%MAY%' THEN 5
    WHEN mes_text ILIKE '%JUN%'                           THEN 6
    WHEN mes_text ILIKE '%JUL%'                           THEN 7
    WHEN mes_text ILIKE '%AGO%' OR mes_text ILIKE '%AUG%' THEN 8
    WHEN mes_text ILIKE '%SET%' OR mes_text ILIKE '%SEP%' THEN 9
    WHEN mes_text ILIKE '%OUT%' OR mes_text ILIKE '%OCT%' THEN 10
    WHEN mes_text ILIKE '%NOV%'                           THEN 11
    WHEN mes_text ILIKE '%DEZ%' OR mes_text ILIKE '%DEC%' THEN 12
    ELSE NULL
  END;
$$;


--
-- Name: _mg_country_name("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_mg_country_name"("v" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE upper(trim(replace(coalesce(v, ''), '.', '')))
    WHEN 'BR' THEN 'BRASIL'
    WHEN 'BRAZIL' THEN 'BRASIL'
    WHEN 'BRASIL' THEN 'BRASIL'
    WHEN 'ARGENTINA' THEN 'ARGENTINA'
    WHEN 'CHILE' THEN 'CHILE'
    WHEN 'URUGUAY' THEN 'URUGUAI'
    WHEN 'URUGUAI' THEN 'URUGUAI'
    WHEN 'PARAGUAY' THEN 'PARAGUAI'
    WHEN 'PARAGUAI' THEN 'PARAGUAI'
    WHEN 'FRANCE' THEN 'FRANÇA'
    WHEN 'FRANCA' THEN 'FRANÇA'
    WHEN 'FRANÇA' THEN 'FRANÇA'
    WHEN 'ITALY' THEN 'ITÁLIA'
    WHEN 'ITALIA' THEN 'ITÁLIA'
    WHEN 'ITÁLIA' THEN 'ITÁLIA'
    WHEN 'SPAIN' THEN 'ESPANHA'
    WHEN 'ESPAÑA' THEN 'ESPANHA'
    WHEN 'ESPANHA' THEN 'ESPANHA'
    WHEN 'PORTUGAL' THEN 'PORTUGAL'
    WHEN 'GERMANY' THEN 'ALEMANHA'
    WHEN 'FR GERMANY' THEN 'ALEMANHA'
    WHEN 'DEUTSCHLAND' THEN 'ALEMANHA'
    WHEN 'ALEMANHA' THEN 'ALEMANHA'
    WHEN 'US' THEN 'EUA'
    WHEN 'USA' THEN 'EUA'
    WHEN 'UNITED STATES' THEN 'EUA'
    WHEN 'UNITED STATES OF AMERICA' THEN 'EUA'
    WHEN 'ESTADOS UNIDOS' THEN 'EUA'
    WHEN 'EUA' THEN 'EUA'
    WHEN 'SOUTH AFRICA' THEN 'ÁFRICA DO SUL'
    WHEN 'AFRICA DO SUL' THEN 'ÁFRICA DO SUL'
    WHEN 'ÁFRICA DO SUL' THEN 'ÁFRICA DO SUL'
    WHEN 'AUSTRALIA' THEN 'AUSTRÁLIA'
    WHEN 'AUSTRÁLIA' THEN 'AUSTRÁLIA'
    WHEN 'NEW ZEALAND' THEN 'NOVA ZELÂNDIA'
    WHEN 'NOVA ZELÂNDIA' THEN 'NOVA ZELÂNDIA'
    WHEN 'UNITED KINGDOM' THEN 'REINO UNIDO'
    WHEN 'UK' THEN 'REINO UNIDO'
    WHEN 'REINO UNIDO' THEN 'REINO UNIDO'
    WHEN 'NETHERLANDS' THEN 'PAÍSES BAIXOS'
    WHEN 'HOLANDA' THEN 'PAÍSES BAIXOS'
    WHEN 'PAÍSES BAIXOS' THEN 'PAÍSES BAIXOS'
    WHEN 'COLOMBIA' THEN 'COLÔMBIA'
    WHEN 'COLÔMBIA' THEN 'COLÔMBIA'
    WHEN 'MEXICO' THEN 'MÉXICO'
    WHEN 'MÉXICO' THEN 'MÉXICO'
    WHEN 'PANAMA' THEN 'PANAMÁ'
    WHEN 'PANAMÁ' THEN 'PANAMÁ'
    ELSE trim(coalesce(v, ''))
  END
$$;


--
-- Name: _mg_global_cx9l("text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_mg_global_cx9l"("fob_text" "text", "cx_text" "text") RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE PARALLEL SAFE
    AS $_$
DECLARE
  fob numeric := _mg_num(fob_text);
  cx numeric := _mg_num(cx_text);
BEGIN
  -- Wine customs rows below US$1/C9L are data-scale errors in this source.
  -- The affected raw CX9L values carry exactly three extra decimal places.
  IF fob > 0 AND cx > 0 AND fob / cx < 1 THEN
    RETURN cx / 1000;
  END IF;
  RETURN cx;
END;
$_$;


--
-- Name: _mg_int("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_mg_int"("v" "text") RETURNS integer
    LANGUAGE "plpgsql" IMMUTABLE
    AS $$
BEGIN
  RETURN NULLIF(regexp_replace(coalesce(v, ''), '[^0-9]', '', 'g'), '')::int;
EXCEPTION WHEN others THEN
  RETURN NULL;
END $$;


--
-- Name: _mg_mes("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_mg_mes"("v" "text") RETURNS integer
    LANGUAGE "plpgsql" IMMUTABLE
    AS $_$
                                                    DECLARE
                                                      s text := upper(trim(coalesce(v, '')));
                                                        c int;
                                                        BEGIN
                                                          IF s = '' THEN RETURN NULL; END IF;
                                                            c := ascii(s);
                                                              IF c >= 65 AND c <= 76 THEN RETURN c - 64; END IF;
                                                                RETURN CASE WHEN s ~ '^[0-9]{1,2}$' AND s::int BETWEEN 1 AND 12 THEN s::int ELSE NULL END;
                                                                EXCEPTION WHEN others THEN
                                                                  RETURN NULL;
                                                                  END $_$;


--
-- Name: _mg_num("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_mg_num"("v" "text") RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE
    AS $$
DECLARE
  s text;
  parts text[];
BEGIN
  s := regexp_replace(coalesce(v, ''), '[^0-9,.\-]', '', 'g');
  s := replace(s, ',', '.');
  parts := string_to_array(s, '.');
  IF array_length(parts, 1) > 2 THEN
    s := array_to_string(parts[1:array_length(parts,1)-1], '') || '.' || parts[array_length(parts,1)];
  END IF;
  RETURN COALESCE(NULLIF(s, '')::numeric, 0);
EXCEPTION WHEN others THEN
  RETURN 0;
END $$;


--
-- Name: _mkt_filtered_generic("text", "jsonb", "text", "text", "text", "text", "text", integer, integer, integer, integer, "text", "jsonb"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_mkt_filtered_generic"("p_table" "text", "p_dim_map" "jsonb", "p_fob_col" "text", "p_vol_col" "text", "p_ano_col" "text", "p_mes_col" "text", "p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb") RETURNS TABLE("rank" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "volume_cx9l" numeric)
    LANGUAGE "plpgsql" STABLE
    SET "statement_timeout" TO '120s'
    AS $_$
                                                        DECLARE
                                                          dim_col   text;
                                                            rank_expr text;
                                                              where_f   text := 'TRUE';
                                                                f         jsonb;
                                                                  f_col     text;
                                                                    i         int := 0;
                                                                      mes_where text;
                                                                      BEGIN
                                                                        dim_col := p_dim_map ->> lower(coalesce(p_dimension, ''));
                                                                          IF dim_col IS NULL THEN
                                                                              RETURN;  -- dimensão não suportada → vazio (o servidor responde "sem dados")
                                                                                END IF;
                                                                                  rank_expr := CASE WHEN lower(coalesce(p_rank_by,'value')) IN ('volume','cx9l','vol')
                                                                                                      THEN 'cx' ELSE 'fob' END;

                                                                                                        -- Até 6 filtros combinados (AND)
                                                                                                          IF p_filters IS NOT NULL AND jsonb_typeof(p_filters) = 'array' THEN
                                                                                                              FOR f IN SELECT * FROM jsonb_array_elements(p_filters)
                                                                                                                  LOOP
                                                                                                                        EXIT WHEN i >= 6;
                                                                                                                              f_col := p_dim_map ->> lower(coalesce(f->>'dim',''));
                                                                                                                                    IF f_col IS NOT NULL AND coalesce(f->>'val','') <> '' THEN
                                                                                                                                            where_f := where_f || format(' AND _market_ai_fold_text(%I::text) LIKE _market_ai_fold_text(%L)',
                                                                                                                                                                                 f_col, '%' || upper(f->>'val') || '%');
                                                                                                                                                                                         i := i + 1;
                                                                                                                                                                                               END IF;
                                                                                                                                                                                                   END LOOP;
                                                                                                                                                                                                     END IF;

                                                                                                                                                                                                       mes_where := CASE WHEN p_mes_col IS NULL THEN 'TRUE'
                                                                                                                                                                                                           ELSE format('($2 IS NULL OR _mkt_mes(%1$I::text) >= $2) AND ($3 IS NULL OR _mkt_mes(%1$I::text) <= $3)', p_mes_col) END;

                                                                                                                                                                                                             RETURN QUERY EXECUTE format($q$
                                                                                                                                                                                                                 WITH base AS (
                                                                                                                                                                                                                       SELECT %1$I::text AS ent,
                                                                                                                                                                                                                                    _mkt_num(%2$I::text) AS fob,
                                                                                                                                                                                                                                                 _mkt_num(%3$I::text) AS cx
                                                                                                                                                                                                                                                       FROM %4$I
                                                                                                                                                                                                                                                             WHERE ($1 IS NULL OR _mkt_num(%5$I::text)::int = $1)
                                                                                                                                                                                                                                                                     AND (%6$s)
                                                                                                                                                                                                                                                                             AND (%7$s)
                                                                                                                                                                                                                                                                                 ), agg AS (
                                                                                                                                                                                                                                                                                       SELECT ent, SUM(fob) AS fob, SUM(cx) AS cx FROM base GROUP BY ent
                                                                                                                                                                                                                                                                                           ), tot AS (
                                                                                                                                                                                                                                                                                                 SELECT NULLIF(SUM(%8$s), 0) AS t FROM agg
                                                                                                                                                                                                                                                                                                     )
                                                                                                                                                                                                                                                                                                         SELECT (row_number() OVER (ORDER BY agg.%8$s DESC))::int,
                                                                                                                                                                                                                                                                                                                    COALESCE(NULLIF(trim(agg.ent), ''), 'Outros (sem especificação)'),
                                                                                                                                                                                                                                                                                                                               round(agg.%8$s / tot.t * 100, 1),
                                                                                                                                                                                                                                                                                                                                          CASE WHEN agg.cx > 0 THEN round(agg.fob / agg.cx, 1) ELSE NULL END,
                                                                                                                                                                                                                                                                                                                                                     round(agg.cx, 1)
                                                                                                                                                                                                                                                                                                                                                         FROM agg, tot
                                                                                                                                                                                                                                                                                                                                                             ORDER BY agg.%8$s DESC
                                                                                                                                                                                                                                                                                                                                                                 LIMIT $4
                                                                                                                                                                                                                                                                                                                                                                   $q$, dim_col, p_fob_col, p_vol_col, p_table, p_ano_col, mes_where, where_f, rank_expr)
                                                                                                                                                                                                                                                                                                                                                                     USING p_ano, p_mes, p_mes_fim, COALESCE(p_top_n, 15);
                                                                                                                                                                                                                                                                                                                                                                     END;
                                                                                                                                                                                                                                                                                                                                                                     $_$;


--
-- Name: _mkt_mes("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_mkt_mes"("v" "text") RETURNS integer
    LANGUAGE "plpgsql" IMMUTABLE
    AS $_$
                      DECLARE
                        s text := upper(trim(coalesce(v, '')));
                          c int;
                          BEGIN
                            IF s = '' THEN RETURN NULL; END IF;
                              c := ascii(s);
                                IF c >= 65 AND c <= 76 THEN RETURN c - 64; END IF;  -- A..L → 1..12
                                  RETURN CASE WHEN s ~ '^[0-9]{1,2}$' AND s::int BETWEEN 1 AND 12 THEN s::int ELSE NULL END;
                                  EXCEPTION WHEN others THEN
                                    RETURN NULL;
                                    END $_$;


--
-- Name: _mkt_num("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_mkt_num"("v" "text") RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE
    AS $$
DECLARE
  s text;
    parts text[];
    BEGIN
      s := regexp_replace(coalesce(v, ''), '[^0-9,.\-]', '', 'g');
        s := replace(s, ',', '.');
          parts := string_to_array(s, '.');
            IF array_length(parts, 1) > 2 THEN
                s := array_to_string(parts[1:array_length(parts,1)-1], '') || '.' || parts[array_length(parts,1)];
                  END IF;
                    RETURN COALESCE(NULLIF(s, '')::numeric, 0);
                    EXCEPTION WHEN others THEN
                      RETURN 0;
                      END $$;


--
-- Name: _norm_pais_origem("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_norm_pais_origem"("s" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT CASE UPPER(trim(s))
    WHEN 'SPAIN'          THEN 'ESPANHA'
    WHEN 'ESPAÑA'         THEN 'ESPANHA'
    WHEN 'FRANCE'         THEN 'FRANÇA'
    WHEN 'ITALY'          THEN 'ITÁLIA'
    WHEN 'ITALIA'         THEN 'ITÁLIA'
    WHEN 'GERMANY'        THEN 'ALEMANHA'
    WHEN 'AUSTRALIA'      THEN 'AUSTRÁLIA'
    WHEN 'USA'            THEN 'EUA'
    WHEN 'UNITED STATES'  THEN 'EUA'
    WHEN 'US'             THEN 'EUA'
    WHEN 'ENGLAND'        THEN 'REINO UNIDO'
    WHEN 'UK'             THEN 'REINO UNIDO'
    WHEN 'UNITED KINGDOM' THEN 'REINO UNIDO'
    WHEN 'NEW ZEALAND'    THEN 'NOVA ZELÂNDIA'
    WHEN 'SOUTH AFRICA'   THEN 'ÁFRICA DO SUL'
    WHEN 'AUSTRIA'        THEN 'ÁUSTRIA'
    WHEN 'HUNGARY'        THEN 'HUNGRIA'
    WHEN 'GREECE'         THEN 'GRÉCIA'
    WHEN 'COLOMBIA'       THEN 'COLÔMBIA'
    WHEN 'MEXICO'         THEN 'MÉXICO'
    WHEN 'PERU'           THEN 'PERU'
    WHEN 'PANAMA'         THEN 'PANAMÁ'
    ELSE COALESCE(trim(s), 'N/D')
  END;
$$;


--
-- Name: _norm_seg("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_norm_seg"("s" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $_$
  SELECT CASE
    WHEN s IS NULL OR trim(s) = '' THEN 'N/D'
    WHEN trim(s) ~* '^[A-J]\s*[-–]\s*(FROM|DE)\s*US\$'
    THEN
      UPPER(LEFT(trim(s), 1)) || ' — US$' ||
      regexp_replace(
        regexp_replace(
          regexp_replace(trim(s),
            '^[A-J]\s*[-–]\s*(FROM|DE)\s*US\$\s*', '', 'i'),
          '\s*(TO|A|ATÉ)\s*US\$\s*', '–US$', 'i'),
        '\s*(/C[Xx]?[89]L.*)?$',
        '/C9L')
    ELSE trim(s)
  END;
$_$;


--
-- Name: _parse_num("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_parse_num"("v" "text") RETURNS numeric
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT COALESCE(
    NULLIF(REPLACE(REPLACE(COALESCE(trim(v), '0'), '.', ''), ',', '.'), '')::numeric,
    0
  );
$$;


--
-- Name: _retail_num("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_retail_num"("v" "text") RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE
    AS $$
BEGIN
  IF v IS NULL OR btrim(v) = '' OR btrim(v) = '-' THEN RETURN NULL; END IF;
  RETURN replace(replace(btrim(v), '.', ''), ',', '.')::numeric;
EXCEPTION WHEN OTHERS THEN
  -- fallback: tenta só trocar vírgula por ponto (valores sem separador de milhar)
  BEGIN
    RETURN replace(btrim(v), ',', '.')::numeric;
  EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
  END;
END $$;


--
-- Name: _trg_decrement_post_comments(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_trg_decrement_post_comments"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
  UPDATE posts SET comments_count = GREATEST(0, comments_count - 1) WHERE id = OLD.post_id;
  RETURN OLD;
END;
$$;


--
-- Name: _trg_increment_post_comments(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."_trg_increment_post_comments"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
  UPDATE posts SET comments_count = GREATEST(0, comments_count + 1) WHERE id = NEW.post_id;
  RETURN NEW;
END;
$$;


--
-- Name: add_group_owner_as_member(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."add_group_owner_as_member"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  INSERT INTO group_members (group_id, user_id, role)
  VALUES (NEW.id, NEW.owner_id, 'admin')
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;


--
-- Name: append_market_ai_validation_receipt("uuid", "uuid", "jsonb"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."append_market_ai_validation_receipt"("p_session_id" "uuid", "p_user_id" "uuid", "p_receipt" "jsonb") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

                                    SELECT COALESCE(
                                        jsonb_agg(entry ORDER BY ordinality),
                                            '[]'::jsonb
                                              )
                                                INTO updated_receipts
                                                  FROM (
                                                      SELECT entry, ordinality
                                                          FROM jsonb_array_elements(
                                                                COALESCE(
                                                                        current_filtros -> '_marketAiValidationReceipts',
                                                                                '[]'::jsonb
                                                                                      ) || jsonb_build_array(p_receipt)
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


--
-- Name: auto_add_group_owner(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."auto_add_group_owner"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Add owner to group_members (personal identity, company_page_id = null)
  INSERT INTO public.group_members (group_id, user_id, role, company_page_id)
  VALUES (NEW.id, NEW.owner_id, 'owner', null)
  ON CONFLICT (group_id, user_id, company_page_id) DO NOTHING;

  -- Add owner to conversation_participants only when the conversation already
  -- exists (guards against FK violation if called in an unexpected order).
  INSERT INTO public.conversation_participants (conversation_id, user_id, company_page_id)
  SELECT NEW.id, NEW.owner_id, null
  WHERE EXISTS (SELECT 1 FROM public.conversations WHERE id = NEW.id)
  ON CONFLICT (conversation_id, user_id, company_page_id) DO NOTHING;

  RETURN NEW;
END;
$$;


--
-- Name: bump_market_ai_session_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."bump_market_ai_session_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
  UPDATE public.market_ai_sessions
    SET updated_at = now()
  WHERE id = NEW.session_id;
  RETURN NEW;
END;
$$;


--
-- Name: consume_ai_search_credit("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."consume_ai_search_credit"("p_user_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_row ai_search_credits%ROWTYPE;
BEGIN
  PERFORM sync_paid_plan_ai_credits(p_user_id);
  UPDATE ai_search_credits
  SET credits_remaining = credits_remaining - 1,
      updated_at = NOW()
  WHERE user_id = p_user_id AND credits_remaining > 0
  RETURNING * INTO v_row;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'credits_remaining', v_row.credits_remaining,
    'credits_total', v_row.credits_total
  );
END;
$$;


--
-- Name: consume_ia_credit("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."consume_ia_credit"("p_user_id" "uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  v_remaining INT;
BEGIN
  -- Decremento condicional atômico; avulsos são clampados ao novo saldo
  UPDATE ai_ia_credits SET
    credits_remaining = credits_remaining - 1,
    one_time_credits  = LEAST(one_time_credits, credits_remaining - 1),
    updated_at        = NOW()
  WHERE user_id = p_user_id AND credits_remaining > 0
  RETURNING credits_remaining INTO v_remaining;

  IF v_remaining IS NULL THEN
    RETURN -1; -- sem créditos (ou linha inexistente)
  END IF;
  RETURN v_remaining;
END;
$$;


--
-- Name: create_notification("uuid", "uuid", "text", "uuid", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."create_notification"("p_user_id" "uuid", "p_actor_id" "uuid", "p_type" "text", "p_post_id" "uuid" DEFAULT NULL::"uuid", "p_message" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF p_user_id IS NOT NULL AND p_user_id != p_actor_id THEN
    INSERT INTO notifications(user_id, actor_id, type, post_id, message)
    VALUES (p_user_id, p_actor_id, p_type, p_post_id, p_message);
  END IF;
END;
$$;


--
-- Name: decrement_market_comment_likes("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."decrement_market_comment_likes"("p_comment_id" "uuid") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  UPDATE public.market_post_comments
     SET likes_count = GREATEST(0, likes_count - 1)
   WHERE id = p_comment_id;
$$;


--
-- Name: decrement_post_comments("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."decrement_post_comments"("p_post_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE posts SET comments_count = GREATEST(0, comments_count - 1) WHERE id = p_post_id;
END;
$$;


--
-- Name: decrement_post_likes("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."decrement_post_likes"("p_post_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE posts SET likes_count = GREATEST(0, likes_count - 1) WHERE id = p_post_id;
END;
$$;


--
-- Name: get_conversation_messages("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."get_conversation_messages"("p_conversation_id" "uuid") RETURNS TABLE("id" "uuid", "conversation_id" "uuid", "sender_id" "uuid", "content" "text", "created_at" timestamp with time zone, "sender_name" "text", "sender_avatar" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Security check: only participants can read the conversation's messages
  IF NOT EXISTS (
    SELECT 1 FROM conversation_participants
    WHERE conversation_id = p_conversation_id
      AND user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'access denied';
  END IF;

  RETURN QUERY
  SELECT
    m.id,
    m.conversation_id,
    m.sender_id,
    m.content,
    m.created_at,
    p.full_name  AS sender_name,
    p.avatar_url AS sender_avatar
  FROM messages m
  LEFT JOIN profiles p ON p.id = m.sender_id
  WHERE m.conversation_id = p_conversation_id
  ORDER BY m.created_at ASC;
END;
$$;


--
-- Name: get_conversation_other_participant("uuid", "uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."get_conversation_other_participant"("p_conversation_id" "uuid", "p_current_user_id" "uuid") RETURNS TABLE("user_id" "uuid")
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT cp.user_id
  FROM conversation_participants cp
  WHERE cp.conversation_id = p_conversation_id
    AND cp.user_id != p_current_user_id
  LIMIT 1;
$$;


--
-- Name: get_digest_recipients(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."get_digest_recipients"() RETURNS TABLE("id" "uuid", "email" "text", "full_name" "text", "username" "text", "plan" "text", "created_at" timestamp with time zone, "brevo_contact_synced_at" timestamp with time zone)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT p.id, u.email, p.full_name, p.username, p.plan, p.created_at, p.brevo_contact_synced_at
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE u.email_confirmed_at IS NOT NULL
    AND p.notif_email IS TRUE
    AND COALESCE(p.is_banned, false) = false
    AND u.email IS NOT NULL;
$$;


--
-- Name: get_direct_conversation("uuid", "uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."get_direct_conversation"("p_user1" "uuid", "p_user2" "uuid") RETURNS "uuid"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT my_cp.conversation_id
  FROM conversation_participants my_cp
  JOIN conversation_participants other_cp
    ON other_cp.conversation_id = my_cp.conversation_id
   AND other_cp.user_id = p_user2
  WHERE my_cp.user_id = p_user1
  LIMIT 1;
$$;


--
-- Name: get_direct_conversation("uuid", "uuid", "uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."get_direct_conversation"("p_user1" "uuid", "p_user2" "uuid", "p_company_page_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select c.id
  from   public.conversations c
  join   public.conversation_participants cp1
           on cp1.conversation_id = c.id and cp1.user_id = p_user1
  join   public.conversation_participants cp2
           on cp2.conversation_id = c.id and cp2.user_id = p_user2
  where  c.is_group = false
    and  (
           (p_company_page_id is null     and c.company_page_id is null)
           or
           (p_company_page_id is not null and c.company_page_id = p_company_page_id)
         )
  limit 1;
$$;


--
-- Name: get_group_member_count("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."get_group_member_count"("p_group_id" "uuid") RETURNS bigint
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT COUNT(*) FROM group_members WHERE group_id = p_group_id;
$$;


--
-- Name: get_my_conversations_participants("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."get_my_conversations_participants"("p_user_id" "uuid") RETURNS TABLE("conversation_id" "uuid", "other_user_id" "uuid", "my_accepted" boolean)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT
    my_cp.conversation_id,
    other_cp.user_id  AS other_user_id,
    my_cp.accepted    AS my_accepted
  FROM conversation_participants my_cp
  LEFT JOIN conversation_participants other_cp
    ON other_cp.conversation_id = my_cp.conversation_id
   AND other_cp.user_id != p_user_id
  WHERE my_cp.user_id = p_user_id;
$$;


--
-- Name: get_opportunity_applicants("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."get_opportunity_applicants"("p_opportunity_id" "uuid") RETURNS TABLE("id" "uuid", "applicant_id" "uuid", "cv_url" "text", "message" "text", "status" "text", "created_at" timestamp with time zone, "full_name" "text", "avatar_url" "text", "headline" "text", "username" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  SELECT
    oa.id,
    oa.applicant_id,
    oa.cv_url,
    oa.message,
    COALESCE(oa.status, 'pending') as status,
    oa.created_at,
    p.full_name::text,
    p.avatar_url::text,
    p.headline::text,
    p.username::text
  FROM opportunity_applications oa
  LEFT JOIN profiles p ON p.id = oa.applicant_id
  WHERE oa.opportunity_id = p_opportunity_id
  ORDER BY oa.created_at DESC;
END;
$$;


--
-- Name: get_post_author("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."get_post_author"("p_post_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE v_user_id uuid;
BEGIN
  SELECT user_id INTO v_user_id FROM posts WHERE id = p_post_id;
  RETURN v_user_id;
END;
$$;


--
-- Name: get_welcome_pending(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."get_welcome_pending"("p_limit" integer DEFAULT 100) RETURNS TABLE("id" "uuid", "email" "text", "full_name" "text", "username" "text", "plan" "text", "created_at" timestamp with time zone)
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT p.id, u.email, p.full_name, p.username, p.plan, p.created_at
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE u.email_confirmed_at IS NOT NULL
    AND p.welcome_email_sent_at IS NULL
    AND u.email IS NOT NULL
  ORDER BY u.email_confirmed_at ASC
  LIMIT p_limit;
$$;


--
-- Name: grant_one_time_ia_credits("uuid", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."grant_one_time_ia_credits"("p_user_id" "uuid", "p_qty" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
  UPDATE ai_ia_credits SET
    credits_remaining           = credits_remaining + p_qty,
    one_time_credits            = one_time_credits + p_qty,
    one_time_credits_expires_at = NOW() + INTERVAL '1 year',
    updated_at                  = NOW()
  WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ai_ia_credits row missing for user %', p_user_id;
  END IF;
END;
$$;


--
-- Name: grant_one_time_search_credits("uuid", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."grant_one_time_search_credits"("p_user_id" "uuid", "p_qty" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF p_qty <= 0 THEN RAISE EXCEPTION 'Credit quantity must be positive'; END IF;
  PERFORM sync_paid_plan_ai_credits(p_user_id);
  UPDATE ai_search_credits
  SET credits_remaining = credits_remaining + p_qty,
      updated_at = NOW()
  WHERE user_id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Search credit row missing for user %', p_user_id; END IF;
END;
$$;


--
-- Name: grant_referral_ia_credits(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."grant_referral_ia_credits"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
  IF NEW.invited_by_id IS NOT NULL THEN
    INSERT INTO public.ai_ia_credits (user_id, credits_remaining, credits_total, period_start)
    VALUES (NEW.invited_by_id, 5, 5, CURRENT_DATE)
    ON CONFLICT (user_id) DO UPDATE SET
      credits_remaining = public.ai_ia_credits.credits_remaining + 5,
      credits_total     = public.ai_ia_credits.credits_total + 5,
      updated_at        = now();
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: handle_new_user(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  base_name   text;
  base_uname  text;
  final_uname text;
  suffix      int := 0;
BEGIN
  -- Nome completo preferido; fallback = parte local do e-mail
  base_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    split_part(new.email, '@', 1)
  );

  -- Username: apenas letras e números, lower-case, máx 30 chars
  base_uname := substring(
    lower(regexp_replace(base_name, '[^a-zA-Z0-9]', '', 'g')),
    1, 30
  );

  -- Garante pelo menos 4 chars para evitar usernames triviais
  IF length(base_uname) < 4 THEN
    base_uname := 'user' || base_uname;
  END IF;

  final_uname := base_uname;

  -- Loop até achar username disponível (máx 9999 tentativas)
  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE username = final_uname) LOOP
    suffix := suffix + 1;
    final_uname := substring(base_uname, 1, 26) || suffix::text;
    IF suffix > 9999 THEN
      final_uname := base_uname || floor(random() * 1000000)::text;
      EXIT;
    END IF;
  END LOOP;

  INSERT INTO public.profiles (id, full_name, username)
  VALUES (new.id, base_name, final_uname)
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$$;


--
-- Name: increment_article_views("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."increment_article_views"("p_article_id" "uuid") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  UPDATE public.articles SET views_count = views_count + 1 WHERE id = p_article_id;
$$;


--
-- Name: increment_market_comment_likes("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."increment_market_comment_likes"("p_comment_id" "uuid") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  UPDATE public.market_post_comments
     SET likes_count = likes_count + 1
   WHERE id = p_comment_id;
$$;


--
-- Name: increment_opportunity_views("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."increment_opportunity_views"("p_opportunity_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE opportunities SET view_count = view_count + 1 WHERE id = p_opportunity_id;
END;
$$;


--
-- Name: increment_post_comments("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."increment_post_comments"("p_post_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE posts SET comments_count = comments_count + 1 WHERE id = p_post_id;
END;
$$;


--
-- Name: increment_post_likes("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."increment_post_likes"("p_post_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE posts SET likes_count = likes_count + 1 WHERE id = p_post_id;
END;
$$;


--
-- Name: increment_view_count("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."increment_view_count"("post_id" "uuid") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  update public.posts
  set view_count = view_count + 1
  where id = post_id;
$$;


--
-- Name: is_company_page_admin("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."is_company_page_admin"("p_company_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.company_page_admins
    WHERE company_id = p_company_id
      AND user_id = auth.uid()
  );
$$;


--
-- Name: is_conversation_participant("uuid", "uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."is_conversation_participant"("p_conversation_id" "uuid", "p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
    from   public.conversation_participants cp
    where  cp.conversation_id = p_conversation_id
      and  cp.user_id         = p_user_id
  );
$$;


SET default_tablespace = '';

SET default_table_access_method = "heap";

--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."profiles" (
    "id" "uuid" NOT NULL,
    "full_name" "text",
    "username" "text",
    "avatar_url" "text",
    "bio" "text",
    "headline" "text",
    "location" "text",
    "plan" "text" DEFAULT 'gratuito'::"text" NOT NULL,
    "certifications" "text"[] DEFAULT '{}'::"text"[],
    "areas_of_expertise" "text"[] DEFAULT '{}'::"text"[],
    "followers_count" integer DEFAULT 0 NOT NULL,
    "following_count" integer DEFAULT 0 NOT NULL,
    "connections_count" integer DEFAULT 0 NOT NULL,
    "is_admin" boolean DEFAULT false NOT NULL,
    "is_banned" boolean DEFAULT false NOT NULL,
    "is_shadowbanned" boolean DEFAULT false NOT NULL,
    "courtesy_until" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "position" "text",
    "company" "text",
    "areas" "text"[] DEFAULT '{}'::"text"[],
    "profile_type" "text" DEFAULT 'pessoa'::"text",
    "user_id" "uuid",
    "website" "text",
    "linkedin" "text",
    "instagram" "text",
    "is_public" boolean DEFAULT true NOT NULL,
    "phone" "text",
    "invited_by_id" "uuid",
    "referral_code" "text",
    "stripe_customer_id" "text",
    "stripe_subscription_id" "text",
    "stripe_subscription_status" "text",
    "stripe_current_period_end" timestamp with time zone,
    "notif_feed" boolean DEFAULT true NOT NULL,
    "notif_msgs" boolean DEFAULT true NOT NULL,
    "notif_oport" boolean DEFAULT true NOT NULL,
    "notif_email" boolean DEFAULT true NOT NULL,
    "allow_messages" boolean DEFAULT true NOT NULL,
    "show_connections" boolean DEFAULT true NOT NULL,
    "reveal_credits_override" integer,
    "commission_override" numeric(5,2),
    "country" "text",
    "annual_plan" "text",
    "annual_plan_expires_at" timestamp with time zone,
    "billing_day" integer,
    "cover_url" "text",
    "welcome_email_sent_at" timestamp with time zone,
    "brevo_contact_synced_at" timestamp with time zone,
    "email" "text",
    "admin_link_ref" "text",
    "can_post_articles" boolean DEFAULT false NOT NULL,
    "signup_utm_source" "text",
    "signup_utm_medium" "text",
    "signup_utm_campaign" "text",
    "signup_utm_term" "text",
    "signup_utm_content" "text",
    "signup_ref_page" "text",
    "platform" "text",
    "lang" "text" DEFAULT 'pt'::"text" NOT NULL,
    CONSTRAINT "profiles_commission_override_check" CHECK ((("commission_override" IS NULL) OR (("commission_override" >= (0)::numeric) AND ("commission_override" <= (100)::numeric)))),
    CONSTRAINT "profiles_lang_check" CHECK (("lang" = ANY (ARRAY['pt'::"text", 'en'::"text", 'es'::"text", 'it'::"text", 'fr'::"text"]))),
    CONSTRAINT "profiles_stripe_subscription_status_check" CHECK ((("stripe_subscription_status" = ANY (ARRAY['active'::"text", 'trialing'::"text", 'past_due'::"text", 'canceled'::"text", 'incomplete'::"text", 'incomplete_expired'::"text", 'unpaid'::"text"])) OR ("stripe_subscription_status" IS NULL)))
);


--
-- Name: COLUMN "profiles"."invited_by_id"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN "public"."profiles"."invited_by_id" IS 'The user who invited this person via a referral code (set at registration).';


--
-- Name: COLUMN "profiles"."commission_override"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN "public"."profiles"."commission_override" IS 'Comissão manual em % para representantes. NULL = usar tier automático (10/15/20%). Preenchido = sobrescreve o tier.';


--
-- Name: COLUMN "profiles"."billing_day"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN "public"."profiles"."billing_day" IS 'Day-of-month when the Stripe subscription renews (1–31). NULL for free users (resets on the 1st).';


--
-- Name: is_plan_active("public"."profiles"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."is_plan_active"("p" "public"."profiles") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select (
    -- Active Stripe subscription
    p.stripe_subscription_status in ('active', 'trialing')
    or
    -- Manual courtesy grant that has not expired
    (p.courtesy_until is not null and p.courtesy_until > now())
  )
$$;


--
-- Name: market_ai_aggregates_exp_argentina("text", "text"[], integer, integer, integer, integer, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_aggregates_exp_argentina"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text") RETURNS TABLE("dimension" "text", "total_entities" bigint, "market_avg_price" numeric, "total_fob" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM("U$S FOB"::text), '')::numeric, 0) AS fob,
    COALESCE(NULLIF(TRIM("C9L"::text),     '')::numeric, 0) AS cx9l,
    COALESCE(NULLIF(TRIM("Exportador"::text),       ''), 'N/D') AS exportador,
    COALESCE(NULLIF(TRIM("País de Destino"::text),  ''), 'N/D') AS pais_destino,
    COALESCE(NULLIF(TRIM("TIPO"::text),             ''), 'N/D') AS tipo,
    COALESCE(NULLIF(TRIM("SEG PREÇO"::text),        ''), 'N/D') AS segmento,
    COALESCE(NULLIF(TRIM("GARRAFA"::text),          ''), 'N/D') AS garrafa
  FROM "EXP_ARGENTINA"
  WHERE COALESCE(NULLIF(TRIM("U$S FOB"::text), '')::numeric, 0) > 0
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
    AND (p_ano_corte IS NULL OR NULLIF(TRIM("ANO"::text), '')::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR NULLIF(TRIM("ANO"::text), '')::int <= p_ano_fim)
    AND (p_mes_min   IS NULL OR _mes_num("Data"::text) >= p_mes_min)
    AND (p_mes_max   IS NULL OR _mes_num("Data"::text) <= p_mes_max)
),
mkt AS (SELECT SUM(fob) AS tf, SUM(cx9l) AS tv FROM base)
SELECT 'exportador'::text, COUNT(DISTINCT exportador),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE exportador IS NOT NULL
UNION ALL
SELECT 'pais_destino', COUNT(DISTINCT pais_destino),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE pais_destino IS NOT NULL
UNION ALL
SELECT 'tipo', COUNT(DISTINCT tipo),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE tipo IS NOT NULL
UNION ALL
SELECT 'segmento', COUNT(DISTINCT segmento),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE segmento IS NOT NULL
UNION ALL
SELECT 'garrafa', COUNT(DISTINCT garrafa),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE garrafa IS NOT NULL;
$_$;


--
-- Name: market_ai_aggregates_exp_brasil("text", "text"[], integer, integer, integer, integer, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_aggregates_exp_brasil"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text") RETURNS TABLE("dimension" "text", "total_entities" bigint, "market_avg_price" numeric, "total_fob" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE("FOB U$S"::numeric, 0)                        AS fob,
    COALESCE(NULLIF(TRIM("CX-9L"::text), '')::numeric, 0)  AS cx9l,
    COALESCE(NULLIF(TRIM("DESTINO"::text),   ''), 'N/D')   AS pais_destino,
    COALESCE(NULLIF(TRIM("TIPO"::text),      ''), 'N/D')   AS tipo,
    COALESCE(NULLIF(TRIM("SEG PRECO"::text), ''), 'N/D')   AS segmento,
    COALESCE(NULLIF(TRIM("ESTADO"::text),    ''), 'N/D')   AS estado,
    COALESCE(NULLIF(TRIM("PORTO"::text),     ''), 'N/D')   AS porto
  FROM "EXP_BRASIL"
  WHERE COALESCE("FOB U$S"::numeric, 0) > 0
    AND (p_produtos   IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
    AND (p_ano_corte  IS NULL OR "ANO"::int                 >= p_ano_corte)
    AND (p_ano_fim    IS NULL OR "ANO"::int                 <= p_ano_fim)
    AND (p_mes_min    IS NULL OR _mes_num("MES"::text)      >= p_mes_min)
    AND (p_mes_max    IS NULL OR _mes_num("MES"::text)      <= p_mes_max)
),
mkt AS (SELECT SUM(fob) AS tf, SUM(cx9l) AS tv FROM base)
SELECT 'pais_destino'::text, COUNT(DISTINCT pais_destino),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE pais_destino IS NOT NULL
UNION ALL
SELECT 'tipo', COUNT(DISTINCT tipo),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE tipo IS NOT NULL
UNION ALL
SELECT 'segmento', COUNT(DISTINCT segmento),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE segmento IS NOT NULL
UNION ALL
SELECT 'estado', COUNT(DISTINCT estado),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE estado IS NOT NULL
UNION ALL
SELECT 'porto', COUNT(DISTINCT porto),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE porto IS NOT NULL;
$_$;


--
-- Name: market_ai_aggregates_exp_chile("text", "text"[], integer, integer, integer, integer, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_aggregates_exp_chile"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text") RETURNS TABLE("dimension" "text", "total_entities" bigint, "market_avg_price" numeric, "total_fob" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM("U$S FOB"::text), '')::numeric, 0) AS fob,
    COALESCE(NULLIF(TRIM("C9L"::text),     '')::numeric, 0) AS cx9l,
    COALESCE(NULLIF(TRIM("EXPORTER"::text),           ''), 'N/D') AS exportador,
    COALESCE(NULLIF(TRIM("DESTINATION"::text),        ''), 'N/D') AS pais_destino,
    COALESCE(NULLIF(TRIM("TYPE"::text),               ''), 'N/D') AS tipo,
    COALESCE(NULLIF(TRIM("VALUE SEGMENTATION"::text), ''), 'N/D') AS segmento,
    COALESCE(NULLIF(TRIM("GRAPE"::text),              ''), 'N/D') AS uva,
    COALESCE(NULLIF(TRIM("COLOR"::text),              ''), 'N/D') AS cor
  FROM "EXP_CHILE"
  WHERE COALESCE(NULLIF(TRIM("U$S FOB"::text), '')::numeric, 0) > 0
    AND (p_produtos  IS NULL OR TRIM("TYPE"::text) = ANY(p_produtos))
    AND (p_ano_corte IS NULL OR NULLIF(TRIM("YER"::text), '')::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR NULLIF(TRIM("YER"::text), '')::int <= p_ano_fim)
    AND (p_mes_min   IS NULL OR _mes_num("MONTH"::text) >= p_mes_min)
    AND (p_mes_max   IS NULL OR _mes_num("MONTH"::text) <= p_mes_max)
),
mkt AS (SELECT SUM(fob) AS tf, SUM(cx9l) AS tv FROM base)
SELECT 'exportador'::text, COUNT(DISTINCT exportador),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE exportador IS NOT NULL
UNION ALL
SELECT 'pais_destino', COUNT(DISTINCT pais_destino),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE pais_destino IS NOT NULL
UNION ALL
SELECT 'tipo', COUNT(DISTINCT tipo),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE tipo IS NOT NULL
UNION ALL
SELECT 'segmento', COUNT(DISTINCT segmento),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE segmento IS NOT NULL
UNION ALL
SELECT 'uva', COUNT(DISTINCT uva),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE uva IS NOT NULL
UNION ALL
SELECT 'cor', COUNT(DISTINCT cor),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE cor IS NOT NULL;
$_$;


--
-- Name: market_ai_aggregates_exp_uruguai("text", "text"[], integer, integer, integer, integer, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_aggregates_exp_uruguai"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text") RETURNS TABLE("dimension" "text", "total_entities" bigint, "market_avg_price" numeric, "total_fob" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM("U$S FOB"::text), '')::numeric, 0) AS fob,
    COALESCE(NULLIF(TRIM("C9L"::text),     '')::numeric, 0) AS cx9l,
    COALESCE(NULLIF(TRIM("Exportador"::text),      ''), 'N/D') AS exportador,
    COALESCE(NULLIF(TRIM("País de Destino"::text), ''), 'N/D') AS pais_destino,
    COALESCE(NULLIF(TRIM("TIPO"::text),            ''), 'N/D') AS tipo,
    COALESCE(NULLIF(TRIM("SEG. PREÇO"::text),      ''), 'N/D') AS segmento
  FROM "EXP_URUGUAI"
  WHERE COALESCE(NULLIF(TRIM("U$S FOB"::text), '')::numeric, 0) > 0
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
    AND (p_ano_corte IS NULL OR "ANO"::int              >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR "ANO"::int              <= p_ano_fim)
    AND (p_mes_min   IS NULL OR _mes_num("MÊS"::text)  >= p_mes_min)
    AND (p_mes_max   IS NULL OR _mes_num("MÊS"::text)  <= p_mes_max)
),
mkt AS (SELECT SUM(fob) AS tf, SUM(cx9l) AS tv FROM base)
SELECT 'exportador'::text, COUNT(DISTINCT exportador),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE exportador IS NOT NULL
UNION ALL
SELECT 'pais_destino', COUNT(DISTINCT pais_destino),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE pais_destino IS NOT NULL
UNION ALL
SELECT 'tipo', COUNT(DISTINCT tipo),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE tipo IS NOT NULL
UNION ALL
SELECT 'segmento', COUNT(DISTINCT segmento),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE segmento IS NOT NULL;
$_$;


--
-- Name: market_ai_aggregates_imp_colombia("text", "text"[], integer, integer, integer, integer, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_aggregates_imp_colombia"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text") RETURNS TABLE("dimension" "text", "total_entities" bigint, "market_avg_price" numeric, "total_fob" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM("FOB U$S"::text),   '')::numeric, 0) AS fob,
    COALESCE(NULLIF(TRIM("CXS - 9L"::text),  '')::numeric, 0) AS cx9l,
    COALESCE(NULLIF(TRIM("IMPORTADOR"::text), ''), 'N/D') AS importador,
    COALESCE(NULLIF(TRIM("FORNECEDOR"::text), ''), 'N/D') AS fornecedor,
    COALESCE(NULLIF(TRIM("PAIS ORIGEM"::text),''), 'N/D') AS pais_origem,
    COALESCE(NULLIF(TRIM("TIPO"::text),       ''), 'N/D') AS tipo,
    COALESCE(NULLIF(TRIM("SEG FOB"::text),    ''), 'N/D') AS segmento
  FROM "IMP_COLOMBIA"
  WHERE COALESCE(NULLIF(TRIM("FOB U$S"::text), '')::numeric, 0) > 0
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
    AND (p_ano_corte IS NULL OR "ANO"::int              >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR "ANO"::int              <= p_ano_fim)
    AND (p_mes_min   IS NULL OR _mes_num("MES"::text)  >= p_mes_min)
    AND (p_mes_max   IS NULL OR _mes_num("MES"::text)  <= p_mes_max)
),
mkt AS (SELECT SUM(fob) AS tf, SUM(cx9l) AS tv FROM base)
SELECT 'importador'::text, COUNT(DISTINCT importador),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE importador IS NOT NULL
UNION ALL
SELECT 'fornecedor', COUNT(DISTINCT fornecedor),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE fornecedor IS NOT NULL
UNION ALL
SELECT 'pais_origem', COUNT(DISTINCT pais_origem),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE pais_origem IS NOT NULL
UNION ALL
SELECT 'tipo', COUNT(DISTINCT tipo),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE tipo IS NOT NULL
UNION ALL
SELECT 'segmento', COUNT(DISTINCT segmento),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE segmento IS NOT NULL;
$_$;


--
-- Name: market_ai_aggregates_imp_equador("text", "text"[], integer, integer, integer, integer, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_aggregates_imp_equador"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text") RETURNS TABLE("dimension" "text", "total_entities" bigint, "market_avg_price" numeric, "total_fob" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM("FOB U$S"::text), '')::numeric, 0) AS fob,
    COALESCE(NULLIF(TRIM("C9L"::text),     '')::numeric, 0) AS cx9l,
    COALESCE(NULLIF(TRIM("IMPORTADOR"::text), ''), 'N/D') AS importador,
    COALESCE(NULLIF(TRIM("FORNECEDOR"::text), ''), 'N/D') AS fornecedor,
    COALESCE(NULLIF(TRIM("ORIGEM"::text),     ''), 'N/D') AS pais_origem,
    COALESCE(NULLIF(TRIM("TIPO"::text),       ''), 'N/D') AS tipo,
    COALESCE(NULLIF(TRIM("MARCA"::text),      ''), 'N/D') AS marcas,
    COALESCE(NULLIF(TRIM("SEG PREÇO - VINA SAN PEDRO"::text), ''), 'N/D') AS segmento
  FROM "IMP_EQUADOR"
  WHERE COALESCE(NULLIF(TRIM("FOB U$S"::text), '')::numeric, 0) > 0
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
    AND (p_ano_corte IS NULL OR "ANO"::int              >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR "ANO"::int              <= p_ano_fim)
    AND (p_mes_min   IS NULL OR _mes_num("MES"::text)  >= p_mes_min)
    AND (p_mes_max   IS NULL OR _mes_num("MES"::text)  <= p_mes_max)
),
mkt AS (SELECT SUM(fob) AS tf, SUM(cx9l) AS tv FROM base)
SELECT 'importador'::text, COUNT(DISTINCT importador),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE importador IS NOT NULL
UNION ALL
SELECT 'fornecedor', COUNT(DISTINCT fornecedor),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE fornecedor IS NOT NULL
UNION ALL
SELECT 'pais_origem', COUNT(DISTINCT pais_origem),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE pais_origem IS NOT NULL
UNION ALL
SELECT 'tipo', COUNT(DISTINCT tipo),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE tipo IS NOT NULL
UNION ALL
SELECT 'marcas', COUNT(DISTINCT marcas),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE marcas IS NOT NULL
UNION ALL
SELECT 'segmento', COUNT(DISTINCT segmento),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE segmento IS NOT NULL;
$_$;


--
-- Name: market_ai_aggregates_imp_mexico("text", "text"[], integer, integer, integer, integer, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_aggregates_imp_mexico"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text") RETURNS TABLE("dimension" "text", "total_entities" bigint, "market_avg_price" numeric, "total_fob" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM("U$S CIF"::text), '')::numeric, 0) AS fob,
    COALESCE(NULLIF(TRIM("CXS-9L"::text),  '')::numeric, 0) AS cx9l,
    COALESCE(NULLIF(TRIM("Importador"::text),     ''), 'N/D') AS importador,
    COALESCE(NULLIF(TRIM("Fornecedor"::text),     ''), 'N/D') AS fornecedor,
    COALESCE(NULLIF(TRIM("País de Orígen"::text), ''), 'N/D') AS pais_origem,
    COALESCE(NULLIF(TRIM("Tipo"::text),           ''), 'N/D') AS tipo,
    COALESCE(NULLIF(TRIM("SEG VSP"::text),        ''), 'N/D') AS segmento
  FROM "IMP_MEXICO"
  WHERE COALESCE(NULLIF(TRIM("U$S CIF"::text), '')::numeric, 0) > 0
    AND (p_produtos  IS NULL OR TRIM("Tipo"::text) = ANY(p_produtos))
    AND (p_ano_corte IS NULL OR NULLIF(TRIM("Ano"::text), '')::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR NULLIF(TRIM("Ano"::text), '')::int <= p_ano_fim)
    AND (p_mes_min   IS NULL OR _mes_num("Mês"::text) >= p_mes_min)
    AND (p_mes_max   IS NULL OR _mes_num("Mês"::text) <= p_mes_max)
),
mkt AS (SELECT SUM(fob) AS tf, SUM(cx9l) AS tv FROM base)
SELECT 'importador'::text, COUNT(DISTINCT importador),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE importador IS NOT NULL
UNION ALL
SELECT 'fornecedor', COUNT(DISTINCT fornecedor),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE fornecedor IS NOT NULL
UNION ALL
SELECT 'pais_origem', COUNT(DISTINCT pais_origem),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE pais_origem IS NOT NULL
UNION ALL
SELECT 'tipo', COUNT(DISTINCT tipo),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE tipo IS NOT NULL
UNION ALL
SELECT 'segmento', COUNT(DISTINCT segmento),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE segmento IS NOT NULL;
$_$;


--
-- Name: market_ai_aggregates_imp_panama("text", "text"[], integer, integer, integer, integer, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_aggregates_imp_panama"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text") RETURNS TABLE("dimension" "text", "total_entities" bigint, "market_avg_price" numeric, "total_fob" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM("FOB U$S"::text),   '')::numeric, 0) AS fob,
    COALESCE(NULLIF(TRIM("CXS - 9L"::text),  '')::numeric, 0) AS cx9l,
    COALESCE(NULLIF(TRIM("IMPORTADOR"::text), ''), 'N/D') AS importador,
    COALESCE(NULLIF(TRIM("FORNECEDOR"::text), ''), 'N/D') AS fornecedor,
    COALESCE(NULLIF(TRIM("PAIS ORIGEM"::text),''), 'N/D') AS pais_origem,
    COALESCE(NULLIF(TRIM("TIPO"::text),       ''), 'N/D') AS tipo,
    COALESCE(NULLIF(TRIM("SEG FOB"::text),    ''), 'N/D') AS segmento
  FROM "IMP_PANAMA"
  WHERE COALESCE(NULLIF(TRIM("FOB U$S"::text), '')::numeric, 0) > 0
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
    AND (p_ano_corte IS NULL OR "ANO"::int              >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR "ANO"::int              <= p_ano_fim)
    AND (p_mes_min   IS NULL OR _mes_num("MÊS"::text)  >= p_mes_min)
    AND (p_mes_max   IS NULL OR _mes_num("MÊS"::text)  <= p_mes_max)
),
mkt AS (SELECT SUM(fob) AS tf, SUM(cx9l) AS tv FROM base)
SELECT 'importador'::text, COUNT(DISTINCT importador),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE importador IS NOT NULL
UNION ALL
SELECT 'fornecedor', COUNT(DISTINCT fornecedor),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE fornecedor IS NOT NULL
UNION ALL
SELECT 'pais_origem', COUNT(DISTINCT pais_origem),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE pais_origem IS NOT NULL
UNION ALL
SELECT 'tipo', COUNT(DISTINCT tipo),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE tipo IS NOT NULL
UNION ALL
SELECT 'segmento', COUNT(DISTINCT segmento),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE segmento IS NOT NULL;
$_$;


--
-- Name: market_ai_aggregates_imp_peru("text", "text"[], integer, integer, integer, integer, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_aggregates_imp_peru"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text") RETURNS TABLE("dimension" "text", "total_entities" bigint, "market_avg_price" numeric, "total_fob" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM("FOB U$S"::text),  '')::numeric, 0) AS fob,
    COALESCE(NULLIF(TRIM("CX - 9L"::text),  '')::numeric, 0) AS cx9l,
    COALESCE(NULLIF(TRIM("IMPORTADOR"::text), ''), 'N/D') AS importador,
    COALESCE(NULLIF(TRIM("FORNECEDOR"::text), ''), 'N/D') AS fornecedor,
    COALESCE(NULLIF(TRIM("PAIS ORIGEM"::text),''), 'N/D') AS pais_origem,
    COALESCE(NULLIF(TRIM("TIPO"::text),       ''), 'N/D') AS tipo,
    COALESCE(NULLIF(TRIM("MARCA"::text),      ''), 'N/D') AS marcas,
    COALESCE(NULLIF(TRIM("SEG US$ / CX 9L"::text), ''), 'N/D') AS segmento
  FROM "IMP_PERU"
  WHERE COALESCE(NULLIF(TRIM("FOB U$S"::text), '')::numeric, 0) > 0
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
    AND (p_ano_corte IS NULL OR "ANO"::int              >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR "ANO"::int              <= p_ano_fim)
    AND (p_mes_min   IS NULL OR _mes_num("MÊS"::text)  >= p_mes_min)
    AND (p_mes_max   IS NULL OR _mes_num("MÊS"::text)  <= p_mes_max)
),
mkt AS (SELECT SUM(fob) AS tf, SUM(cx9l) AS tv FROM base)
SELECT 'importador'::text, COUNT(DISTINCT importador),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE importador IS NOT NULL
UNION ALL
SELECT 'fornecedor', COUNT(DISTINCT fornecedor),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE fornecedor IS NOT NULL
UNION ALL
SELECT 'pais_origem', COUNT(DISTINCT pais_origem),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE pais_origem IS NOT NULL
UNION ALL
SELECT 'tipo', COUNT(DISTINCT tipo),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE tipo IS NOT NULL
UNION ALL
SELECT 'marcas', COUNT(DISTINCT marcas),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE marcas IS NOT NULL
UNION ALL
SELECT 'segmento', COUNT(DISTINCT segmento),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE segmento IS NOT NULL;
$_$;


--
-- Name: market_ai_aggregates_imp_repdominicana("text", "text"[], integer, integer, integer, integer, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_aggregates_imp_repdominicana"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text") RETURNS TABLE("dimension" "text", "total_entities" bigint, "market_avg_price" numeric, "total_fob" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM("FOB U$S"::text),   '')::numeric, 0) AS fob,
    COALESCE(NULLIF(TRIM("CXS - 9L"::text),  '')::numeric, 0) AS cx9l,
    COALESCE(NULLIF(TRIM("IMPORTADOR"::text), ''), 'N/D') AS importador,
    COALESCE(NULLIF(TRIM("FORNECEDOR"::text), ''), 'N/D') AS fornecedor,
    COALESCE(NULLIF(TRIM("PAIS ORIGEM"::text),''), 'N/D') AS pais_origem,
    COALESCE(NULLIF(TRIM("TIPO"::text),       ''), 'N/D') AS tipo,
    COALESCE(NULLIF(TRIM("SEG FOB"::text),    ''), 'N/D') AS segmento,
    COALESCE(NULLIF(TRIM("Cor"::text),        ''), 'N/D') AS cor
  FROM "IMP_REPDOMINICANA"
  WHERE COALESCE(NULLIF(TRIM("FOB U$S"::text), '')::numeric, 0) > 0
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
    AND (p_ano_corte IS NULL OR TRIM("ANO"::text)::int      >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR TRIM("ANO"::text)::int      <= p_ano_fim)
    AND (p_mes_min   IS NULL OR _mes_num("MÊS"::text)       >= p_mes_min)
    AND (p_mes_max   IS NULL OR _mes_num("MÊS"::text)       <= p_mes_max)
),
mkt AS (SELECT SUM(fob) AS tf, SUM(cx9l) AS tv FROM base)
SELECT 'importador'::text, COUNT(DISTINCT importador),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE importador IS NOT NULL
UNION ALL
SELECT 'fornecedor', COUNT(DISTINCT fornecedor),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE fornecedor IS NOT NULL
UNION ALL
SELECT 'pais_origem', COUNT(DISTINCT pais_origem),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE pais_origem IS NOT NULL
UNION ALL
SELECT 'tipo', COUNT(DISTINCT tipo),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE tipo IS NOT NULL
UNION ALL
SELECT 'segmento', COUNT(DISTINCT segmento),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE segmento IS NOT NULL
UNION ALL
SELECT 'cor', COUNT(DISTINCT cor),
  ROUND((SELECT tf/NULLIF(tv,0) FROM mkt)::numeric,2),
  ROUND((SELECT tf FROM mkt)::numeric,2)
FROM base WHERE cor IS NOT NULL;
$_$;


--
-- Name: market_ai_distinct_tipos(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_distinct_tipos"() RETURNS TABLE("tipo" "text")
    LANGUAGE "sql" SECURITY DEFINER
    AS $$
  SELECT DISTINCT wi."TIPO" AS tipo
  FROM market_brasil_imports wi
  WHERE wi."TIPO" IS NOT NULL
  ORDER BY tipo
$$;


--
-- Name: market_ai_distinct_tipos_exp_argentina(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_distinct_tipos_exp_argentina"() RETURNS TABLE("tipo" "text")
    LANGUAGE "sql" STABLE
    AS $$
  SELECT DISTINCT REPLACE(trim("TIPO"), 'SPARKILING', 'SPARKLING') AS tipo
  FROM "EXP_ARGENTINA"
  WHERE "TIPO" IS NOT NULL AND trim("TIPO") <> ''
  ORDER BY 1;
$$;


--
-- Name: market_ai_distinct_tipos_exp_brasil(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_distinct_tipos_exp_brasil"() RETURNS TABLE("tipo" "text")
    LANGUAGE "sql" STABLE
    AS $$
  SELECT DISTINCT trim("TIPO") AS tipo FROM "EXP_BRASIL"
  WHERE "TIPO" IS NOT NULL AND trim("TIPO") <> '' ORDER BY 1;
$$;


--
-- Name: market_ai_distinct_tipos_exp_chile(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_distinct_tipos_exp_chile"() RETURNS TABLE("tipo" "text")
    LANGUAGE "sql" STABLE
    AS $_$
  SELECT DISTINCT trim("TYPE") AS tipo
  FROM "EXP_CHILE"
  WHERE "TYPE" IS NOT NULL
    AND trim("TYPE") <> ''
    AND "DATE" IS NOT NULL
    AND split_part("DATE"::text, '/', 3) ~ '^\d{4}$'
  ORDER BY 1;
$_$;


--
-- Name: market_ai_distinct_tipos_exp_uruguai(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_distinct_tipos_exp_uruguai"() RETURNS TABLE("tipo" "text")
    LANGUAGE "sql" STABLE
    AS $$
  SELECT DISTINCT trim("TIPO") AS tipo FROM "EXP_URUGUAI"
  WHERE "TIPO" IS NOT NULL AND trim("TIPO") <> '' ORDER BY 1;
$$;


--
-- Name: market_ai_distinct_tipos_imp_colombia(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_distinct_tipos_imp_colombia"() RETURNS TABLE("tipo" "text")
    LANGUAGE "sql" STABLE
    AS $$
  SELECT DISTINCT trim("TIPO") AS tipo FROM "IMP_COLOMBIA"
  WHERE "TIPO" IS NOT NULL AND trim("TIPO") <> '' ORDER BY 1;
$$;


--
-- Name: market_ai_distinct_tipos_imp_equador(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_distinct_tipos_imp_equador"() RETURNS TABLE("tipo" "text")
    LANGUAGE "sql" STABLE
    AS $$
  SELECT DISTINCT REPLACE(trim("TIPO"), 'SPARKILING', 'SPARKLING') AS tipo
  FROM "IMP_EQUADOR"
  WHERE "TIPO" IS NOT NULL AND trim("TIPO") <> ''
  ORDER BY 1;
$$;


--
-- Name: market_ai_distinct_tipos_imp_mexico(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_distinct_tipos_imp_mexico"() RETURNS TABLE("tipo" "text")
    LANGUAGE "sql" STABLE
    AS $$
  SELECT DISTINCT REPLACE(trim("Tipo"), 'SPARKILING', 'SPARKLING') AS tipo
  FROM "IMP_MEXICO"
  WHERE "Tipo" IS NOT NULL AND trim("Tipo") <> ''
  ORDER BY 1;
$$;


--
-- Name: market_ai_distinct_tipos_imp_panama(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_distinct_tipos_imp_panama"() RETURNS TABLE("tipo" "text")
    LANGUAGE "sql" STABLE
    AS $$
  SELECT DISTINCT trim("TIPO") AS tipo FROM "IMP_PANAMA"
  WHERE "TIPO" IS NOT NULL AND trim("TIPO") <> '' ORDER BY 1;
$$;


--
-- Name: market_ai_distinct_tipos_imp_peru(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_distinct_tipos_imp_peru"() RETURNS TABLE("tipo" "text")
    LANGUAGE "sql" STABLE
    AS $$
  SELECT DISTINCT REPLACE(trim("TIPO"), 'SPARKILING', 'SPARKLING') AS tipo
  FROM "IMP_PERU"
  WHERE "TIPO" IS NOT NULL AND trim("TIPO") <> ''
  ORDER BY 1;
$$;


--
-- Name: market_ai_distinct_tipos_imp_repdominicana(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_distinct_tipos_imp_repdominicana"() RETURNS TABLE("tipo" "text")
    LANGUAGE "sql" STABLE
    AS $$
  SELECT DISTINCT REPLACE(trim("TIPO"), 'SPARKILING', 'SPARKLING') AS tipo
  FROM "IMP_REPDOMINICANA"
  WHERE "TIPO" IS NOT NULL AND trim("TIPO") <> ''
  ORDER BY 1;
$$;


--
-- Name: market_ai_exact_trade_price_range("text", "text", integer, integer, integer, integer, integer, "text", "jsonb", numeric, numeric, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_exact_trade_price_range"("p_base" "text", "p_dimension" "text", "p_ano_inicio" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_rank_by" "text" DEFAULT 'value'::"text", "p_filters" "jsonb" DEFAULT '[]'::"jsonb", "p_preco_min_usd" numeric DEFAULT NULL::numeric, "p_preco_max_usd" numeric DEFAULT NULL::numeric, "p_direcao" "text" DEFAULT NULL::"text") RETURNS TABLE("rank" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "volume_cx9l" numeric)
    LANGUAGE "plpgsql" STABLE
    SET "statement_timeout" TO '120s'
    AS $_$
DECLARE
  spec record; dim_col text; filter_col text; where_filters text := 'TRUE';
  price_expr text; value_expr text; volume_expr text; year_expr text; month_where text;
  direction_where text; rank_expr text; filter_item jsonb; filter_count int := 0;
BEGIN
  IF p_preco_min_usd IS NULL OR p_preco_max_usd IS NULL
     OR p_preco_min_usd < 0 OR p_preco_max_usd < p_preco_min_usd THEN RETURN; END IF;

  SELECT * INTO spec FROM (VALUES
    ('market_global','market_global','FOB','_mg_num','FOB US$','CX9L','ANO','MÊS','IMP/EXP',
      '{"pais_origem":"País de Origem","pais_base":"país base","tipo":"DESCRICAO HTS","categoria_hts":"DESCRICAO HTS","codigo_hts":"Código HTS"}'::jsonb),
    ('market_brasil_imports','market_brasil_imports','FOB','_mkt_num','FOB US$','C9L','ANO','MÊS',NULL,
      '{"marca":"MARCA RELATORIO","rotulo":"MARCA COMPLETA","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG","uva":"UVA","regiao":"REGIAO","subregiao":"SUBREGIAO","continente":"CONTINENTE","distribuidor":"PROVÁVEL DISTRIBUIDOR","distribuicao":"DISTRIBUIÇÃO","tipo_espumantes":"TIPO ESPUMANTES","produto":"DESCRICAO_NCM"}'::jsonb),
    ('EXP_URUGUAI','EXP_URUGUAI','FOB','_mkt_num','U$S FOB','C9L','ANO','MÊS',NULL,
      '{"exportador":"Exportador","pais_destino":"País de Destino","tipo":"TIPO","segmento":"SEG. PREÇO","despachante":"Despachante"}'::jsonb),
    ('EXP_CHILE','EXP_CHILE','FOB','_mkt_num','U$S FOB','C9L','YER','MONTH',NULL,
      '{"exportador":"EXPORTER","pais_destino":"DESTINATION","tipo":"TYPE","segmento":"VALUE SEGMENTATION","uva":"GRAPE","marca":"MARCA","cor":"COLOR"}'::jsonb),
    ('EXP_ARGENTINA','EXP_ARGENTINA','FOB','_mkt_num','U$S FOB','C9L','ANO',NULL,NULL,
      '{"exportador":"Exportador","pais_destino":"País de Destino","tipo":"TIPO","segmento":"SEG PRECO","marca":"Marca ou Descricao"}'::jsonb),
    ('EXP_BRASIL','EXP_BRASIL','FOB','_mkt_num','FOB U$S','CX-9L','ANO','MES',NULL,
      '{"pais_destino":"DESTINO","tipo":"TIPO","segmento":"SEG PRECO","estado":"ESTADO"}'::jsonb),
    ('IMP_COLOMBIA','IMP_COLOMBIA','FOB','_mkt_num','FOB U$S','CXS - 9L','ANO','MES',NULL,
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR"}'::jsonb),
    ('IMP_EQUADOR','IMP_EQUADOR','FOB','_mkt_num','FOB U$S','C9L','ANO','MES',NULL,
      '{"importador":"IMPORTADOR","pais_origem":"ORIGEM","tipo":"TIPO","segmento":"SEG PREÇO - VINA SAN PEDRO","fornecedor":"FORNECEDOR","marca":"MARCA"}'::jsonb),
    ('IMP_MEXICO','IMP_MEXICO','CIF','_mkt_num','U$S CIF','CXS-9L','Ano','Mês',NULL,
      '{"importador":"Importador","pais_origem":"País de Orígen","tipo":"Tipo","segmento":"SEG VSP","fornecedor":"Fornecedor"}'::jsonb),
    ('IMP_PANAMA','IMP_PANAMA','FOB','_mkt_num','FOB U$S','CXS - 9L','ANO','MÊS',NULL,
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR"}'::jsonb),
    ('IMP_PERU','IMP_PERU','FOB','_mkt_num','FOB U$S','CX - 9L','ANO','MES',NULL,
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG US$ / CX 9L","fornecedor":"FORNECEDOR","marca":"MARCA"}'::jsonb),
    ('IMP_REPDOMINICANA','IMP_REPDOMINICANA','FOB','_mkt_num','FOB U$S','CXS - 9L','ANO','MÊS',NULL,
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR","cor":"Cor"}'::jsonb)
  ) AS registry(base_key,physical_table,price_metric,num_fn,value_col,volume_col,year_col,month_col,direction_col,dim_map)
  WHERE lower(registry.base_key) = lower(coalesce(p_base,''));
  IF spec.base_key IS NULL THEN RETURN; END IF;
  dim_col := spec.dim_map ->> lower(coalesce(p_dimension,''));
  IF dim_col IS NULL THEN RETURN; END IF;

  IF jsonb_typeof(coalesce(p_filters,'[]'::jsonb)) = 'array' THEN
    FOR filter_item IN SELECT * FROM jsonb_array_elements(p_filters) LOOP
      EXIT WHEN filter_count >= 10;
      filter_col := spec.dim_map ->> lower(coalesce(filter_item->>'dim',''));
      IF filter_col IS NOT NULL AND trim(coalesce(filter_item->>'val','')) <> '' THEN
        where_filters := where_filters || format(' AND _market_ai_fold_text(%I::text) LIKE _market_ai_fold_text(%L)',
          filter_col, '%' || upper(trim(filter_item->>'val')) || '%');
        filter_count := filter_count + 1;
      END IF;
    END LOOP;
  END IF;

  value_expr := format('%I(%I::text)',spec.num_fn,spec.value_col);
  volume_expr := format('%I(%I::text)',spec.num_fn,spec.volume_col);
  year_expr := CASE WHEN spec.base_key='market_global' THEN format('_mg_int(%I::text)',spec.year_col)
                    ELSE format('_mkt_num(%I::text)::int',spec.year_col) END;
  month_where := CASE WHEN spec.month_col IS NULL THEN 'TRUE'
    WHEN spec.base_key='market_global' THEN format('($3 IS NULL OR _mg_mes(%1$I::text) >= $3) AND ($4 IS NULL OR _mg_mes(%1$I::text) <= $4)',spec.month_col)
    ELSE format('($3 IS NULL OR _mkt_mes(%1$I::text) >= $3) AND ($4 IS NULL OR _mkt_mes(%1$I::text) <= $4)',spec.month_col) END;
  direction_where := CASE WHEN spec.direction_col IS NULL THEN 'TRUE'
    ELSE format('($8 IS NULL OR upper(%I::text) = upper($8))', spec.direction_col) END;
  rank_expr := CASE WHEN lower(coalesce(p_rank_by,'value')) IN ('volume','cx9l','vol') THEN 'cx' ELSE 'amount' END;
  price_expr := format('(%s / NULLIF(%s,0))',value_expr,volume_expr);

  RETURN QUERY EXECUTE format($sql$
    WITH base AS (
      SELECT %1$I::text AS ent, %2$s AS amount, %3$s AS cx FROM %4$I
      WHERE ($1 IS NULL OR %5$s >= $1) AND ($2 IS NULL OR %5$s <= $2) AND (%6$s)
        AND %7$s > 0 AND %8$s >= $5 AND %8$s <= $6 AND (%9$s) AND (%10$s)
    ), aggregate AS (
      SELECT ent,SUM(amount) AS amount,SUM(cx) AS cx FROM base GROUP BY ent
    ), totals AS (
      SELECT NULLIF(SUM(%11$s),0) AS total FROM aggregate
    )
    SELECT row_number() OVER (ORDER BY aggregate.%11$s DESC)::int,
           COALESCE(NULLIF(trim(aggregate.ent),''),'Outros (sem especificação)'),
           round(aggregate.%11$s/totals.total*100,1),
           CASE WHEN aggregate.cx>0 THEN round(aggregate.amount/aggregate.cx,2) ELSE NULL END,
           round(aggregate.cx,1)
    FROM aggregate,totals ORDER BY aggregate.%11$s DESC LIMIT $7
  $sql$,dim_col,value_expr,volume_expr,spec.physical_table,year_expr,month_where,
    volume_expr,price_expr,where_filters,direction_where,rank_expr)
  USING p_ano_inicio,p_ano_fim,p_mes_min,p_mes_max,p_preco_min_usd,p_preco_max_usd,
    LEAST(GREATEST(COALESCE(p_top_n,15),1),20),p_direcao;
END;
$_$;


--
-- Name: market_ai_exact_trade_totals("text", integer, integer, integer, integer, "jsonb", "text"[], numeric, numeric, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_exact_trade_totals"("p_base" "text", "p_ano_inicio" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_filters" "jsonb" DEFAULT '[]'::"jsonb", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_preco_min_usd" numeric DEFAULT NULL::numeric, "p_preco_max_usd" numeric DEFAULT NULL::numeric, "p_direcao" "text" DEFAULT NULL::"text") RETURNS TABLE("total_fob" numeric, "total_cx9l" numeric)
    LANGUAGE "plpgsql" STABLE
    SET "statement_timeout" TO '120s'
    AS $_$
DECLARE
  spec record;
  filter_item jsonb;
  filter_col text;
  filter_count int := 0;
  product text;
  product_values text[] := ARRAY[]::text[];
  where_filters text := 'TRUE';
  year_expr text;
  month_where text;
  direction_where text;
  fob_expr text;
  volume_expr text;
BEGIN
  SELECT * INTO spec FROM (VALUES
    ('market_global', 'market_global', '_mg_num', '_mg_int', '_mg_mes',
      'FOB US$', 'CX9L', 'ANO', 'MÊS', 'IMP/EXP', 'Código HTS',
      '{"pais_origem":"País de Origem","pais_base":"país base","tipo":"DESCRICAO HTS","categoria_hts":"DESCRICAO HTS","codigo_hts":"Código HTS"}'::jsonb),
    ('market_brasil_imports', 'market_brasil_imports', '_mkt_num', '_mkt_num', '_mkt_mes',
      'FOB US$', 'C9L', 'ANO', 'MÊS', NULL, 'DESCRICAO_NCM',
      '{"marca":"MARCA RELATORIO","rotulo":"MARCA COMPLETA","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG PREÇO FOB / C9L","seg":"SEG","uva":"UVA","regiao":"REGIAO","subregiao":"SUBREGIAO","continente":"CONTINENTE","distribuidor":"PROVÁVEL DISTRIBUIDOR","importador":"PROVÁVEL DISTRIBUIDOR","distribuicao":"DISTRIBUIÇÃO","tipo_espumantes":"TIPO ESPUMANTES","produto":"DESCRICAO_NCM","descricao_ncm":"DESCRICAO_NCM","formato_garrafa":"LITRO / GF"}'::jsonb),
    ('EXP_URUGUAI', 'EXP_URUGUAI', '_mkt_num', '_mkt_num', '_mkt_mes',
      'U$S FOB', 'C9L', 'ANO', 'MÊS', NULL, 'TIPO',
      '{"exportador":"Exportador","pais_destino":"País de Destino","tipo":"TIPO","segmento":"SEG. PREÇO","despachante":"Despachante"}'::jsonb),
    ('EXP_CHILE', 'EXP_CHILE', '_mkt_num', '_mkt_num', '_mkt_mes',
      'U$S FOB', 'C9L', 'YER', 'MONTH', NULL, 'TYPE',
      '{"exportador":"EXPORTER","pais_destino":"DESTINATION","tipo":"TYPE","segmento":"VALUE SEGMENTATION","uva":"GRAPE","marca":"MARCA","cor":"COLOR"}'::jsonb),
    ('EXP_ARGENTINA', 'EXP_ARGENTINA', '_mkt_num', '_mkt_num', NULL,
      'U$S FOB', 'C9L', 'ANO', NULL, NULL, 'TIPO',
      '{"exportador":"Exportador","pais_destino":"País de Destino","tipo":"TIPO","segmento":"SEG PRECO","marca":"Marca ou Descricao"}'::jsonb),
    ('EXP_BRASIL', 'EXP_BRASIL', '_mkt_num', '_mkt_num', '_mkt_mes',
      'FOB U$S', 'CX-9L', 'ANO', 'MES', NULL, 'TIPO',
      '{"pais_destino":"DESTINO","tipo":"TIPO","segmento":"SEG PRECO","estado":"ESTADO"}'::jsonb),
    ('IMP_COLOMBIA', 'IMP_COLOMBIA', '_mkt_num', '_mkt_num', '_mkt_mes',
      'FOB U$S', 'CXS - 9L', 'ANO', 'MES', NULL, 'TIPO',
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR"}'::jsonb),
    ('IMP_EQUADOR', 'IMP_EQUADOR', '_mkt_num', '_mkt_num', '_mkt_mes',
      'FOB U$S', 'C9L', 'ANO', 'MES', NULL, 'TIPO',
      '{"importador":"IMPORTADOR","pais_origem":"ORIGEM","tipo":"TIPO","segmento":"SEG PREÇO - VINA SAN PEDRO","fornecedor":"FORNECEDOR","marca":"MARCA"}'::jsonb),
    ('IMP_MEXICO', 'IMP_MEXICO', '_mkt_num', '_mkt_num', '_mkt_mes',
      'U$S CIF', 'CXS-9L', 'Ano', 'Mês', NULL, 'Tipo',
      '{"importador":"Importador","pais_origem":"País de Orígen","tipo":"Tipo","segmento":"SEG VSP","fornecedor":"Fornecedor"}'::jsonb),
    ('IMP_PANAMA', 'IMP_PANAMA', '_mkt_num', '_mkt_num', '_mkt_mes',
      'FOB U$S', 'CXS - 9L', 'ANO', 'MÊS', NULL, 'TIPO',
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR"}'::jsonb),
    ('IMP_PERU', 'IMP_PERU', '_mkt_num', '_mkt_num', '_mkt_mes',
      'FOB U$S', 'CX - 9L', 'ANO', 'MES', NULL, 'TIPO',
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG US$ / CX 9L","fornecedor":"FORNECEDOR","marca":"MARCA"}'::jsonb),
    ('IMP_REPDOMINICANA', 'IMP_REPDOMINICANA', '_mkt_num', '_mkt_num', '_mkt_mes',
      'FOB U$S', 'CXS - 9L', 'ANO', 'MÊS', NULL, 'TIPO',
      '{"importador":"IMPORTADOR","pais_origem":"PAIS ORIGEM","tipo":"TIPO","segmento":"SEG FOB","fornecedor":"FORNECEDOR","cor":"Cor"}'::jsonb)
  ) AS registry(
    base_key, physical_table, number_fn, year_fn, month_fn,
    fob_col, volume_col, year_col, month_col, direction_col, product_col, dim_map
  )
  WHERE lower(registry.base_key) = lower(coalesce(p_base, ''));

  IF spec.base_key IS NULL THEN
    RAISE EXCEPTION 'Base sem totais financeiros: %', coalesce(p_base, '');
  END IF;
  IF p_preco_min_usd IS NOT NULL AND p_preco_max_usd IS NOT NULL
     AND p_preco_max_usd < p_preco_min_usd THEN
    RAISE EXCEPTION 'Faixa de preço inválida';
  END IF;

  IF jsonb_typeof(coalesce(p_filters, '[]'::jsonb)) = 'array' THEN
    FOR filter_item IN SELECT * FROM jsonb_array_elements(p_filters) LOOP
      EXIT WHEN filter_count >= CASE WHEN spec.base_key = 'market_brasil_imports' THEN 10 ELSE 6 END;
      filter_col := spec.dim_map ->> lower(coalesce(filter_item->>'dim', ''));
      IF filter_col IS NOT NULL AND trim(coalesce(filter_item->>'val', '')) <> '' THEN
        where_filters := where_filters || format(
          ' AND _market_ai_fold_text(%I::text) LIKE _market_ai_fold_text(%L)',
          filter_col,
          '%' || upper(trim(filter_item->>'val')) || '%'
        );
        filter_count := filter_count + 1;
      END IF;
    END LOOP;
  END IF;

  IF p_produtos IS NOT NULL AND cardinality(p_produtos) > 0 THEN
    FOREACH product IN ARRAY p_produtos LOOP
      CONTINUE WHEN trim(coalesce(product, '')) = '';
      product_values := array_append(product_values, format('%L', upper(trim(product))));
    END LOOP;
    IF cardinality(product_values) > 0 THEN
      where_filters := where_filters || format(
        ' AND upper(%I::text) = ANY (ARRAY[%s])',
        spec.product_col,
        array_to_string(product_values, ',')
      );
    END IF;
  END IF;

  year_expr := format('%I(%I::text)::int', spec.year_fn, spec.year_col);
  month_where := CASE WHEN spec.month_col IS NULL THEN 'TRUE'
    ELSE format(
      '($3 IS NULL OR %1$I(%2$I::text) >= $3) AND ($4 IS NULL OR %1$I(%2$I::text) <= $4)',
      spec.month_fn, spec.month_col
    )
  END;
  direction_where := CASE WHEN spec.direction_col IS NULL THEN 'TRUE'
    ELSE format('($5 IS NULL OR upper(%I::text) = upper($5))', spec.direction_col)
  END;
  fob_expr := format('%I(%I::text)', spec.number_fn, spec.fob_col);
  volume_expr := format('%I(%I::text)', spec.number_fn, spec.volume_col);

  RETURN QUERY EXECUTE format($q$
    WITH source_rows AS (
      SELECT %1$s AS fob, %2$s AS cx
      FROM %3$I
      WHERE ($1 IS NULL OR %4$s >= $1)
        AND ($2 IS NULL OR %4$s <= $2)
        AND (%5$s)
        AND (%6$s)
        AND (%7$s)
    ), scoped_rows AS (
      SELECT * FROM source_rows
      WHERE ($6 IS NULL OR fob / NULLIF(cx, 0) >= $6)
        AND ($7 IS NULL OR fob / NULLIF(cx, 0) <= $7)
    )
    SELECT COALESCE(SUM(fob), 0), COALESCE(SUM(cx), 0)
    FROM scoped_rows
  $q$, fob_expr, volume_expr, spec.physical_table, year_expr, month_where, direction_where, where_filters)
  USING p_ano_inicio, p_ano_fim, p_mes_min, p_mes_max, p_direcao, p_preco_min_usd, p_preco_max_usd;
END;
$_$;


--
-- Name: market_ai_filtered_exp_argentina("text", integer, integer, integer, integer, "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_filtered_exp_argentina"("p_dimension" "text", "p_ano" integer DEFAULT NULL::integer, "p_mes" integer DEFAULT NULL::integer, "p_mes_fim" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_rank_by" "text" DEFAULT 'value'::"text", "p_filter_dim_1" "text" DEFAULT NULL::"text", "p_filter_val_1" "text" DEFAULT NULL::"text", "p_filter_dim_2" "text" DEFAULT NULL::"text", "p_filter_val_2" "text" DEFAULT NULL::"text", "p_filter_dim_3" "text" DEFAULT NULL::"text", "p_filter_val_3" "text" DEFAULT NULL::"text", "p_filter_dim_4" "text" DEFAULT NULL::"text", "p_filter_val_4" "text" DEFAULT NULL::"text", "p_filter_dim_5" "text" DEFAULT NULL::"text", "p_filter_val_5" "text" DEFAULT NULL::"text", "p_filter_dim_6" "text" DEFAULT NULL::"text", "p_filter_val_6" "text" DEFAULT NULL::"text") RETURNS TABLE("rank" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "volume_cx9l" numeric)
    LANGUAGE "sql" STABLE
    AS $_$
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              SELECT * FROM _mkt_filtered_generic('EXP_ARGENTINA', '{"tipo": "TIPO", "marca": "Marca ou Descricao", "segmento": "SEG PRECO", "exportador": "Exportador", "pais_destino": "País de Destino"}'::jsonb, 'U$S FOB', 'C9L', 'ANO', NULL,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by, jsonb_build_array(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        jsonb_build_object('dim', p_filter_dim_1, 'val', p_filter_val_1),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              jsonb_build_object('dim', p_filter_dim_2, 'val', p_filter_val_2),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    jsonb_build_object('dim', p_filter_dim_3, 'val', p_filter_val_3),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          jsonb_build_object('dim', p_filter_dim_4, 'val', p_filter_val_4),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                jsonb_build_object('dim', p_filter_dim_5, 'val', p_filter_val_5),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      jsonb_build_object('dim', p_filter_dim_6, 'val', p_filter_val_6)));
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              $_$;


--
-- Name: market_ai_filtered_exp_brasil("text", integer, integer, integer, integer, "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_filtered_exp_brasil"("p_dimension" "text", "p_ano" integer DEFAULT NULL::integer, "p_mes" integer DEFAULT NULL::integer, "p_mes_fim" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_rank_by" "text" DEFAULT 'value'::"text", "p_filter_dim_1" "text" DEFAULT NULL::"text", "p_filter_val_1" "text" DEFAULT NULL::"text", "p_filter_dim_2" "text" DEFAULT NULL::"text", "p_filter_val_2" "text" DEFAULT NULL::"text", "p_filter_dim_3" "text" DEFAULT NULL::"text", "p_filter_val_3" "text" DEFAULT NULL::"text", "p_filter_dim_4" "text" DEFAULT NULL::"text", "p_filter_val_4" "text" DEFAULT NULL::"text", "p_filter_dim_5" "text" DEFAULT NULL::"text", "p_filter_val_5" "text" DEFAULT NULL::"text", "p_filter_dim_6" "text" DEFAULT NULL::"text", "p_filter_val_6" "text" DEFAULT NULL::"text") RETURNS TABLE("rank" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "volume_cx9l" numeric)
    LANGUAGE "sql" STABLE
    AS $_$
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              SELECT * FROM _mkt_filtered_generic('EXP_BRASIL', '{"tipo": "TIPO", "estado": "ESTADO", "segmento": "SEG PRECO", "pais_destino": "DESTINO"}'::jsonb, 'FOB U$S', 'CX-9L', 'ANO', 'MES',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by, jsonb_build_array(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        jsonb_build_object('dim', p_filter_dim_1, 'val', p_filter_val_1),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              jsonb_build_object('dim', p_filter_dim_2, 'val', p_filter_val_2),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    jsonb_build_object('dim', p_filter_dim_3, 'val', p_filter_val_3),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          jsonb_build_object('dim', p_filter_dim_4, 'val', p_filter_val_4),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                jsonb_build_object('dim', p_filter_dim_5, 'val', p_filter_val_5),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      jsonb_build_object('dim', p_filter_dim_6, 'val', p_filter_val_6)));
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              $_$;


--
-- Name: market_ai_filtered_exp_chile("text", integer, integer, integer, integer, "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_filtered_exp_chile"("p_dimension" "text", "p_ano" integer DEFAULT NULL::integer, "p_mes" integer DEFAULT NULL::integer, "p_mes_fim" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_rank_by" "text" DEFAULT 'value'::"text", "p_filter_dim_1" "text" DEFAULT NULL::"text", "p_filter_val_1" "text" DEFAULT NULL::"text", "p_filter_dim_2" "text" DEFAULT NULL::"text", "p_filter_val_2" "text" DEFAULT NULL::"text", "p_filter_dim_3" "text" DEFAULT NULL::"text", "p_filter_val_3" "text" DEFAULT NULL::"text", "p_filter_dim_4" "text" DEFAULT NULL::"text", "p_filter_val_4" "text" DEFAULT NULL::"text", "p_filter_dim_5" "text" DEFAULT NULL::"text", "p_filter_val_5" "text" DEFAULT NULL::"text", "p_filter_dim_6" "text" DEFAULT NULL::"text", "p_filter_val_6" "text" DEFAULT NULL::"text") RETURNS TABLE("rank" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "volume_cx9l" numeric)
    LANGUAGE "sql" STABLE
    AS $_$
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              SELECT * FROM _mkt_filtered_generic('EXP_CHILE', '{"cor": "COLOR", "uva": "GRAPE", "tipo": "TYPE", "marca": "MARCA", "segmento": "VALUE SEGMENTATION", "exportador": "EXPORTER", "pais_destino": "DESTINATION"}'::jsonb, 'U$S FOB', 'C9L', 'YER', 'MONTH',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by, jsonb_build_array(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        jsonb_build_object('dim', p_filter_dim_1, 'val', p_filter_val_1),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              jsonb_build_object('dim', p_filter_dim_2, 'val', p_filter_val_2),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    jsonb_build_object('dim', p_filter_dim_3, 'val', p_filter_val_3),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          jsonb_build_object('dim', p_filter_dim_4, 'val', p_filter_val_4),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                jsonb_build_object('dim', p_filter_dim_5, 'val', p_filter_val_5),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      jsonb_build_object('dim', p_filter_dim_6, 'val', p_filter_val_6)));
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              $_$;


--
-- Name: market_ai_filtered_exp_uruguai("text", integer, integer, integer, integer, "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_filtered_exp_uruguai"("p_dimension" "text", "p_ano" integer DEFAULT NULL::integer, "p_mes" integer DEFAULT NULL::integer, "p_mes_fim" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_rank_by" "text" DEFAULT 'value'::"text", "p_filter_dim_1" "text" DEFAULT NULL::"text", "p_filter_val_1" "text" DEFAULT NULL::"text", "p_filter_dim_2" "text" DEFAULT NULL::"text", "p_filter_val_2" "text" DEFAULT NULL::"text", "p_filter_dim_3" "text" DEFAULT NULL::"text", "p_filter_val_3" "text" DEFAULT NULL::"text", "p_filter_dim_4" "text" DEFAULT NULL::"text", "p_filter_val_4" "text" DEFAULT NULL::"text", "p_filter_dim_5" "text" DEFAULT NULL::"text", "p_filter_val_5" "text" DEFAULT NULL::"text", "p_filter_dim_6" "text" DEFAULT NULL::"text", "p_filter_val_6" "text" DEFAULT NULL::"text") RETURNS TABLE("rank" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "volume_cx9l" numeric)
    LANGUAGE "sql" STABLE
    AS $_$
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              SELECT * FROM _mkt_filtered_generic('EXP_URUGUAI', '{"tipo": "TIPO", "segmento": "SEG. PREÇO", "exportador": "Exportador", "despachante": "Despachante", "pais_destino": "País de Destino"}'::jsonb, 'U$S FOB', 'C9L', 'ANO', 'MÊS',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by, jsonb_build_array(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        jsonb_build_object('dim', p_filter_dim_1, 'val', p_filter_val_1),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              jsonb_build_object('dim', p_filter_dim_2, 'val', p_filter_val_2),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    jsonb_build_object('dim', p_filter_dim_3, 'val', p_filter_val_3),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          jsonb_build_object('dim', p_filter_dim_4, 'val', p_filter_val_4),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                jsonb_build_object('dim', p_filter_dim_5, 'val', p_filter_val_5),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      jsonb_build_object('dim', p_filter_dim_6, 'val', p_filter_val_6)));
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              $_$;


--
-- Name: market_ai_filtered_imp_colombia("text", integer, integer, integer, integer, "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_filtered_imp_colombia"("p_dimension" "text", "p_ano" integer DEFAULT NULL::integer, "p_mes" integer DEFAULT NULL::integer, "p_mes_fim" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_rank_by" "text" DEFAULT 'value'::"text", "p_filter_dim_1" "text" DEFAULT NULL::"text", "p_filter_val_1" "text" DEFAULT NULL::"text", "p_filter_dim_2" "text" DEFAULT NULL::"text", "p_filter_val_2" "text" DEFAULT NULL::"text", "p_filter_dim_3" "text" DEFAULT NULL::"text", "p_filter_val_3" "text" DEFAULT NULL::"text", "p_filter_dim_4" "text" DEFAULT NULL::"text", "p_filter_val_4" "text" DEFAULT NULL::"text", "p_filter_dim_5" "text" DEFAULT NULL::"text", "p_filter_val_5" "text" DEFAULT NULL::"text", "p_filter_dim_6" "text" DEFAULT NULL::"text", "p_filter_val_6" "text" DEFAULT NULL::"text") RETURNS TABLE("rank" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "volume_cx9l" numeric)
    LANGUAGE "sql" STABLE
    AS $_$
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              SELECT * FROM _mkt_filtered_generic('IMP_COLOMBIA', '{"tipo": "TIPO", "segmento": "SEG FOB", "fornecedor": "FORNECEDOR", "importador": "IMPORTADOR", "pais_origem": "PAIS ORIGEM"}'::jsonb, 'FOB U$S', 'CXS - 9L', 'ANO', 'MES',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by, jsonb_build_array(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        jsonb_build_object('dim', p_filter_dim_1, 'val', p_filter_val_1),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              jsonb_build_object('dim', p_filter_dim_2, 'val', p_filter_val_2),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    jsonb_build_object('dim', p_filter_dim_3, 'val', p_filter_val_3),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          jsonb_build_object('dim', p_filter_dim_4, 'val', p_filter_val_4),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                jsonb_build_object('dim', p_filter_dim_5, 'val', p_filter_val_5),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      jsonb_build_object('dim', p_filter_dim_6, 'val', p_filter_val_6)));
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              $_$;


--
-- Name: market_ai_filtered_imp_equador("text", integer, integer, integer, integer, "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_filtered_imp_equador"("p_dimension" "text", "p_ano" integer DEFAULT NULL::integer, "p_mes" integer DEFAULT NULL::integer, "p_mes_fim" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_rank_by" "text" DEFAULT 'value'::"text", "p_filter_dim_1" "text" DEFAULT NULL::"text", "p_filter_val_1" "text" DEFAULT NULL::"text", "p_filter_dim_2" "text" DEFAULT NULL::"text", "p_filter_val_2" "text" DEFAULT NULL::"text", "p_filter_dim_3" "text" DEFAULT NULL::"text", "p_filter_val_3" "text" DEFAULT NULL::"text", "p_filter_dim_4" "text" DEFAULT NULL::"text", "p_filter_val_4" "text" DEFAULT NULL::"text", "p_filter_dim_5" "text" DEFAULT NULL::"text", "p_filter_val_5" "text" DEFAULT NULL::"text", "p_filter_dim_6" "text" DEFAULT NULL::"text", "p_filter_val_6" "text" DEFAULT NULL::"text") RETURNS TABLE("rank" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "volume_cx9l" numeric)
    LANGUAGE "sql" STABLE
    AS $_$
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              SELECT * FROM _mkt_filtered_generic('IMP_EQUADOR', '{"tipo": "TIPO", "marca": "MARCA", "segmento": "SEG PREÇO - VINA SAN PEDRO", "fornecedor": "FORNECEDOR", "importador": "IMPORTADOR", "pais_origem": "ORIGEM"}'::jsonb, 'FOB U$S', 'C9L', 'ANO', 'MES',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by, jsonb_build_array(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        jsonb_build_object('dim', p_filter_dim_1, 'val', p_filter_val_1),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              jsonb_build_object('dim', p_filter_dim_2, 'val', p_filter_val_2),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    jsonb_build_object('dim', p_filter_dim_3, 'val', p_filter_val_3),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          jsonb_build_object('dim', p_filter_dim_4, 'val', p_filter_val_4),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                jsonb_build_object('dim', p_filter_dim_5, 'val', p_filter_val_5),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      jsonb_build_object('dim', p_filter_dim_6, 'val', p_filter_val_6)));
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              $_$;


--
-- Name: market_ai_filtered_imp_mexico("text", integer, integer, integer, integer, "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_filtered_imp_mexico"("p_dimension" "text", "p_ano" integer DEFAULT NULL::integer, "p_mes" integer DEFAULT NULL::integer, "p_mes_fim" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_rank_by" "text" DEFAULT 'value'::"text", "p_filter_dim_1" "text" DEFAULT NULL::"text", "p_filter_val_1" "text" DEFAULT NULL::"text", "p_filter_dim_2" "text" DEFAULT NULL::"text", "p_filter_val_2" "text" DEFAULT NULL::"text", "p_filter_dim_3" "text" DEFAULT NULL::"text", "p_filter_val_3" "text" DEFAULT NULL::"text", "p_filter_dim_4" "text" DEFAULT NULL::"text", "p_filter_val_4" "text" DEFAULT NULL::"text", "p_filter_dim_5" "text" DEFAULT NULL::"text", "p_filter_val_5" "text" DEFAULT NULL::"text", "p_filter_dim_6" "text" DEFAULT NULL::"text", "p_filter_val_6" "text" DEFAULT NULL::"text") RETURNS TABLE("rank" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "volume_cx9l" numeric)
    LANGUAGE "sql" STABLE
    AS $_$
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              SELECT * FROM _mkt_filtered_generic('IMP_MEXICO', '{"tipo": "Tipo", "segmento": "SEG VSP", "fornecedor": "Fornecedor", "importador": "Importador", "pais_origem": "País de Orígen"}'::jsonb, 'U$S CIF', 'CXS-9L', 'Ano', 'Mês',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by, jsonb_build_array(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        jsonb_build_object('dim', p_filter_dim_1, 'val', p_filter_val_1),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              jsonb_build_object('dim', p_filter_dim_2, 'val', p_filter_val_2),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    jsonb_build_object('dim', p_filter_dim_3, 'val', p_filter_val_3),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          jsonb_build_object('dim', p_filter_dim_4, 'val', p_filter_val_4),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                jsonb_build_object('dim', p_filter_dim_5, 'val', p_filter_val_5),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      jsonb_build_object('dim', p_filter_dim_6, 'val', p_filter_val_6)));
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              $_$;


--
-- Name: market_ai_filtered_imp_panama("text", integer, integer, integer, integer, "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_filtered_imp_panama"("p_dimension" "text", "p_ano" integer DEFAULT NULL::integer, "p_mes" integer DEFAULT NULL::integer, "p_mes_fim" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_rank_by" "text" DEFAULT 'value'::"text", "p_filter_dim_1" "text" DEFAULT NULL::"text", "p_filter_val_1" "text" DEFAULT NULL::"text", "p_filter_dim_2" "text" DEFAULT NULL::"text", "p_filter_val_2" "text" DEFAULT NULL::"text", "p_filter_dim_3" "text" DEFAULT NULL::"text", "p_filter_val_3" "text" DEFAULT NULL::"text", "p_filter_dim_4" "text" DEFAULT NULL::"text", "p_filter_val_4" "text" DEFAULT NULL::"text", "p_filter_dim_5" "text" DEFAULT NULL::"text", "p_filter_val_5" "text" DEFAULT NULL::"text", "p_filter_dim_6" "text" DEFAULT NULL::"text", "p_filter_val_6" "text" DEFAULT NULL::"text") RETURNS TABLE("rank" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "volume_cx9l" numeric)
    LANGUAGE "sql" STABLE
    AS $_$
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              SELECT * FROM _mkt_filtered_generic('IMP_PANAMA', '{"tipo": "TIPO", "segmento": "SEG FOB", "fornecedor": "FORNECEDOR", "importador": "IMPORTADOR", "pais_origem": "PAIS ORIGEM"}'::jsonb, 'FOB U$S', 'CXS - 9L', 'ANO', 'MÊS',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by, jsonb_build_array(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        jsonb_build_object('dim', p_filter_dim_1, 'val', p_filter_val_1),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              jsonb_build_object('dim', p_filter_dim_2, 'val', p_filter_val_2),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    jsonb_build_object('dim', p_filter_dim_3, 'val', p_filter_val_3),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          jsonb_build_object('dim', p_filter_dim_4, 'val', p_filter_val_4),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                jsonb_build_object('dim', p_filter_dim_5, 'val', p_filter_val_5),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      jsonb_build_object('dim', p_filter_dim_6, 'val', p_filter_val_6)));
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              $_$;


--
-- Name: market_ai_filtered_imp_peru("text", integer, integer, integer, integer, "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_filtered_imp_peru"("p_dimension" "text", "p_ano" integer DEFAULT NULL::integer, "p_mes" integer DEFAULT NULL::integer, "p_mes_fim" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_rank_by" "text" DEFAULT 'value'::"text", "p_filter_dim_1" "text" DEFAULT NULL::"text", "p_filter_val_1" "text" DEFAULT NULL::"text", "p_filter_dim_2" "text" DEFAULT NULL::"text", "p_filter_val_2" "text" DEFAULT NULL::"text", "p_filter_dim_3" "text" DEFAULT NULL::"text", "p_filter_val_3" "text" DEFAULT NULL::"text", "p_filter_dim_4" "text" DEFAULT NULL::"text", "p_filter_val_4" "text" DEFAULT NULL::"text", "p_filter_dim_5" "text" DEFAULT NULL::"text", "p_filter_val_5" "text" DEFAULT NULL::"text", "p_filter_dim_6" "text" DEFAULT NULL::"text", "p_filter_val_6" "text" DEFAULT NULL::"text") RETURNS TABLE("rank" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "volume_cx9l" numeric)
    LANGUAGE "sql" STABLE
    AS $_$
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              SELECT * FROM _mkt_filtered_generic('IMP_PERU', '{"tipo": "TIPO", "marca": "MARCA", "segmento": "SEG US$ / CX 9L", "fornecedor": "FORNECEDOR", "importador": "IMPORTADOR", "pais_origem": "PAIS ORIGEM"}'::jsonb, 'FOB U$S', 'CX - 9L', 'ANO', 'MÊS',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by, jsonb_build_array(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        jsonb_build_object('dim', p_filter_dim_1, 'val', p_filter_val_1),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              jsonb_build_object('dim', p_filter_dim_2, 'val', p_filter_val_2),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    jsonb_build_object('dim', p_filter_dim_3, 'val', p_filter_val_3),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          jsonb_build_object('dim', p_filter_dim_4, 'val', p_filter_val_4),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                jsonb_build_object('dim', p_filter_dim_5, 'val', p_filter_val_5),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      jsonb_build_object('dim', p_filter_dim_6, 'val', p_filter_val_6)));
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              $_$;


--
-- Name: market_ai_filtered_imp_repdominicana("text", integer, integer, integer, integer, "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_filtered_imp_repdominicana"("p_dimension" "text", "p_ano" integer DEFAULT NULL::integer, "p_mes" integer DEFAULT NULL::integer, "p_mes_fim" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_rank_by" "text" DEFAULT 'value'::"text", "p_filter_dim_1" "text" DEFAULT NULL::"text", "p_filter_val_1" "text" DEFAULT NULL::"text", "p_filter_dim_2" "text" DEFAULT NULL::"text", "p_filter_val_2" "text" DEFAULT NULL::"text", "p_filter_dim_3" "text" DEFAULT NULL::"text", "p_filter_val_3" "text" DEFAULT NULL::"text", "p_filter_dim_4" "text" DEFAULT NULL::"text", "p_filter_val_4" "text" DEFAULT NULL::"text", "p_filter_dim_5" "text" DEFAULT NULL::"text", "p_filter_val_5" "text" DEFAULT NULL::"text", "p_filter_dim_6" "text" DEFAULT NULL::"text", "p_filter_val_6" "text" DEFAULT NULL::"text") RETURNS TABLE("rank" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "volume_cx9l" numeric)
    LANGUAGE "sql" STABLE
    AS $_$
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              SELECT * FROM _mkt_filtered_generic('IMP_REPDOMINICANA', '{"cor": "Cor", "tipo": "TIPO", "segmento": "SEG FOB", "fornecedor": "FORNECEDOR", "importador": "IMPORTADOR", "pais_origem": "PAIS ORIGEM"}'::jsonb, 'FOB U$S', 'CXS - 9L', 'ANO', 'MÊS',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        p_dimension, p_ano, p_mes, p_mes_fim, p_top_n, p_rank_by, jsonb_build_array(
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        jsonb_build_object('dim', p_filter_dim_1, 'val', p_filter_val_1),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              jsonb_build_object('dim', p_filter_dim_2, 'val', p_filter_val_2),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    jsonb_build_object('dim', p_filter_dim_3, 'val', p_filter_val_3),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          jsonb_build_object('dim', p_filter_dim_4, 'val', p_filter_val_4),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                jsonb_build_object('dim', p_filter_dim_5, 'val', p_filter_val_5),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      jsonb_build_object('dim', p_filter_dim_6, 'val', p_filter_val_6)));
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              $_$;


--
-- Name: market_ai_normalize_brasil_imports_entity("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_normalize_brasil_imports_entity"("p_value" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT trim(regexp_replace(
    lower(translate(coalesce(p_value, ''),
      'ÁÀÃÂÄáàãâäÉÊËéêëÍÎÏíîïÓÔÕÖóôõöÚÛÜúûüÇçÑñ',
      'AAAAAaaaaaEEEeeeIIIiiiOOOOooooUUUuuuCcNn'
    )),
    '[^a-z0-9]+', ' ', 'g'
  ));
$$;


--
-- Name: market_ai_normalize_brasil_imports_geography("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_normalize_brasil_imports_geography"("p_value" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT trim(regexp_replace(
    lower(translate(coalesce(p_value, ''),
      'ÁÀÃÂÄáàãâäÉÊËéêëÍÎÏíîïÓÔÕÖóôõöÚÛÜúûüÇçÑñ',
      'AAAAAaaaaaEEEeeeIIIiiiOOOOooooUUUuuuCcNn'
    )),
    '[^a-z0-9]+', ' ', 'g'
  ));
$$;


--
-- Name: market_ai_pareto_exp_argentina("text", "text"[], integer, integer, integer, integer, "text", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_pareto_exp_argentina"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text", "p_top_n" integer DEFAULT 15) RETURNS TABLE("dimension" "text", "entity" "text", "share_pct" numeric, "is_outros" boolean)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM(
      REGEXP_REPLACE(REPLACE("U$S FOB"::text, ',', '.'), '\.([0-9]+)(?=\.)', '\1', 'g')
    ), '')::numeric, 0) AS fob,
    TRIM("Exportador"::text)       AS exportador,
    TRIM("País de Destino"::text)  AS pais_destino,
    TRIM("TIPO"::text)             AS tipo,
    TRIM("SEG PREÇO"::text)        AS segmento,
    TRIM("GARRAFA"::text)          AS garrafa
  FROM "EXP_ARGENTINA"
  WHERE COALESCE(NULLIF(TRIM(
          REGEXP_REPLACE(REPLACE("U$S FOB"::text, ',', '.'), '\.([0-9]+)(?=\.)', '\1', 'g')
        ), '')::numeric, 0) > 0
    AND (p_ano_corte IS NULL OR
         NULLIF(REGEXP_REPLACE(TRIM("ANO"::text), '[^0-9]', '', 'g'), '')::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR
         NULLIF(REGEXP_REPLACE(TRIM("ANO"::text), '[^0-9]', '', 'g'), '')::int <= p_ano_fim)
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
),
dims AS (
  SELECT 'exportador'   AS dim, exportador   AS ent, fob FROM base WHERE exportador   <> '' AND exportador   IS NOT NULL
  UNION ALL
  SELECT 'pais_destino',         pais_destino, fob FROM base WHERE pais_destino <> '' AND pais_destino IS NOT NULL
  UNION ALL
  SELECT 'tipo',                 tipo,         fob FROM base WHERE tipo         <> '' AND tipo         IS NOT NULL
  UNION ALL
  SELECT 'segmento',             segmento,     fob FROM base WHERE segmento     <> '' AND segmento     IS NOT NULL
  UNION ALL
  SELECT 'garrafa',              garrafa,      fob FROM base WHERE garrafa      <> '' AND garrafa      IS NOT NULL
),
totals AS (SELECT dim, SUM(fob) AS tf FROM dims GROUP BY dim),
by_ent AS (SELECT dim, ent, SUM(fob) AS v FROM dims GROUP BY dim, ent),
ranked AS (SELECT d.dim, d.ent, d.v, t.tf,
                  ROW_NUMBER() OVER (PARTITION BY d.dim ORDER BY d.v DESC) AS rn
           FROM by_ent d JOIN totals t ON t.dim = d.dim)
SELECT dim, ent, ROUND(v*100.0/NULLIF(tf,0),1), (rn > p_top_n) FROM ranked WHERE rn <= p_top_n ORDER BY dim, rn;
$_$;


--
-- Name: market_ai_pareto_exp_brasil("text", "text"[], integer, integer, integer, integer, "text", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_pareto_exp_brasil"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text", "p_top_n" integer DEFAULT 15) RETURNS TABLE("dimension" "text", "entity" "text", "share_pct" numeric, "is_outros" boolean)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    REGEXP_REPLACE(
      REPLACE(REPLACE(COALESCE(NULLIF(TRIM("FOB U$S"::text),''),'0'),'.',''),',','.'),
      '[^0-9.]','','g'
    )::numeric AS fob,
    TRIM("DESTINO"::text)   AS pais_destino,
    TRIM("TIPO"::text)      AS tipo,
    TRIM("SEG PRECO"::text) AS segmento,
    TRIM("ESTADO"::text)    AS estado,
    TRIM("PORTO"::text)     AS porto
  FROM "EXP_BRASIL"
  WHERE REGEXP_REPLACE(
          REPLACE(REPLACE(COALESCE(NULLIF(TRIM("FOB U$S"::text),''),'0'),'.',''),',','.'),
          '[^0-9.]','','g'
        )::numeric > 0
    AND (p_ano_corte IS NULL OR NULLIF(TRIM("ANO"::text),'')::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR NULLIF(TRIM("ANO"::text),'')::int <= p_ano_fim)
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
),
dims AS (
  SELECT 'pais_destino' AS dim, pais_destino AS ent, fob FROM base WHERE pais_destino <> '' AND pais_destino IS NOT NULL
  UNION ALL
  SELECT 'tipo',     tipo,     fob FROM base WHERE tipo     <> '' AND tipo     IS NOT NULL
  UNION ALL
  SELECT 'segmento', segmento, fob FROM base WHERE segmento <> '' AND segmento IS NOT NULL
  UNION ALL
  SELECT 'estado',   estado,   fob FROM base WHERE estado   <> '' AND estado   IS NOT NULL
  UNION ALL
  SELECT 'porto',    porto,    fob FROM base WHERE porto    <> '' AND porto    IS NOT NULL
),
totals   AS (SELECT dim, SUM(fob) AS tf FROM dims GROUP BY dim),
by_ent   AS (SELECT dim, ent, SUM(fob) AS v FROM dims GROUP BY dim, ent),
ranked   AS (SELECT d.dim, d.ent, d.v, t.tf,
                    ROW_NUMBER() OVER (PARTITION BY d.dim ORDER BY d.v DESC) AS rn
             FROM by_ent d JOIN totals t ON t.dim = d.dim)
SELECT dim, ent, ROUND(v*100.0/NULLIF(tf,0),1), (rn > p_top_n) FROM ranked WHERE rn <= p_top_n ORDER BY dim, rn;
$_$;


--
-- Name: market_ai_pareto_exp_chile("text", "text"[], integer, integer, integer, integer, "text", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_pareto_exp_chile"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text", "p_top_n" integer DEFAULT 15) RETURNS TABLE("dimension" "text", "entity" "text", "share_pct" numeric, "is_outros" boolean)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM(REPLACE("U$S FOB"::text,',','.')),'')::numeric, 0) AS fob,
    TRIM("EXPORTER"::text)            AS exportador,
    TRIM("DESTINATION"::text)         AS pais_destino,
    TRIM("TYPE"::text)                AS tipo,
    TRIM("VALUE SEGMENTATION"::text)  AS segmento,
    TRIM("GRAPE"::text)               AS uva,
    TRIM("COLOR"::text)               AS cor
  FROM "EXP_CHILE"
  WHERE COALESCE(NULLIF(TRIM(REPLACE("U$S FOB"::text,',','.')),'')::numeric, 0) > 0
    AND (p_ano_corte IS NULL OR NULLIF(TRIM("YER"::text),'')::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR NULLIF(TRIM("YER"::text),'')::int <= p_ano_fim)
    AND (p_produtos  IS NULL OR TRIM("TYPE"::text) = ANY(p_produtos))
),
dims AS (
  SELECT 'exportador'   AS dim, exportador   AS ent, fob FROM base WHERE exportador   <> '' AND exportador   IS NOT NULL
  UNION ALL
  SELECT 'pais_destino',         pais_destino, fob FROM base WHERE pais_destino <> '' AND pais_destino IS NOT NULL
  UNION ALL
  SELECT 'tipo',                 tipo,         fob FROM base WHERE tipo         <> '' AND tipo         IS NOT NULL
  UNION ALL
  SELECT 'segmento',             segmento,     fob FROM base WHERE segmento     <> '' AND segmento     IS NOT NULL
  UNION ALL
  SELECT 'uva',                  uva,          fob FROM base WHERE uva          <> '' AND uva          IS NOT NULL
  UNION ALL
  SELECT 'cor',                  cor,          fob FROM base WHERE cor          <> '' AND cor          IS NOT NULL
),
totals AS (SELECT dim, SUM(fob) AS tf FROM dims GROUP BY dim),
by_ent AS (SELECT dim, ent, SUM(fob) AS v FROM dims GROUP BY dim, ent),
ranked AS (SELECT d.dim, d.ent, d.v, t.tf,
                  ROW_NUMBER() OVER (PARTITION BY d.dim ORDER BY d.v DESC) AS rn
           FROM by_ent d JOIN totals t ON t.dim = d.dim)
SELECT dim, ent, ROUND(v*100.0/NULLIF(tf,0),1), (rn > p_top_n) FROM ranked WHERE rn <= p_top_n ORDER BY dim, rn;
$_$;


--
-- Name: market_ai_pareto_exp_uruguai("text", "text"[], integer, integer, integer, integer, "text", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_pareto_exp_uruguai"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text", "p_top_n" integer DEFAULT 15) RETURNS TABLE("dimension" "text", "entity" "text", "share_pct" numeric, "is_outros" boolean)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM(REPLACE("U$S FOB"::text,',','.')),'')::numeric, 0) AS fob,
    TRIM("Exportador"::text)      AS exportador,
    TRIM("País de Destino"::text) AS pais_destino,
    TRIM("TIPO"::text)            AS tipo,
    TRIM("SEG. PREÇO"::text)      AS segmento
  FROM "EXP_URUGUAI"
  WHERE COALESCE(NULLIF(TRIM(REPLACE("U$S FOB"::text,',','.')),'')::numeric, 0) > 0
    AND (p_ano_corte IS NULL OR NULLIF(TRIM("ANO"::text),'')::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR NULLIF(TRIM("ANO"::text),'')::int <= p_ano_fim)
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
),
dims AS (
  SELECT 'exportador'   AS dim, exportador   AS ent, fob FROM base WHERE exportador   <> '' AND exportador   IS NOT NULL
  UNION ALL
  SELECT 'pais_destino',         pais_destino, fob FROM base WHERE pais_destino <> '' AND pais_destino IS NOT NULL
  UNION ALL
  SELECT 'tipo',                 tipo,         fob FROM base WHERE tipo         <> '' AND tipo         IS NOT NULL
  UNION ALL
  SELECT 'segmento',             segmento,     fob FROM base WHERE segmento     <> '' AND segmento     IS NOT NULL
),
totals AS (SELECT dim, SUM(fob) AS tf FROM dims GROUP BY dim),
by_ent AS (SELECT dim, ent, SUM(fob) AS v FROM dims GROUP BY dim, ent),
ranked AS (SELECT d.dim, d.ent, d.v, t.tf,
                  ROW_NUMBER() OVER (PARTITION BY d.dim ORDER BY d.v DESC) AS rn
           FROM by_ent d JOIN totals t ON t.dim = d.dim)
SELECT dim, ent, ROUND(v*100.0/NULLIF(tf,0),1), (rn > p_top_n) FROM ranked WHERE rn <= p_top_n ORDER BY dim, rn;
$_$;


--
-- Name: market_ai_pareto_imp_colombia("text", "text"[], integer, integer, integer, integer, "text", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_pareto_imp_colombia"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text", "p_top_n" integer DEFAULT 15) RETURNS TABLE("dimension" "text", "entity" "text", "share_pct" numeric, "is_outros" boolean)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM(REPLACE("FOB U$S"::text,',','.')),'')::numeric, 0) AS fob,
    TRIM("IMPORTADOR"::text)  AS importador,
    TRIM("FORNECEDOR"::text)  AS fornecedor,
    TRIM("PAIS ORIGEM"::text) AS pais_origem,
    TRIM("TIPO"::text)        AS tipo,
    TRIM("SEG FOB"::text)     AS segmento
  FROM "IMP_COLOMBIA"
  WHERE COALESCE(NULLIF(TRIM(REPLACE("FOB U$S"::text,',','.')),'')::numeric, 0) > 0
    AND (p_ano_corte IS NULL OR NULLIF(TRIM("ANO"::text),'')::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR NULLIF(TRIM("ANO"::text),'')::int <= p_ano_fim)
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
),
dims AS (
  SELECT 'importador'  AS dim, importador  AS ent, fob FROM base WHERE importador  <> '' AND importador  IS NOT NULL
  UNION ALL
  SELECT 'fornecedor',          fornecedor,  fob FROM base WHERE fornecedor  <> '' AND fornecedor  IS NOT NULL
  UNION ALL
  SELECT 'pais_origem',         pais_origem, fob FROM base WHERE pais_origem <> '' AND pais_origem IS NOT NULL
  UNION ALL
  SELECT 'tipo',                tipo,        fob FROM base WHERE tipo        <> '' AND tipo        IS NOT NULL
  UNION ALL
  SELECT 'segmento',            segmento,    fob FROM base WHERE segmento    <> '' AND segmento    IS NOT NULL
),
totals AS (SELECT dim, SUM(fob) AS tf FROM dims GROUP BY dim),
by_ent AS (SELECT dim, ent, SUM(fob) AS v FROM dims GROUP BY dim, ent),
ranked AS (SELECT d.dim, d.ent, d.v, t.tf,
                  ROW_NUMBER() OVER (PARTITION BY d.dim ORDER BY d.v DESC) AS rn
           FROM by_ent d JOIN totals t ON t.dim = d.dim)
SELECT dim, ent, ROUND(v*100.0/NULLIF(tf,0),1), (rn > p_top_n) FROM ranked WHERE rn <= p_top_n ORDER BY dim, rn;
$_$;


--
-- Name: market_ai_pareto_imp_equador("text", "text"[], integer, integer, integer, integer, "text", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_pareto_imp_equador"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text", "p_top_n" integer DEFAULT 15) RETURNS TABLE("dimension" "text", "entity" "text", "share_pct" numeric, "is_outros" boolean)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM(REPLACE("FOB U$S"::text,',','.')),'')::numeric, 0) AS fob,
    TRIM("IMPORTADOR"::text)                  AS importador,
    TRIM("FORNECEDOR"::text)                  AS fornecedor,
    TRIM("ORIGEM"::text)                      AS pais_origem,
    TRIM("TIPO"::text)                        AS tipo,
    TRIM("MARCA"::text)                       AS marcas,
    TRIM("SEG PREÇO - VINA SAN PEDRO"::text)  AS segmento
  FROM "IMP_EQUADOR"
  WHERE COALESCE(NULLIF(TRIM(REPLACE("FOB U$S"::text,',','.')),'')::numeric, 0) > 0
    AND (p_ano_corte IS NULL OR NULLIF(TRIM("ANO"::text),'')::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR NULLIF(TRIM("ANO"::text),'')::int <= p_ano_fim)
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
),
dims AS (
  SELECT 'importador'  AS dim, importador  AS ent, fob FROM base WHERE importador  <> '' AND importador  IS NOT NULL
  UNION ALL
  SELECT 'fornecedor',          fornecedor,  fob FROM base WHERE fornecedor  <> '' AND fornecedor  IS NOT NULL
  UNION ALL
  SELECT 'pais_origem',         pais_origem, fob FROM base WHERE pais_origem <> '' AND pais_origem IS NOT NULL
  UNION ALL
  SELECT 'tipo',                tipo,        fob FROM base WHERE tipo        <> '' AND tipo        IS NOT NULL
  UNION ALL
  SELECT 'marcas',              marcas,      fob FROM base WHERE marcas      <> '' AND marcas      IS NOT NULL
  UNION ALL
  SELECT 'segmento',            segmento,    fob FROM base WHERE segmento    <> '' AND segmento    IS NOT NULL
),
totals AS (SELECT dim, SUM(fob) AS tf FROM dims GROUP BY dim),
by_ent AS (SELECT dim, ent, SUM(fob) AS v FROM dims GROUP BY dim, ent),
ranked AS (SELECT d.dim, d.ent, d.v, t.tf,
                  ROW_NUMBER() OVER (PARTITION BY d.dim ORDER BY d.v DESC) AS rn
           FROM by_ent d JOIN totals t ON t.dim = d.dim)
SELECT dim, ent, ROUND(v*100.0/NULLIF(tf,0),1), (rn > p_top_n) FROM ranked WHERE rn <= p_top_n ORDER BY dim, rn;
$_$;


--
-- Name: market_ai_pareto_imp_mexico("text", "text"[], integer, integer, integer, integer, "text", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_pareto_imp_mexico"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text", "p_top_n" integer DEFAULT 15) RETURNS TABLE("dimension" "text", "entity" "text", "share_pct" numeric, "is_outros" boolean)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM(REPLACE("U$S CIF"::text,',','.')),'')::numeric, 0) AS fob,
    TRIM("Importador"::text)       AS importador,
    TRIM("Fornecedor"::text)       AS fornecedor,
    TRIM("País de Orígen"::text)   AS pais_origem,
    TRIM("Tipo"::text)             AS tipo,
    TRIM("SEG VSP"::text)          AS segmento
  FROM "IMP_MEXICO"
  WHERE COALESCE(NULLIF(TRIM(REPLACE("U$S CIF"::text,',','.')),'')::numeric, 0) > 0
    AND (p_ano_corte IS NULL OR NULLIF(TRIM("Ano"::text),'')::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR NULLIF(TRIM("Ano"::text),'')::int <= p_ano_fim)
    AND (p_produtos  IS NULL OR TRIM("Tipo"::text) = ANY(p_produtos))
),
dims AS (
  SELECT 'importador'  AS dim, importador  AS ent, fob FROM base WHERE importador  <> '' AND importador  IS NOT NULL
  UNION ALL
  SELECT 'fornecedor',          fornecedor,  fob FROM base WHERE fornecedor  <> '' AND fornecedor  IS NOT NULL
  UNION ALL
  SELECT 'pais_origem',         pais_origem, fob FROM base WHERE pais_origem <> '' AND pais_origem IS NOT NULL
  UNION ALL
  SELECT 'tipo',                tipo,        fob FROM base WHERE tipo        <> '' AND tipo        IS NOT NULL
  UNION ALL
  SELECT 'segmento',            segmento,    fob FROM base WHERE segmento    <> '' AND segmento    IS NOT NULL
),
totals AS (SELECT dim, SUM(fob) AS tf FROM dims GROUP BY dim),
by_ent AS (SELECT dim, ent, SUM(fob) AS v FROM dims GROUP BY dim, ent),
ranked AS (SELECT d.dim, d.ent, d.v, t.tf,
                  ROW_NUMBER() OVER (PARTITION BY d.dim ORDER BY d.v DESC) AS rn
           FROM by_ent d JOIN totals t ON t.dim = d.dim)
SELECT dim, ent, ROUND(v*100.0/NULLIF(tf,0),1), (rn > p_top_n) FROM ranked WHERE rn <= p_top_n ORDER BY dim, rn;
$_$;


--
-- Name: market_ai_pareto_imp_panama("text", "text"[], integer, integer, integer, integer, "text", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_pareto_imp_panama"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text", "p_top_n" integer DEFAULT 15) RETURNS TABLE("dimension" "text", "entity" "text", "share_pct" numeric, "is_outros" boolean)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM(REPLACE("FOB U$S"::text,',','.')),'')::numeric, 0) AS fob,
    TRIM("IMPORTADOR"::text)  AS importador,
    TRIM("FORNECEDOR"::text)  AS fornecedor,
    TRIM("PAIS ORIGEM"::text) AS pais_origem,
    TRIM("TIPO"::text)        AS tipo,
    TRIM("SEG FOB"::text)     AS segmento
  FROM "IMP_PANAMA"
  WHERE COALESCE(NULLIF(TRIM(REPLACE("FOB U$S"::text,',','.')),'')::numeric, 0) > 0
    AND (p_ano_corte IS NULL OR NULLIF(TRIM("ANO"::text),'')::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR NULLIF(TRIM("ANO"::text),'')::int <= p_ano_fim)
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
),
dims AS (
  SELECT 'importador'  AS dim, importador  AS ent, fob FROM base WHERE importador  <> '' AND importador  IS NOT NULL
  UNION ALL
  SELECT 'fornecedor',          fornecedor,  fob FROM base WHERE fornecedor  <> '' AND fornecedor  IS NOT NULL
  UNION ALL
  SELECT 'pais_origem',         pais_origem, fob FROM base WHERE pais_origem <> '' AND pais_origem IS NOT NULL
  UNION ALL
  SELECT 'tipo',                tipo,        fob FROM base WHERE tipo        <> '' AND tipo        IS NOT NULL
  UNION ALL
  SELECT 'segmento',            segmento,    fob FROM base WHERE segmento    <> '' AND segmento    IS NOT NULL
),
totals AS (SELECT dim, SUM(fob) AS tf FROM dims GROUP BY dim),
by_ent AS (SELECT dim, ent, SUM(fob) AS v FROM dims GROUP BY dim, ent),
ranked AS (SELECT d.dim, d.ent, d.v, t.tf,
                  ROW_NUMBER() OVER (PARTITION BY d.dim ORDER BY d.v DESC) AS rn
           FROM by_ent d JOIN totals t ON t.dim = d.dim)
SELECT dim, ent, ROUND(v*100.0/NULLIF(tf,0),1), (rn > p_top_n) FROM ranked WHERE rn <= p_top_n ORDER BY dim, rn;
$_$;


--
-- Name: market_ai_pareto_imp_peru("text", "text"[], integer, integer, integer, integer, "text", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_pareto_imp_peru"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text", "p_top_n" integer DEFAULT 15) RETURNS TABLE("dimension" "text", "entity" "text", "share_pct" numeric, "is_outros" boolean)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM(REPLACE("FOB U$S"::text,',','.')),'')::numeric, 0) AS fob,
    TRIM("IMPORTADOR"::text)      AS importador,
    TRIM("FORNECEDOR"::text)      AS fornecedor,
    TRIM("PAIS ORIGEM"::text)     AS pais_origem,
    TRIM("TIPO"::text)            AS tipo,
    TRIM("MARCA"::text)           AS marcas,
    TRIM("SEG US$ / CX 9L"::text) AS segmento
  FROM "IMP_PERU"
  WHERE COALESCE(NULLIF(TRIM(REPLACE("FOB U$S"::text,',','.')),'')::numeric, 0) > 0
    AND (p_ano_corte IS NULL OR NULLIF(TRIM("ANO"::text),'')::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR NULLIF(TRIM("ANO"::text),'')::int <= p_ano_fim)
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
),
dims AS (
  SELECT 'importador'  AS dim, importador  AS ent, fob FROM base WHERE importador  <> '' AND importador  IS NOT NULL
  UNION ALL
  SELECT 'fornecedor',          fornecedor,  fob FROM base WHERE fornecedor  <> '' AND fornecedor  IS NOT NULL
  UNION ALL
  SELECT 'pais_origem',         pais_origem, fob FROM base WHERE pais_origem <> '' AND pais_origem IS NOT NULL
  UNION ALL
  SELECT 'tipo',                tipo,        fob FROM base WHERE tipo        <> '' AND tipo        IS NOT NULL
  UNION ALL
  SELECT 'marcas',              marcas,      fob FROM base WHERE marcas      <> '' AND marcas      IS NOT NULL
  UNION ALL
  SELECT 'segmento',            segmento,    fob FROM base WHERE segmento    <> '' AND segmento    IS NOT NULL
),
totals AS (SELECT dim, SUM(fob) AS tf FROM dims GROUP BY dim),
by_ent AS (SELECT dim, ent, SUM(fob) AS v FROM dims GROUP BY dim, ent),
ranked AS (SELECT d.dim, d.ent, d.v, t.tf,
                  ROW_NUMBER() OVER (PARTITION BY d.dim ORDER BY d.v DESC) AS rn
           FROM by_ent d JOIN totals t ON t.dim = d.dim)
SELECT dim, ent, ROUND(v*100.0/NULLIF(tf,0),1), (rn > p_top_n) FROM ranked WHERE rn <= p_top_n ORDER BY dim, rn;
$_$;


--
-- Name: market_ai_pareto_imp_repdominicana("text", "text"[], integer, integer, integer, integer, "text", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_pareto_imp_repdominicana"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text", "p_top_n" integer DEFAULT 15) RETURNS TABLE("dimension" "text", "entity" "text", "share_pct" numeric, "is_outros" boolean)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    COALESCE(NULLIF(TRIM(REPLACE("FOB U$S"::text,',','.')),'')::numeric, 0) AS fob,
    TRIM("IMPORTADOR"::text)  AS importador,
    TRIM("FORNECEDOR"::text)  AS fornecedor,
    TRIM("PAIS ORIGEM"::text) AS pais_origem,
    TRIM("TIPO"::text)        AS tipo,
    TRIM("SEG FOB"::text)     AS segmento,
    TRIM("Cor"::text)         AS cor
  FROM "IMP_REPDOMINICANA"
  WHERE COALESCE(NULLIF(TRIM(REPLACE("FOB U$S"::text,',','.')),'')::numeric, 0) > 0
    AND (p_ano_corte IS NULL OR NULLIF(TRIM("ANO"::text),'')::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR NULLIF(TRIM("ANO"::text),'')::int <= p_ano_fim)
    AND (p_produtos  IS NULL OR TRIM("TIPO"::text) = ANY(p_produtos))
),
dims AS (
  SELECT 'importador'  AS dim, importador  AS ent, fob FROM base WHERE importador  <> '' AND importador  IS NOT NULL
  UNION ALL
  SELECT 'fornecedor',          fornecedor,  fob FROM base WHERE fornecedor  <> '' AND fornecedor  IS NOT NULL
  UNION ALL
  SELECT 'pais_origem',         pais_origem, fob FROM base WHERE pais_origem <> '' AND pais_origem IS NOT NULL
  UNION ALL
  SELECT 'tipo',                tipo,        fob FROM base WHERE tipo        <> '' AND tipo        IS NOT NULL
  UNION ALL
  SELECT 'segmento',            segmento,    fob FROM base WHERE segmento    <> '' AND segmento    IS NOT NULL
  UNION ALL
  SELECT 'cor',                 cor,         fob FROM base WHERE cor         <> '' AND cor         IS NOT NULL
),
totals AS (SELECT dim, SUM(fob) AS tf FROM dims GROUP BY dim),
by_ent AS (SELECT dim, ent, SUM(fob) AS v FROM dims GROUP BY dim, ent),
ranked AS (SELECT d.dim, d.ent, d.v, t.tf,
                  ROW_NUMBER() OVER (PARTITION BY d.dim ORDER BY d.v DESC) AS rn
           FROM by_ent d JOIN totals t ON t.dim = d.dim)
SELECT dim, ent, ROUND(v*100.0/NULLIF(tf,0),1), (rn > p_top_n) FROM ranked WHERE rn <= p_top_n ORDER BY dim, rn;
$_$;


--
-- Name: market_ai_pareto_wine_imports("text", "text"[], integer, integer, integer, integer, "text", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_pareto_wine_imports"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text", "p_top_n" integer DEFAULT 15) RETURNS TABLE("dimension" "text", "entity" "text", "share_pct" numeric, "is_outros" boolean)
    LANGUAGE "sql" STABLE
    AS $$
WITH base AS (
  SELECT
    COALESCE(NULLIF(trim(pais_de_origem::text), ''), 'N/D')  AS pais,
    COALESCE(NULLIF(trim(exportador::text),     ''), 'N/D')  AS exp,
    COALESCE(NULLIF(trim(marca_completa::text), ''), 'N/D')  AS marca
  FROM wine_imports
  WHERE
    (p_country_val IS NULL OR pais_de_origem ILIKE '%' || p_country_val || '%')
),
tot AS (SELECT GREATEST(COUNT(*), 1) AS v FROM base),
gp  AS (SELECT pais  AS e, COUNT(*) AS v, ROW_NUMBER() OVER (ORDER BY COUNT(*) DESC) AS r FROM base GROUP BY pais),
ge  AS (SELECT exp   AS e, COUNT(*) AS v, ROW_NUMBER() OVER (ORDER BY COUNT(*) DESC) AS r FROM base GROUP BY exp),
gm  AS (SELECT marca AS e, COUNT(*) AS v, ROW_NUMBER() OVER (ORDER BY COUNT(*) DESC) AS r FROM base GROUP BY marca)
SELECT 'pais_origem'::text, e, ROUND(v*100.0/(SELECT v FROM tot),2), FALSE FROM gp WHERE r<=p_top_n
UNION ALL SELECT 'pais_origem', 'Outros', ROUND(COALESCE(SUM(v),0)*100.0/(SELECT v FROM tot),2), TRUE FROM gp WHERE r>p_top_n HAVING SUM(v)>0
UNION ALL SELECT 'exportador',  e, ROUND(v*100.0/(SELECT v FROM tot),2), FALSE FROM ge WHERE r<=p_top_n
UNION ALL SELECT 'exportador',  'Outros', ROUND(COALESCE(SUM(v),0)*100.0/(SELECT v FROM tot),2), TRUE FROM ge WHERE r>p_top_n HAVING SUM(v)>0
UNION ALL SELECT 'marca',       e, ROUND(v*100.0/(SELECT v FROM tot),2), FALSE FROM gm WHERE r<=p_top_n
UNION ALL SELECT 'marca',       'Outros', ROUND(COALESCE(SUM(v),0)*100.0/(SELECT v FROM tot),2), TRUE FROM gm WHERE r>p_top_n HAVING SUM(v)>0;
$$;


--
-- Name: market_ai_refresh_brasil_imports_entity_catalog_trigger(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_refresh_brasil_imports_entity_catalog_trigger"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM refresh_market_ai_brasil_imports_entity_catalog();
  RETURN NULL;
END;
$$;


--
-- Name: market_ai_refresh_brasil_imports_geography_catalog_trigger(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_ai_refresh_brasil_imports_geography_catalog_trigger"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM refresh_market_ai_brasil_imports_geography_catalog();
  RETURN NULL;
END;
$$;


--
-- Name: market_brasil_imports_aggregates(integer, integer, "text"[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_brasil_imports_aggregates"("p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_produtos" "text"[] DEFAULT NULL::"text"[]) RETURNS TABLE("tipo" "text", "preco_medio_usd" numeric, "volume_c9l" numeric)
    LANGUAGE "sql" STABLE
    SET "statement_timeout" TO '120s'
    AS $_$
  WITH base AS (
    -- Normaliza espaços: trim + colapsa múltiplos espaços em um único
    SELECT regexp_replace(trim("TIPO"::text), '\s+', ' ', 'g') AS tipo,
           _mkt_num("FOB US$"::text) AS fob,
           _mkt_num("C9L"::text)     AS cx
    FROM market_brasil_imports
    WHERE (p_ano_corte IS NULL OR _mkt_num("ANO"::text)::int >= p_ano_corte)
      AND (p_ano_fim   IS NULL OR _mkt_num("ANO"::text)::int <= p_ano_fim)
      AND (p_produtos  IS NULL OR upper("DESCRICAO_NCM"::text) = ANY (
            SELECT upper(unnest(p_produtos))
          ))
  ), agg AS (
    SELECT tipo, SUM(fob) AS fob, SUM(cx) AS cx
    FROM base
    GROUP BY tipo
  )
  SELECT COALESCE(NULLIF(trim(tipo), ''), 'Outros (sem especificação)'),
         CASE WHEN cx > 0 THEN round(fob / cx, 2) ELSE NULL END AS preco_medio_usd,
         round(cx, 1) AS volume_c9l
  FROM agg
  WHERE cx > 0
  ORDER BY fob DESC
  LIMIT 15;
$_$;


--
-- Name: market_brasil_imports_avg_price("text", "text"[], integer, "text", integer, integer, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_brasil_imports_avg_price"("p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text", "p_top_n" integer DEFAULT 15, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer) RETURNS TABLE("dimension" "text", "entity" "text", "avg_price_c9l" numeric)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
  WITH base AS (
    SELECT
      TRIM("MARCA RELATORIO")       AS marca,
      TRIM("PROVÁVEL DISTRIBUIDOR") AS distribuidor,
      TRIM("PAIS ORIGEM")           AS pais_origem,
      TRIM("DISTRIBUIÇÃO")          AS distribuicao,
      TRIM("TIPO")                  AS tipo,
      TRIM("SEG PREÇO FOB / C9L")   AS segmento,
      TRIM("UVA")                   AS uva,
      TRIM("REGIAO")                AS regiao,
      TRIM("SUBREGIAO")             AS subregiao,
      TRIM("CONTINENTE")            AS continente,
      TRIM("TIPO ESPUMANTES")       AS tipo_espumantes,
      "LITRO / GF"                  AS formato_garrafa,
      "FOB US$"                     AS fob,
      "US$/C9L"                     AS price_c9l
    FROM market_brasil_imports
    WHERE
      "US$/C9L" IS NOT NULL AND "US$/C9L" > 0
      AND COALESCE("FOB US$", 0) > 0
      AND (p_produtos    IS NULL OR "DESCRICAO_NCM" = ANY(p_produtos))
      AND (p_ano_corte   IS NULL OR "ANO"           >= p_ano_corte)
      AND (p_ano_fim     IS NULL OR "ANO"           <= p_ano_fim)
      AND (p_country_val IS NULL OR LOWER(TRIM("PAIS ORIGEM")) = LOWER(TRIM(p_country_val)))
      AND (p_mes_max IS NULL OR
        CASE WHEN "MÊS" ~ '^[0-9]+$' THEN "MÊS"::int
             ELSE CASE SPLIT_PART("MÊS", '-', 2)
               WHEN 'JAN' THEN 1 WHEN 'FEV' THEN 2 WHEN 'MAR' THEN 3
               WHEN 'ABR' THEN 4 WHEN 'MAI' THEN 5 WHEN 'JUN' THEN 6
               WHEN 'JUL' THEN 7 WHEN 'AGO' THEN 8 WHEN 'SET' THEN 9
               WHEN 'OUT' THEN 10 WHEN 'NOV' THEN 11 WHEN 'DEZ' THEN 12
               ELSE NULL END
        END <= p_mes_max)
      AND (p_mes_min IS NULL OR
        CASE WHEN "MÊS" ~ '^[0-9]+$' THEN "MÊS"::int
             ELSE CASE SPLIT_PART("MÊS", '-', 2)
               WHEN 'JAN' THEN 1 WHEN 'FEV' THEN 2 WHEN 'MAR' THEN 3
               WHEN 'ABR' THEN 4 WHEN 'MAI' THEN 5 WHEN 'JUN' THEN 6
               WHEN 'JUL' THEN 7 WHEN 'AGO' THEN 8 WHEN 'SET' THEN 9
               WHEN 'OUT' THEN 10 WHEN 'NOV' THEN 11 WHEN 'DEZ' THEN 12
               ELSE NULL END
        END >= p_mes_min)
  )
  SELECT 'marca'::text,              marca,                  ROUND((SUM(fob)/NULLIF(SUM(fob/price_c9l),0))::numeric,2) FROM base WHERE marca           IS NOT NULL GROUP BY marca
  UNION ALL SELECT 'distribuidor',   distribuidor,           ROUND((SUM(fob)/NULLIF(SUM(fob/price_c9l),0))::numeric,2) FROM base WHERE distribuidor    IS NOT NULL GROUP BY distribuidor
  UNION ALL SELECT 'pais_origem',    pais_origem,            ROUND((SUM(fob)/NULLIF(SUM(fob/price_c9l),0))::numeric,2) FROM base WHERE pais_origem     IS NOT NULL GROUP BY pais_origem
  UNION ALL SELECT 'distribuicao',   distribuicao,           ROUND((SUM(fob)/NULLIF(SUM(fob/price_c9l),0))::numeric,2) FROM base WHERE distribuicao    IS NOT NULL GROUP BY distribuicao
  UNION ALL SELECT 'tipo',           tipo,                   ROUND((SUM(fob)/NULLIF(SUM(fob/price_c9l),0))::numeric,2) FROM base WHERE tipo            IS NOT NULL GROUP BY tipo
  UNION ALL SELECT 'segmento',       segmento,               ROUND((SUM(fob)/NULLIF(SUM(fob/price_c9l),0))::numeric,2) FROM base WHERE segmento        IS NOT NULL GROUP BY segmento
  UNION ALL SELECT 'uva',            uva,                    ROUND((SUM(fob)/NULLIF(SUM(fob/price_c9l),0))::numeric,2) FROM base WHERE uva             IS NOT NULL GROUP BY uva
  UNION ALL SELECT 'regiao',         regiao,                 ROUND((SUM(fob)/NULLIF(SUM(fob/price_c9l),0))::numeric,2) FROM base WHERE regiao          IS NOT NULL GROUP BY regiao
  UNION ALL SELECT 'subregiao',      subregiao,              ROUND((SUM(fob)/NULLIF(SUM(fob/price_c9l),0))::numeric,2) FROM base WHERE subregiao       IS NOT NULL GROUP BY subregiao
  UNION ALL SELECT 'continente',     continente,             ROUND((SUM(fob)/NULLIF(SUM(fob/price_c9l),0))::numeric,2) FROM base WHERE continente      IS NOT NULL GROUP BY continente
  UNION ALL SELECT 'tipo_espumantes', tipo_espumantes,       ROUND((SUM(fob)/NULLIF(SUM(fob/price_c9l),0))::numeric,2) FROM base WHERE tipo_espumantes IS NOT NULL GROUP BY tipo_espumantes
  UNION ALL SELECT 'formato_garrafa', formato_garrafa::text, ROUND((SUM(fob)/NULLIF(SUM(fob/price_c9l),0))::numeric,2) FROM base WHERE formato_garrafa IS NOT NULL GROUP BY formato_garrafa;
$_$;


--
-- Name: market_brasil_imports_cross("text", "text", "text", "text", "text"[], integer, integer, integer, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_brasil_imports_cross"("p_filter_dim" "text", "p_filter_val" "text", "p_target_dim" "text", "p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15) RETURNS TABLE("entity" "text", "share_pct" numeric, "avg_price_c9l" numeric)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    CASE p_filter_dim
      WHEN 'marca'           THEN "MARCA RELATORIO"
      WHEN 'distribuidor'    THEN "PROVÁVEL DISTRIBUIDOR"
      WHEN 'pais_origem'     THEN "PAIS ORIGEM"
      WHEN 'distribuicao'    THEN "DISTRIBUIÇÃO"
      WHEN 'tipo'            THEN "TIPO"
      WHEN 'segmento'        THEN "SEG PREÇO FOB / C9L"
      WHEN 'uva'             THEN "UVA"
      WHEN 'regiao'          THEN "REGIAO"
      WHEN 'subregiao'       THEN "SUBREGIAO"
      WHEN 'continente'      THEN "CONTINENTE"
      WHEN 'tipo_espumantes' THEN "TIPO ESPUMANTES"
      WHEN 'formato_garrafa' THEN "LITRO / GF"::text
      ELSE NULL
    END AS filter_col,
    CASE p_target_dim
      WHEN 'marca'           THEN "MARCA RELATORIO"
      WHEN 'distribuidor'    THEN "PROVÁVEL DISTRIBUIDOR"
      WHEN 'pais_origem'     THEN "PAIS ORIGEM"
      WHEN 'distribuicao'    THEN "DISTRIBUIÇÃO"
      WHEN 'tipo'            THEN "TIPO"
      WHEN 'segmento'        THEN "SEG PREÇO FOB / C9L"
      WHEN 'uva'             THEN "UVA"
      WHEN 'regiao'          THEN "REGIAO"
      WHEN 'subregiao'       THEN "SUBREGIAO"
      WHEN 'continente'      THEN "CONTINENTE"
      WHEN 'tipo_espumantes' THEN "TIPO ESPUMANTES"
      WHEN 'formato_garrafa' THEN "LITRO / GF"::text
      ELSE NULL
    END AS target_col,
    COALESCE("FOB US$", 0) AS fob,
    "US$/C9L"              AS price_c9l
  FROM market_brasil_imports
  WHERE
    COALESCE("FOB US$", 0) > 0
    AND (p_produtos   IS NULL OR "DESCRICAO_NCM" = ANY(p_produtos))
    AND (p_ano_corte  IS NULL OR "ANO"         >= p_ano_corte)
    AND (p_ano_fim    IS NULL OR "ANO"         <= p_ano_fim)
    AND (p_mes_max    IS NULL OR "MÊS"::int    <= p_mes_max)
    AND (p_mes_min    IS NULL OR "MÊS"::int    >= p_mes_min)
),
filtered AS (
  SELECT target_col AS entity, fob, price_c9l
  FROM base
  WHERE filter_col = p_filter_val AND target_col IS NOT NULL
),
grand  AS (SELECT COALESCE(SUM(fob), 0) AS t FROM filtered),
ranked AS (
  SELECT
    entity,
    SUM(fob) AS v,
    SUM(fob) / NULLIF(SUM(CASE WHEN price_c9l > 0 THEN fob / price_c9l END), 0) AS avg_p,
    ROW_NUMBER() OVER (ORDER BY SUM(fob) DESC) AS rn
  FROM filtered
  GROUP BY entity
)
SELECT
  entity,
  ROUND((v / NULLIF(g.t, 0)) * 100, 1) AS share_pct,
  ROUND(avg_p::numeric, 2)              AS avg_price_c9l
FROM ranked CROSS JOIN grand g
WHERE rn <= p_top_n
ORDER BY share_pct DESC;
$_$;


--
-- Name: market_brasil_imports_distinct_tipos(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_brasil_imports_distinct_tipos"() RETURNS TABLE("tipo" "text")
    LANGUAGE "sql" STABLE
    SET "statement_timeout" TO '120s'
    AS $$
  SELECT DISTINCT trim("DESCRICAO_NCM"::text) AS tipo
  FROM market_brasil_imports
  WHERE "DESCRICAO_NCM" IS NOT NULL
    AND trim("DESCRICAO_NCM"::text) <> ''
  ORDER BY 1;
$$;


--
-- Name: market_brasil_imports_entity_rank("text", "text", "text", "text"[], integer, integer, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_brasil_imports_entity_rank"("p_dim" "text", "p_val" "text", "p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer) RETURNS TABLE("matched_entity" "text", "share_pct" numeric, "rank_position" bigint, "total_entities" bigint, "avg_price_c9l" numeric, "similarity_score" numeric)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH all_dim AS (
  SELECT
    CASE p_dim
      WHEN 'marca'           THEN "MARCA RELATORIO"
      WHEN 'rotulo'          THEN "MARCA COMPLETA"
      WHEN 'distribuidor'    THEN "PROVÁVEL DISTRIBUIDOR"
      WHEN 'pais_origem'     THEN "PAIS ORIGEM"
      WHEN 'distribuicao'    THEN "DISTRIBUIÇÃO"
      WHEN 'tipo'            THEN "TIPO"
      WHEN 'segmento'        THEN "SEG PREÇO FOB / C9L"
      WHEN 'uva'             THEN "UVA"
      WHEN 'regiao'          THEN "REGIAO"
      WHEN 'subregiao'       THEN "SUBREGIAO"
      WHEN 'continente'      THEN "CONTINENTE"
      WHEN 'tipo_espumantes' THEN "TIPO ESPUMANTES"
      WHEN 'formato_garrafa' THEN "LITRO / GF"::text
      ELSE NULL
    END AS entity,
    COALESCE("FOB US$", 0) AS fob,
    "US$/C9L"              AS price_c9l
  FROM market_brasil_imports
  WHERE
    COALESCE("FOB US$", 0) > 0
    AND (p_produtos   IS NULL OR "DESCRICAO_NCM" = ANY(p_produtos))
    AND (p_ano_corte  IS NULL OR "ANO"        >= p_ano_corte)
    AND (p_ano_fim    IS NULL OR "ANO"        <= p_ano_fim)
    AND (p_mes_max    IS NULL OR "MÊS"::int   <= p_mes_max)
    AND (p_mes_min    IS NULL OR "MÊS"::int   >= p_mes_min)
),
valid AS (
  SELECT entity, fob, price_c9l FROM all_dim WHERE entity IS NOT NULL
),
grand AS (
  SELECT COALESCE(SUM(fob), 0) AS t FROM valid
),
per_entity AS (
  SELECT
    entity,
    SUM(fob) AS v,
    -- preço médio ponderado por FOB (fórmula v107)
    SUM(fob) / NULLIF(SUM(CASE WHEN price_c9l > 0 THEN fob / price_c9l END), 0) AS avg_p
  FROM valid
  GROUP BY entity
),
-- Fuzzy: encontra a entidade mais próxima ao p_val (trigrama + sem acento)
best_match AS (
  SELECT
    entity AS matched_ent,
    ROUND(
      similarity(lower(unaccent(entity)), lower(unaccent(p_val)))::numeric,
      4
    ) AS sim
  FROM per_entity
  ORDER BY similarity(lower(unaccent(entity)), lower(unaccent(p_val))) DESC
  LIMIT 1
),
ranked AS (
  SELECT
    entity, v, avg_p,
    ROW_NUMBER() OVER (ORDER BY v DESC) AS rn,
    COUNT(*)     OVER ()                AS total_ent
  FROM per_entity
)
SELECT
  bm.matched_ent                                  AS matched_entity,
  ROUND((r.v / NULLIF(g.t, 0)) * 100, 1)         AS share_pct,
  r.rn                                            AS rank_position,
  r.total_ent                                     AS total_entities,
  ROUND(r.avg_p::numeric, 2)                      AS avg_price_c9l,
  bm.sim                                          AS similarity_score
FROM ranked r
CROSS JOIN grand g
CROSS JOIN best_match bm
WHERE r.entity = bm.matched_ent
  -- Rejeita matches ruins (< 30% similaridade) para evitar resultados errados
  AND bm.sim >= 0.30;
$_$;


--
-- Name: market_brasil_imports_filtered("text", integer, integer, integer, integer, integer, "text", "text"[], "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_brasil_imports_filtered"("p_dimension" "text", "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_rank_by" "text" DEFAULT 'fob'::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_filter1_dim" "text" DEFAULT NULL::"text", "p_filter1_val" "text" DEFAULT NULL::"text", "p_filter2_dim" "text" DEFAULT NULL::"text", "p_filter2_val" "text" DEFAULT NULL::"text", "p_filter3_dim" "text" DEFAULT NULL::"text", "p_filter3_val" "text" DEFAULT NULL::"text", "p_filter4_dim" "text" DEFAULT NULL::"text", "p_filter4_val" "text" DEFAULT NULL::"text", "p_filter5_dim" "text" DEFAULT NULL::"text", "p_filter5_val" "text" DEFAULT NULL::"text", "p_filter6_dim" "text" DEFAULT NULL::"text", "p_filter6_val" "text" DEFAULT NULL::"text", "p_filter7_dim" "text" DEFAULT NULL::"text", "p_filter7_val" "text" DEFAULT NULL::"text", "p_filter8_dim" "text" DEFAULT NULL::"text", "p_filter8_val" "text" DEFAULT NULL::"text", "p_filter9_dim" "text" DEFAULT NULL::"text", "p_filter9_val" "text" DEFAULT NULL::"text", "p_filter10_dim" "text" DEFAULT NULL::"text", "p_filter10_val" "text" DEFAULT NULL::"text", "p_preco_min_usd" numeric DEFAULT NULL::numeric, "p_preco_max_usd" numeric DEFAULT NULL::numeric) RETURNS TABLE("rank" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "volume_cx9l" numeric)
    LANGUAGE "plpgsql" STABLE
    SET "statement_timeout" TO '120s'
    AS $_$
DECLARE
  dmap jsonb := '{
    "marca":"MARCA RELATORIO", "rotulo":"MARCA COMPLETA",
    "pais_origem":"PAIS ORIGEM", "tipo":"TIPO",
    "segmento":"SEG PREÇO FOB / C9L", "seg":"SEG", "uva":"UVA",
    "regiao":"REGIAO", "subregiao":"SUBREGIAO", "continente":"CONTINENTE",
    "distribuidor":"PROVÁVEL DISTRIBUIDOR", "importador":"PROVÁVEL DISTRIBUIDOR",
    "distribuicao":"DISTRIBUIÇÃO", "tipo_espumantes":"TIPO ESPUMANTES",
    "produto":"DESCRICAO_NCM", "descricao_ncm":"DESCRICAO_NCM",
    "formato_garrafa":"LITRO / GF"
  }'::jsonb;
  dim_col text; rank_expr text; where_f text := 'TRUE';
  d text; v text; c text;
BEGIN
  dim_col := dmap ->> lower(coalesce(p_dimension, ''));
  IF dim_col IS NULL THEN RETURN; END IF;
  rank_expr := CASE WHEN lower(coalesce(p_rank_by,'fob')) IN ('volume','cx9l','vol') THEN 'cx' ELSE 'fob' END;

  FOR d, v IN SELECT * FROM (VALUES
    (p_filter1_dim,p_filter1_val),(p_filter2_dim,p_filter2_val),
    (p_filter3_dim,p_filter3_val),(p_filter4_dim,p_filter4_val),
    (p_filter5_dim,p_filter5_val),(p_filter6_dim,p_filter6_val),
    (p_filter7_dim,p_filter7_val),(p_filter8_dim,p_filter8_val),
    (p_filter9_dim,p_filter9_val),(p_filter10_dim,p_filter10_val)
  ) AS f(d,v)
  LOOP
    c := dmap ->> lower(coalesce(d, ''));
    IF c IS NOT NULL AND coalesce(v, '') <> '' THEN
      where_f := where_f || format(' AND _market_ai_fold_text(%I::text) LIKE _market_ai_fold_text(%L)', c, '%' || upper(v) || '%');
    END IF;
  END LOOP;

  RETURN QUERY EXECUTE format($q$
    WITH base AS (
      SELECT regexp_replace(trim(%1$I::text), '\s+', ' ', 'g') AS ent,
             _mkt_num("FOB US$"::text) AS fob,
             _mkt_num("C9L"::text) AS cx
      FROM market_brasil_imports
      WHERE ($1 IS NULL OR _mkt_num("ANO"::text)::int >= $1)
        AND ($2 IS NULL OR _mkt_num("ANO"::text)::int <= $2)
        AND ($3 IS NULL OR _mkt_mes("MÊS"::text) >= $3)
        AND ($4 IS NULL OR _mkt_mes("MÊS"::text) <= $4)
        AND ($5 IS NULL OR upper("DESCRICAO_NCM"::text) = ANY (SELECT upper(unnest($5))))
        AND ($6 IS NULL OR _mkt_num("FOB US$"::text) / NULLIF(_mkt_num("C9L"::text), 0) >= $6)
        AND ($7 IS NULL OR _mkt_num("FOB US$"::text) / NULLIF(_mkt_num("C9L"::text), 0) <= $7)
        AND (%2$s)
    ), agg AS (
      SELECT ent, SUM(fob) AS fob, SUM(cx) AS cx FROM base GROUP BY ent
    ), tot AS (
      SELECT NULLIF(SUM(%3$s), 0) AS t FROM agg
    )
    SELECT row_number() OVER (ORDER BY agg.%3$s DESC)::int,
           COALESCE(NULLIF(trim(agg.ent), ''), 'Outros (sem especificação)'),
           round(agg.%3$s / tot.t * 100, 1),
           CASE WHEN agg.cx > 0 THEN round(agg.fob / agg.cx, 1) ELSE NULL END,
           round(agg.cx, 1)
    FROM agg, tot ORDER BY agg.%3$s DESC LIMIT $8
  $q$, dim_col, where_f, rank_expr)
  USING p_ano_corte, p_ano_fim, p_mes_min, p_mes_max, p_produtos,
    p_preco_min_usd, p_preco_max_usd, COALESCE(p_top_n, 15);
END;
$_$;


--
-- Name: market_brasil_imports_opportunities("text", numeric, numeric, integer, "text"[], integer, integer, integer, integer, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_brasil_imports_opportunities"("p_dimension" "text", "p_price_pct_above" numeric DEFAULT 20, "p_share_max" numeric DEFAULT 5, "p_top_n" integer DEFAULT 15, "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_country_val" "text" DEFAULT NULL::"text") RETURNS TABLE("entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "price_premium_pct" numeric, "mkt_avg_price" numeric)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH raw AS (
  SELECT
    CASE p_dimension
      WHEN 'marca'            THEN "MARCA RELATORIO"
      WHEN 'rotulo'           THEN "MARCA COMPLETA"
      WHEN 'distribuidor'     THEN "PROVÁVEL DISTRIBUIDOR"
      WHEN 'pais_origem'      THEN "PAIS ORIGEM"
      WHEN 'distribuicao'     THEN "DISTRIBUIÇÃO"
      WHEN 'tipo'             THEN "TIPO"
      WHEN 'segmento'         THEN "SEG PREÇO FOB / C9L"
      WHEN 'uva'              THEN "UVA"
      WHEN 'regiao'           THEN "REGIAO"
      WHEN 'subregiao'        THEN "SUBREGIAO"
      WHEN 'continente'       THEN "CONTINENTE"
      WHEN 'tipo_espumantes'  THEN "TIPO ESPUMANTES"
      WHEN 'formato_garrafa'  THEN CAST("LITRO / GF" AS text)
    END                       AS entity,
    COALESCE("FOB US$", 0)   AS fob,
    "US$/C9L"                 AS price_c9l
  FROM market_brasil_imports
  WHERE
    COALESCE("FOB US$", 0) > 0
    AND (p_produtos    IS NULL OR "DESCRICAO_NCM" = ANY(p_produtos))
    AND (p_ano_corte   IS NULL OR "ANO"           >= p_ano_corte)
    AND (p_ano_fim     IS NULL OR "ANO"           <= p_ano_fim)
    AND (p_mes_max     IS NULL OR "MÊS"::int      <= p_mes_max)
    AND (p_mes_min     IS NULL OR "MÊS"::int      >= p_mes_min)
    AND (p_country_val IS NULL OR LOWER(TRIM("PAIS ORIGEM")) = LOWER(TRIM(p_country_val)))
),
market AS (
  SELECT
    SUM(fob) AS total_fob,
    SUM(CASE WHEN price_c9l IS NOT NULL THEN fob * price_c9l ELSE 0 END) /
    NULLIF(SUM(CASE WHEN price_c9l IS NOT NULL THEN fob ELSE 0 END), 0) AS mkt_avg
  FROM raw
),
by_entity AS (
  SELECT entity, SUM(fob) AS fob,
    SUM(CASE WHEN price_c9l IS NOT NULL THEN fob ELSE 0 END) AS pw,
    SUM(CASE WHEN price_c9l IS NOT NULL THEN fob * price_c9l ELSE 0 END) AS pfob
  FROM raw WHERE entity IS NOT NULL GROUP BY entity
)
SELECT
  e.entity,
  ROUND((e.fob / NULLIF(m.total_fob, 0) * 100)::numeric, 2)         AS share_pct,
  ROUND((e.pfob / NULLIF(e.pw, 0))::numeric, 2)                      AS avg_price_c9l,
  ROUND(((e.pfob/NULLIF(e.pw,0))/NULLIF(m.mkt_avg,0) - 1)*100, 1)  AS price_premium_pct,
  ROUND(m.mkt_avg::numeric, 2)                                        AS mkt_avg_price
FROM by_entity e CROSS JOIN market m
WHERE e.pw > 0
  AND (e.pfob/NULLIF(e.pw,0)) > m.mkt_avg * (1 + p_price_pct_above/100.0)
  AND (e.fob/NULLIF(m.total_fob,0)*100) < p_share_max
ORDER BY (e.pfob/NULLIF(e.pw,0)) DESC NULLS LAST
LIMIT p_top_n;
$_$;


--
-- Name: market_brasil_imports_pareto(integer, integer, "text"[], integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_brasil_imports_pareto"("p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_top_n" integer DEFAULT 20) RETURNS TABLE("MARCA RELATORIO" "text", "share_pct" numeric, "preco_medio_usd" numeric, "volume_cx9l" numeric)
    LANGUAGE "sql" STABLE
    SET "statement_timeout" TO '120s'
    AS $_$
  WITH base AS (
    -- Normaliza espaços: trim + colapsa múltiplos espaços em um único
    SELECT regexp_replace(trim("MARCA RELATORIO"::text), '\s+', ' ', 'g') AS ent,
           _mkt_num("FOB US$"::text) AS fob,
           _mkt_num("C9L"::text)     AS cx
    FROM market_brasil_imports
    WHERE (p_ano_corte IS NULL OR _mkt_num("ANO"::text)::int >= p_ano_corte)
      AND (p_ano_fim   IS NULL OR _mkt_num("ANO"::text)::int <= p_ano_fim)
      AND (p_produtos  IS NULL OR upper("DESCRICAO_NCM"::text) = ANY (
            SELECT upper(unnest(p_produtos))
          ))
  ), agg AS (
    SELECT ent, SUM(fob) AS fob, SUM(cx) AS cx
    FROM base
    GROUP BY ent
  ), tot AS (
    SELECT NULLIF(SUM(fob), 0) AS t FROM agg
  )
  SELECT COALESCE(NULLIF(trim(ent), ''), 'Outros (sem especificação)'),
         round(fob / tot.t * 100, 1)                                   AS share_pct,
         CASE WHEN cx > 0 THEN round(fob / cx, 2) ELSE NULL END        AS preco_medio_usd,
         round(cx, 1)                                                   AS volume_cx9l
  FROM agg, tot
  WHERE fob > 0
  ORDER BY fob DESC
  LIMIT COALESCE(p_top_n, 20);
$_$;


--
-- Name: market_brasil_imports_seasonality("text", "text"[], integer, "text"[], "text", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_brasil_imports_seasonality"("p_dimension" "text", "p_entities" "text"[] DEFAULT NULL::"text"[], "p_top_n" integer DEFAULT 5, "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_country_val" "text" DEFAULT NULL::"text", "p_min_years" integer DEFAULT 2) RETURNS TABLE("entity" "text", "mes" integer, "mes_label" "text", "avg_share_month" numeric, "overall_avg" numeric, "seasonal_index" numeric, "seasonal_label" "text", "annual_slope_pp" numeric, "years_of_data" integer)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH raw AS (
  SELECT
    CASE p_dimension
      WHEN 'marca'            THEN "MARCA RELATORIO"
      WHEN 'distribuidor'     THEN "PROVÁVEL DISTRIBUIDOR"
      WHEN 'pais_origem'      THEN "PAIS ORIGEM"
      WHEN 'distribuicao'     THEN "DISTRIBUIÇÃO"
      WHEN 'tipo'             THEN "TIPO"
      WHEN 'segmento'         THEN "SEG PREÇO FOB / C9L"
      WHEN 'uva'              THEN "UVA"
      WHEN 'regiao'           THEN "REGIAO"
      WHEN 'subregiao'        THEN "SUBREGIAO"
      WHEN 'continente'       THEN "CONTINENTE"
      WHEN 'tipo_espumantes'  THEN "TIPO ESPUMANTES"
      WHEN 'formato_garrafa'  THEN CAST("LITRO / GF" AS text)
    END                       AS entity,
    "ANO"                     AS ano,
    "MÊS"::int                AS mes,
    COALESCE("FOB US$", 0)   AS fob
  FROM market_brasil_imports
  WHERE
    COALESCE("FOB US$", 0) > 0
    AND (p_produtos   IS NULL OR "DESCRICAO_NCM" = ANY(p_produtos))
    AND (p_country_val IS NULL OR "PAIS ORIGEM"  = p_country_val)
),
-- Share de cada entidade em cada (ano, mês) relativo ao total do mercado naquele mês
month_totals AS (
  SELECT ano, mes, SUM(fob) AS total_fob_month
  FROM raw
  WHERE entity IS NOT NULL
  GROUP BY ano, mes
),
entity_month AS (
  SELECT
    r.entity, r.ano, r.mes,
    SUM(r.fob) AS efob
  FROM raw r
  WHERE entity IS NOT NULL
  GROUP BY r.entity, r.ano, r.mes
),
entity_month_share AS (
  SELECT
    em.entity, em.ano, em.mes,
    ROUND((em.efob / NULLIF(mt.total_fob_month, 0) * 100)::numeric, 4) AS share_pct
  FROM entity_month em
  JOIN month_totals mt USING (ano, mes)
),
-- Selecionar as top N entidades por volume total (ou as entidades especificadas)
top_entities AS (
  SELECT entity
  FROM (
    SELECT entity, SUM(efob) AS total_vol, COUNT(DISTINCT ano) AS yrs
    FROM entity_month
    WHERE (p_entities IS NULL OR entity = ANY(p_entities))
    GROUP BY entity
    HAVING COUNT(DISTINCT ano) >= p_min_years
  ) t
  ORDER BY total_vol DESC
  LIMIT CASE WHEN p_entities IS NOT NULL THEN NULL ELSE p_top_n END
),
-- Share médio por (entity, mes) ao longo de todos os anos
avg_by_month AS (
  SELECT
    ems.entity,
    ems.mes,
    ROUND(AVG(ems.share_pct)::numeric, 4) AS avg_share_month,
    COUNT(DISTINCT ems.ano)               AS years_of_data
  FROM entity_month_share ems
  JOIN top_entities te USING (entity)
  GROUP BY ems.entity, ems.mes
),
-- Média geral por entidade (sum of monthly avgs / 12)
overall_avg AS (
  SELECT entity, ROUND(AVG(avg_share_month)::numeric, 4) AS overall_avg
  FROM avg_by_month
  GROUP BY entity
),
-- Tendência estrutural: slope da série anual (regressão linear simples)
annual_share AS (
  SELECT
    ems.entity,
    ems.ano,
    ROUND(AVG(ems.share_pct)::numeric, 4) AS annual_avg_share
  FROM entity_month_share ems
  JOIN top_entities te USING (entity)
  GROUP BY ems.entity, ems.ano
),
slope_calc AS (
  SELECT
    entity,
    -- OLS slope: (n*Σxy - Σx*Σy) / (n*Σx² - (Σx)²)
    ROUND(
      (
        COUNT(*) * SUM(ano::numeric * annual_avg_share) -
        SUM(ano::numeric) * SUM(annual_avg_share)
      ) / NULLIF(
        COUNT(*) * SUM(ano::numeric * ano::numeric) -
        SUM(ano::numeric) * SUM(ano::numeric),
        0
      )::numeric, 3
    ) AS annual_slope_pp
  FROM annual_share
  GROUP BY entity
  HAVING COUNT(*) >= p_min_years
)
SELECT
  abm.entity,
  abm.mes,
  TO_CHAR(TO_DATE(abm.mes::text, 'MM'), 'Mon')  AS mes_label,
  abm.avg_share_month,
  oa.overall_avg,
  ROUND((abm.avg_share_month / NULLIF(oa.overall_avg, 0))::numeric, 3) AS seasonal_index,
  CASE
    WHEN abm.avg_share_month / NULLIF(oa.overall_avg, 0) >= 1.2 THEN 'PICO'
    WHEN abm.avg_share_month / NULLIF(oa.overall_avg, 0) <= 0.8 THEN 'VALE'
    ELSE 'NORMAL'
  END                                           AS seasonal_label,
  sc.annual_slope_pp,
  abm.years_of_data
FROM avg_by_month abm
JOIN overall_avg oa USING (entity)
LEFT JOIN slope_calc sc USING (entity)
ORDER BY oa.overall_avg DESC, abm.entity, abm.mes;
$_$;


--
-- Name: market_brasil_imports_series("text", "text"[], integer, integer, integer, integer, "text", "text"[], integer, "text", "text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_brasil_imports_series"("p_dimension" "text", "p_entities" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_dir_value" "text" DEFAULT NULL::"text", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_top_n" integer DEFAULT 5, "p_filter1_dim" "text" DEFAULT NULL::"text", "p_filter1_val" "text" DEFAULT NULL::"text", "p_country_val" "text" DEFAULT NULL::"text") RETURNS TABLE("ano" integer, "mes" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH dim_base AS (
  SELECT
    "ANO"::int AS ano,
    -- Parse correto: "G-JUL" → 7, "D-ABR" → 4, etc.
    CASE
      WHEN "MÊS" ~ '^[0-9]+$' THEN "MÊS"::int
      ELSE CASE SPLIT_PART("MÊS", '-', 2)
        WHEN 'JAN' THEN 1  WHEN 'FEV' THEN 2  WHEN 'MAR' THEN 3
        WHEN 'ABR' THEN 4  WHEN 'MAI' THEN 5  WHEN 'JUN' THEN 6
        WHEN 'JUL' THEN 7  WHEN 'AGO' THEN 8  WHEN 'SET' THEN 9
        WHEN 'OUT' THEN 10 WHEN 'NOV' THEN 11 WHEN 'DEZ' THEN 12
        ELSE NULL
      END
    END AS mes,
    CASE p_dimension
      WHEN 'marca'           THEN TRIM("MARCA RELATORIO")
      WHEN 'rotulo'          THEN TRIM("MARCA COMPLETA")
      WHEN 'distribuidor'    THEN TRIM("PROVÁVEL DISTRIBUIDOR")
      WHEN 'pais_origem'     THEN TRIM("PAIS ORIGEM")
      WHEN 'distribuicao'    THEN TRIM("DISTRIBUIÇÃO")
      WHEN 'tipo'            THEN TRIM("TIPO")
      WHEN 'segmento'        THEN TRIM("SEG PREÇO FOB / C9L")
      WHEN 'uva'             THEN TRIM("UVA")
      WHEN 'regiao'          THEN TRIM("REGIAO")
      WHEN 'subregiao'       THEN TRIM("SUBREGIAO")
      WHEN 'continente'      THEN TRIM("CONTINENTE")
      WHEN 'tipo_espumantes' THEN TRIM("TIPO ESPUMANTES")
      WHEN 'formato_garrafa' THEN TRIM(CAST("LITRO / GF" AS text))
      WHEN 'produto'         THEN TRIM("DESCRICAO_NCM")
      ELSE NULL
    END AS entity,
    COALESCE("FOB US$", 0) AS fob,
    "US$/C9L"              AS price_c9l
  FROM market_brasil_imports
  WHERE
    COALESCE("FOB US$", 0) > 0
    AND (p_produtos    IS NULL OR "DESCRICAO_NCM" = ANY(p_produtos))
    AND (p_ano_corte   IS NULL OR "ANO"           >= p_ano_corte)
    AND (p_ano_fim     IS NULL OR "ANO"           <= p_ano_fim)
    AND (p_country_val IS NULL OR LOWER(TRIM("PAIS ORIGEM")) = LOWER(TRIM(p_country_val)))
    AND (p_filter1_dim IS NULL OR p_filter1_val IS NULL OR
      CASE p_filter1_dim
        WHEN 'marca'           THEN LOWER(TRIM("MARCA RELATORIO"))
        WHEN 'rotulo'          THEN LOWER(TRIM("MARCA COMPLETA"))
        WHEN 'distribuidor'    THEN LOWER(TRIM("PROVÁVEL DISTRIBUIDOR"))
        WHEN 'pais_origem'     THEN LOWER(TRIM("PAIS ORIGEM"))
        WHEN 'distribuicao'    THEN LOWER(TRIM("DISTRIBUIÇÃO"))
        WHEN 'tipo'            THEN LOWER(TRIM("TIPO"))
        WHEN 'segmento'        THEN LOWER(TRIM("SEG PREÇO FOB / C9L"))
        WHEN 'uva'             THEN LOWER(TRIM("UVA"))
        WHEN 'regiao'          THEN LOWER(TRIM("REGIAO"))
        WHEN 'subregiao'       THEN LOWER(TRIM("SUBREGIAO"))
        WHEN 'continente'      THEN LOWER(TRIM("CONTINENTE"))
        WHEN 'tipo_espumantes' THEN LOWER(TRIM("TIPO ESPUMANTES"))
        WHEN 'formato_garrafa' THEN LOWER(TRIM(CAST("LITRO / GF" AS text)))
        WHEN 'produto'         THEN LOWER(TRIM("DESCRICAO_NCM"))
      END = LOWER(TRIM(p_filter1_val))
    )
),
-- Filtra mes_max/mes_min DEPOIS do parse correto
dim_valid AS (
  SELECT * FROM dim_base
  WHERE
    mes IS NOT NULL
    AND (p_mes_max IS NULL OR mes <= p_mes_max)
    AND (p_mes_min IS NULL OR mes >= p_mes_min)
),
period_totals AS (
  SELECT ano, mes, SUM(fob) AS period_total
  FROM dim_valid
  GROUP BY ano, mes
),
top_ent AS (
  SELECT entity FROM dim_valid WHERE entity IS NOT NULL
  GROUP BY entity ORDER BY SUM(fob) DESC LIMIT p_top_n
),
active_entities AS (
  SELECT unnest(p_entities) AS entity
  UNION ALL
  SELECT entity FROM top_ent WHERE p_entities IS NULL
),
entity_monthly AS (
  SELECT
    d.ano, d.mes, d.entity,
    SUM(d.fob)                                                                            AS v,
    SUM(d.fob) / NULLIF(SUM(CASE WHEN d.price_c9l > 0 THEN d.fob / d.price_c9l END), 0) AS avg_p
  FROM dim_valid d
  JOIN active_entities ae ON ae.entity = d.entity
  WHERE d.entity IS NOT NULL
  GROUP BY d.ano, d.mes, d.entity
)
SELECT
  em.ano,
  em.mes,
  em.entity,
  ROUND((em.v / NULLIF(pt.period_total, 0)) * 100, 1) AS share_pct,
  ROUND(em.avg_p::numeric, 2)                          AS avg_price_c9l
FROM entity_monthly em
JOIN period_totals pt ON pt.ano = em.ano AND pt.mes = em.mes
ORDER BY em.ano, em.mes, em.v DESC;
$_$;


--
-- Name: market_brasil_imports_trending("text", integer, integer, integer, integer, "text"[], integer, "text", "text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_brasil_imports_trending"("p_dimension" "text", "p_ano_base" integer, "p_ano_cmp" integer, "p_mes_min" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_top_n" integer DEFAULT 15, "p_country_val" "text" DEFAULT NULL::"text", "p_filter1_dim" "text" DEFAULT NULL::"text", "p_filter1_val" "text" DEFAULT NULL::"text") RETURNS TABLE("entity" "text", "share_base" numeric, "share_cmp" numeric, "delta_pp" numeric, "price_base" numeric, "price_cmp" numeric, "delta_price_pct" numeric)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH raw AS (
  SELECT
    CASE p_dimension
      WHEN 'marca'            THEN "MARCA RELATORIO"
      WHEN 'rotulo'           THEN "MARCA COMPLETA"
      WHEN 'distribuidor'     THEN "PROVÁVEL DISTRIBUIDOR"
      WHEN 'pais_origem'      THEN "PAIS ORIGEM"
      WHEN 'distribuicao'     THEN "DISTRIBUIÇÃO"
      WHEN 'tipo'             THEN "TIPO"
      WHEN 'segmento'         THEN "SEG PREÇO FOB / C9L"
      WHEN 'uva'              THEN "UVA"
      WHEN 'regiao'           THEN "REGIAO"
      WHEN 'subregiao'        THEN "SUBREGIAO"
      WHEN 'continente'       THEN "CONTINENTE"
      WHEN 'tipo_espumantes'  THEN "TIPO ESPUMANTES"
      WHEN 'formato_garrafa'  THEN CAST("LITRO / GF" AS text)
    END                       AS entity,
    "ANO"                     AS ano,
    COALESCE("FOB US$", 0)   AS fob,
    "US$/C9L"                 AS price_c9l
  FROM market_brasil_imports
  WHERE
    "ANO" IN (p_ano_base, p_ano_cmp)
    AND (p_produtos    IS NULL OR "DESCRICAO_NCM" = ANY(p_produtos))
    AND (p_country_val IS NULL OR LOWER(TRIM("PAIS ORIGEM")) = LOWER(TRIM(p_country_val)))
    AND (p_mes_min     IS NULL OR "MÊS"::int     >= p_mes_min)
    AND (p_mes_max     IS NULL OR "MÊS"::int     <= p_mes_max)
    AND (p_filter1_dim IS NULL OR p_filter1_val IS NULL OR
      CASE p_filter1_dim
        WHEN 'marca'            THEN LOWER(TRIM("MARCA RELATORIO"))
        WHEN 'rotulo'           THEN LOWER(TRIM("MARCA COMPLETA"))
        WHEN 'distribuidor'     THEN LOWER(TRIM("PROVÁVEL DISTRIBUIDOR"))
        WHEN 'pais_origem'      THEN LOWER(TRIM("PAIS ORIGEM"))
        WHEN 'distribuicao'     THEN LOWER(TRIM("DISTRIBUIÇÃO"))
        WHEN 'tipo'             THEN LOWER(TRIM("TIPO"))
        WHEN 'segmento'         THEN LOWER(TRIM("SEG PREÇO FOB / C9L"))
        WHEN 'uva'              THEN LOWER(TRIM("UVA"))
        WHEN 'regiao'           THEN LOWER(TRIM("REGIAO"))
        WHEN 'subregiao'        THEN LOWER(TRIM("SUBREGIAO"))
        WHEN 'continente'       THEN LOWER(TRIM("CONTINENTE"))
        WHEN 'tipo_espumantes'  THEN LOWER(TRIM("TIPO ESPUMANTES"))
        WHEN 'formato_garrafa'  THEN LOWER(TRIM(CAST("LITRO / GF" AS text)))
      END = LOWER(TRIM(p_filter1_val))
    )
),
totals AS (SELECT ano, SUM(fob) AS total_fob FROM raw GROUP BY ano),
by_entity AS (
  SELECT
    entity, ano,
    SUM(fob) AS fob,
    SUM(CASE WHEN price_c9l IS NOT NULL THEN fob           ELSE 0 END) AS pw,
    SUM(CASE WHEN price_c9l IS NOT NULL THEN fob * price_c9l ELSE 0 END) AS pfob
  FROM raw
  WHERE entity IS NOT NULL AND fob > 0
  GROUP BY entity, ano
),
base_rows AS (SELECT * FROM by_entity WHERE ano = p_ano_base),
cmp_rows  AS (SELECT * FROM by_entity WHERE ano = p_ano_cmp)
SELECT
  COALESCE(b.entity, c.entity) AS entity,
  ROUND((b.fob / NULLIF(tb.total_fob, 0) * 100)::numeric, 2)  AS share_base,
  ROUND((c.fob / NULLIF(tc.total_fob, 0) * 100)::numeric, 2)  AS share_cmp,
  ROUND((COALESCE(c.fob/NULLIF(tc.total_fob,0),0) - COALESCE(b.fob/NULLIF(tb.total_fob,0),0)) * 100, 2) AS delta_pp,
  ROUND((b.pfob / NULLIF(b.pw, 0))::numeric, 2) AS price_base,
  ROUND((c.pfob / NULLIF(c.pw, 0))::numeric, 2) AS price_cmp,
  ROUND(CASE WHEN b.pw > 0 AND b.pfob > 0 AND c.pw > 0
    THEN ((c.pfob/NULLIF(c.pw,0))/NULLIF(b.pfob/NULLIF(b.pw,0),0) - 1) * 100
    ELSE NULL END::numeric, 1) AS delta_price_pct
FROM base_rows b
FULL OUTER JOIN cmp_rows c USING (entity)
CROSS JOIN (SELECT total_fob FROM totals WHERE ano = p_ano_base) tb
CROSS JOIN (SELECT total_fob FROM totals WHERE ano = p_ano_cmp)  tc
ORDER BY ABS(COALESCE(c.fob/NULLIF(tc.total_fob,0),0) - COALESCE(b.fob/NULLIF(tb.total_fob,0),0)) DESC NULLS LAST
LIMIT p_top_n;
$_$;


--
-- Name: market_brasil_total_fob(integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_brasil_total_fob"("p_ano_corte" integer, "p_ano_fim" integer) RETURNS numeric
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
  SELECT COALESCE(SUM("FOB US$"::numeric), 0)
  FROM market_brasil_imports
  WHERE "ANO" BETWEEN p_ano_corte AND p_ano_fim;
$_$;


--
-- Name: market_global_anos("text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_global_anos"("p_pais_base" "text" DEFAULT NULL::"text", "p_direcao" "text" DEFAULT NULL::"text") RETURNS TABLE("ano" integer)
    LANGUAGE "sql" STABLE
    SET "statement_timeout" TO '120s'
    AS $$
  SELECT DISTINCT _mg_int(("ANO")::text) AS ano
  FROM market_global
  WHERE _mg_int(("ANO")::text) IS NOT NULL
    AND (p_pais_base IS NULL OR upper("país base") = upper(p_pais_base))
    AND (p_direcao   IS NULL OR upper("IMP/EXP")   = upper(p_direcao))
  ORDER BY 1 DESC;
$$;


--
-- Name: market_global_entity_rank("text", "text", "text", "text", "text"[], integer, integer, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_global_entity_rank"("p_pais_base" "text", "p_direcao" "text", "p_dim" "text", "p_val" "text", "p_hts_codes" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer) RETURNS TABLE("matched_entity" "text", "share_pct" numeric, "rank_position" bigint, "total_entities" bigint, "avg_price_c9l" numeric, "cx9l" numeric, "similarity_score" numeric)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    CASE p_dim
      WHEN 'pais_origem'   THEN "País de Origem"
      WHEN 'codigo_hts'    THEN "Código HTS"::text
      WHEN 'descricao_hts' THEN "DESCRICAO HTS"
      ELSE NULL
    END AS entity,
    COALESCE(NULLIF(REGEXP_REPLACE(REPLACE(REPLACE(TRIM(COALESCE("FOB US$",'')),'.',''),',','.'), '[^0-9.]','','g'),'')::numeric, 0) AS fob,
    COALESCE(NULLIF(REGEXP_REPLACE(REPLACE(REPLACE(TRIM(COALESCE("CX9L",   '')),'.',''),',','.'), '[^0-9.]','','g'),'')::numeric, 0) AS vol
  FROM market_global
  WHERE lower("país base") = lower(p_pais_base)
    AND upper("IMP/EXP")   = upper(p_direcao)
    AND (p_hts_codes IS NULL OR "Código HTS"::text = ANY(p_hts_codes))
    AND (p_ano_corte IS NULL OR "ANO"::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR "ANO"::int <= p_ano_fim)
    AND (p_mes_min   IS NULL OR SUBSTR(CAST("DATA" AS text),5,2)::int >= p_mes_min)
    AND (p_mes_max   IS NULL OR SUBSTR(CAST("DATA" AS text),5,2)::int <= p_mes_max)
),
valid AS (SELECT entity, fob, vol FROM base WHERE entity IS NOT NULL AND entity <> '' AND fob > 0),
grand AS (SELECT COALESCE(SUM(fob),0) AS t FROM valid),
per_entity AS (SELECT entity, SUM(fob) AS v, SUM(vol) AS total_vol FROM valid GROUP BY entity),
best_match AS (
  SELECT entity AS matched_ent,
    ROUND(similarity(lower(unaccent(entity)), lower(unaccent(p_val)))::numeric,4) AS sim
  FROM per_entity
  ORDER BY similarity(lower(unaccent(entity)), lower(unaccent(p_val))) DESC LIMIT 1
),
ranked AS (
  SELECT entity, v, total_vol,
    ROW_NUMBER() OVER (ORDER BY v DESC) AS rn,
    COUNT(*)     OVER ()                 AS total_ent
  FROM per_entity
)
SELECT bm.matched_ent,
  ROUND((r.v/NULLIF(g.t,0))*100,1), r.rn, r.total_ent,
  ROUND(r.v/NULLIF(r.total_vol,0),2), ROUND(r.total_vol,1), bm.sim
FROM ranked r CROSS JOIN grand g CROSS JOIN best_match bm
WHERE r.entity = bm.matched_ent AND bm.sim >= 0.25;
$_$;


--
-- Name: market_global_exact_trade_price_range("text", "text", integer, integer, integer, integer, integer, "text", "jsonb", numeric, numeric, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_global_exact_trade_price_range"("p_base" "text", "p_dimension" "text", "p_ano_inicio" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_rank_by" "text" DEFAULT 'value'::"text", "p_filters" "jsonb" DEFAULT '[]'::"jsonb", "p_preco_min_usd" numeric DEFAULT NULL::numeric, "p_preco_max_usd" numeric DEFAULT NULL::numeric, "p_direcao" "text" DEFAULT NULL::"text") RETURNS TABLE("rank" integer, "entity" "text", "share_pct" numeric, "avg_price_c9l" numeric, "volume_cx9l" numeric)
    LANGUAGE "plpgsql" STABLE
    SET "statement_timeout" TO '120s'
    AS $_$
DECLARE
  dim_col text;
  entity_expr text;
  where_filters text := 'TRUE';
  filter_item jsonb;
  filter_dim text;
  filter_col text;
  filter_val text;
  filter_count int := 0;
  rank_expr text;
BEGIN
  IF lower(coalesce(p_base, '')) <> 'market_global'
     OR p_preco_min_usd IS NULL OR p_preco_max_usd IS NULL
     OR p_preco_min_usd < 0 OR p_preco_max_usd < p_preco_min_usd THEN
    RETURN;
  END IF;

  dim_col := CASE lower(coalesce(p_dimension, ''))
    WHEN 'pais_origem'   THEN 'País de Origem'
    WHEN 'pais_base'     THEN 'país base'
    WHEN 'tipo'          THEN 'DESCRICAO HTS'
    WHEN 'categoria_hts' THEN 'DESCRICAO HTS'
    WHEN 'codigo_hts'    THEN 'Código HTS'
    ELSE NULL END;
  IF dim_col IS NULL THEN RETURN; END IF;

  entity_expr := CASE
    WHEN lower(p_dimension) IN ('pais_origem', 'pais_base')
      THEN format('_mg_country_name(%I::text)', dim_col)
    ELSE format('%I::text', dim_col)
  END;

  IF jsonb_typeof(coalesce(p_filters, '[]'::jsonb)) = 'array' THEN
    FOR filter_item IN SELECT * FROM jsonb_array_elements(p_filters) LOOP
      EXIT WHEN filter_count >= 6;
      filter_dim := lower(coalesce(filter_item->>'dim', ''));
      filter_val := trim(coalesce(filter_item->>'val', ''));
      filter_col := CASE filter_dim
        WHEN 'pais_origem'   THEN 'País de Origem'
        WHEN 'pais_base'     THEN 'país base'
        WHEN 'tipo'          THEN 'DESCRICAO HTS'
        WHEN 'categoria_hts' THEN 'DESCRICAO HTS'
        WHEN 'codigo_hts'    THEN 'Código HTS'
        ELSE NULL END;
      IF filter_col IS NOT NULL AND filter_val <> '' THEN
        IF filter_dim IN ('pais_origem', 'pais_base') THEN
          where_filters := where_filters || format(
            ' AND _market_ai_fold_text(_mg_country_name(%I::text)) LIKE _market_ai_fold_text(%L)',
            filter_col,
            '%' || upper(_mg_country_name(filter_val)) || '%'
          );
        ELSE
          where_filters := where_filters || format(
            ' AND _market_ai_fold_text(%I::text) LIKE _market_ai_fold_text(%L)',
            filter_col,
            '%' || upper(filter_val) || '%'
          );
        END IF;
        filter_count := filter_count + 1;
      END IF;
    END LOOP;
  END IF;

  rank_expr := CASE
    WHEN lower(coalesce(p_rank_by, 'value')) IN ('volume', 'cx9l', 'vol') THEN 'cx'
    ELSE 'amount'
  END;

  RETURN QUERY EXECUTE format($q$
    WITH base AS (
      SELECT %1$s AS ent,
             _mg_num(("FOB US$")::text) AS amount,
             _mg_global_cx9l(("FOB US$")::text, ("CX9L")::text) AS cx
      FROM market_global
      WHERE ($1 IS NULL OR _mg_int(("ANO")::text) >= $1)
        AND ($2 IS NULL OR _mg_int(("ANO")::text) <= $2)
        AND ($3 IS NULL OR _mg_mes(("MÊS")::text) >= $3)
        AND ($4 IS NULL OR _mg_mes(("MÊS")::text) <= $4)
        AND ($8 IS NULL OR upper("IMP/EXP"::text) = upper($8))
        AND (%2$s)
    ), scoped AS (
      SELECT * FROM base
      WHERE cx > 0
        AND amount / NULLIF(cx, 0) >= $5
        AND amount / NULLIF(cx, 0) <= $6
    ), aggregate AS (
      SELECT ent, SUM(amount) AS amount, SUM(cx) AS cx
      FROM scoped
      GROUP BY ent
    ), totals AS (
      SELECT NULLIF(SUM(%3$s), 0) AS total FROM aggregate
    )
    SELECT row_number() OVER (ORDER BY aggregate.%3$s DESC)::int,
           COALESCE(NULLIF(trim(aggregate.ent), ''), 'Outros (sem especificação)'),
           round(aggregate.%3$s / totals.total * 100, 1),
           CASE WHEN aggregate.cx > 0 THEN round(aggregate.amount / aggregate.cx, 2) ELSE NULL END,
           round(aggregate.cx, 1)
    FROM aggregate, totals
    ORDER BY aggregate.%3$s DESC
    LIMIT $7
  $q$, entity_expr, where_filters, rank_expr)
  USING p_ano_inicio, p_ano_fim, p_mes_min, p_mes_max,
        p_preco_min_usd, p_preco_max_usd,
        LEAST(GREATEST(COALESCE(p_top_n, 15), 1), 20), p_direcao;
END;
$_$;


--
-- Name: market_global_exact_trade_totals("text", integer, integer, integer, integer, "jsonb", "text"[], numeric, numeric, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_global_exact_trade_totals"("p_base" "text", "p_ano_inicio" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_filters" "jsonb" DEFAULT '[]'::"jsonb", "p_produtos" "text"[] DEFAULT NULL::"text"[], "p_preco_min_usd" numeric DEFAULT NULL::numeric, "p_preco_max_usd" numeric DEFAULT NULL::numeric, "p_direcao" "text" DEFAULT NULL::"text") RETURNS TABLE("total_fob" numeric, "total_cx9l" numeric)
    LANGUAGE "plpgsql" STABLE
    SET "statement_timeout" TO '120s'
    AS $_$
DECLARE
  filter_item jsonb;
  filter_dim text;
  filter_col text;
  filter_val text;
  filter_count int := 0;
  product text;
  product_values text[] := ARRAY[]::text[];
  where_filters text := 'TRUE';
BEGIN
  IF lower(coalesce(p_base, '')) <> 'market_global' THEN RETURN; END IF;
  IF p_preco_min_usd IS NOT NULL AND p_preco_max_usd IS NOT NULL
     AND p_preco_max_usd < p_preco_min_usd THEN
    RAISE EXCEPTION 'Faixa de preço inválida';
  END IF;

  IF jsonb_typeof(coalesce(p_filters, '[]'::jsonb)) = 'array' THEN
    FOR filter_item IN SELECT * FROM jsonb_array_elements(p_filters) LOOP
      EXIT WHEN filter_count >= 6;
      filter_dim := lower(coalesce(filter_item->>'dim', ''));
      filter_val := trim(coalesce(filter_item->>'val', ''));
      filter_col := CASE filter_dim
        WHEN 'pais_origem'   THEN 'País de Origem'
        WHEN 'pais_base'     THEN 'país base'
        WHEN 'tipo'          THEN 'DESCRICAO HTS'
        WHEN 'categoria_hts' THEN 'DESCRICAO HTS'
        WHEN 'codigo_hts'    THEN 'Código HTS'
        ELSE NULL END;
      IF filter_col IS NOT NULL AND filter_val <> '' THEN
        IF filter_dim IN ('pais_origem', 'pais_base') THEN
          where_filters := where_filters || format(
            ' AND _market_ai_fold_text(_mg_country_name(%I::text)) LIKE _market_ai_fold_text(%L)',
            filter_col,
            '%' || upper(_mg_country_name(filter_val)) || '%'
          );
        ELSE
          where_filters := where_filters || format(
            ' AND _market_ai_fold_text(%I::text) LIKE _market_ai_fold_text(%L)',
            filter_col,
            '%' || upper(filter_val) || '%'
          );
        END IF;
        filter_count := filter_count + 1;
      END IF;
    END LOOP;
  END IF;

  IF p_produtos IS NOT NULL AND cardinality(p_produtos) > 0 THEN
    FOREACH product IN ARRAY p_produtos LOOP
      CONTINUE WHEN trim(coalesce(product, '')) = '';
      product_values := array_append(product_values, format('%L', upper(trim(product))));
    END LOOP;
    IF cardinality(product_values) > 0 THEN
      where_filters := where_filters || format(
        ' AND upper("Código HTS"::text) = ANY (ARRAY[%s])',
        array_to_string(product_values, ',')
      );
    END IF;
  END IF;

  RETURN QUERY EXECUTE format($q$
    WITH source_rows AS (
      SELECT _mg_num(("FOB US$")::text) AS fob,
             _mg_global_cx9l(("FOB US$")::text, ("CX9L")::text) AS cx
      FROM market_global
      WHERE ($1 IS NULL OR _mg_int(("ANO")::text) >= $1)
        AND ($2 IS NULL OR _mg_int(("ANO")::text) <= $2)
        AND ($3 IS NULL OR _mg_mes(("MÊS")::text) >= $3)
        AND ($4 IS NULL OR _mg_mes(("MÊS")::text) <= $4)
        AND ($5 IS NULL OR upper("IMP/EXP"::text) = upper($5))
        AND (%1$s)
    ), scoped_rows AS (
      SELECT * FROM source_rows
      WHERE ($6 IS NULL OR fob / NULLIF(cx, 0) >= $6)
        AND ($7 IS NULL OR fob / NULLIF(cx, 0) <= $7)
    )
    SELECT COALESCE(SUM(fob), 0), COALESCE(SUM(cx), 0)
    FROM scoped_rows
  $q$, where_filters)
  USING p_ano_inicio, p_ano_fim, p_mes_min, p_mes_max,
        p_direcao, p_preco_min_usd, p_preco_max_usd;
END;
$_$;


--
-- Name: market_global_filtered("text", integer, integer, integer, integer, "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", "text", integer, "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_global_filtered"("p_dimension" "text", "p_ano" integer DEFAULT NULL::integer, "p_mes" integer DEFAULT NULL::integer, "p_mes_fim" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_rank_by" "text" DEFAULT 'value'::"text", "p_filter_dim_1" "text" DEFAULT NULL::"text", "p_filter_val_1" "text" DEFAULT NULL::"text", "p_filter_dim_2" "text" DEFAULT NULL::"text", "p_filter_val_2" "text" DEFAULT NULL::"text", "p_filter_dim_3" "text" DEFAULT NULL::"text", "p_filter_val_3" "text" DEFAULT NULL::"text", "p_filter_dim_4" "text" DEFAULT NULL::"text", "p_filter_val_4" "text" DEFAULT NULL::"text", "p_filter_dim_5" "text" DEFAULT NULL::"text", "p_filter_val_5" "text" DEFAULT NULL::"text", "p_filter_dim_6" "text" DEFAULT NULL::"text", "p_filter_val_6" "text" DEFAULT NULL::"text", "p_ano_fim" integer DEFAULT NULL::integer, "p_direcao" "text" DEFAULT NULL::"text") RETURNS TABLE("entity" "text", "share_pct" numeric, "volume_cx9l" numeric, "fob_usd" numeric)
    LANGUAGE "plpgsql" STABLE
    SET "statement_timeout" TO '120s'
    AS $_$
DECLARE
  dim_col text;
  entity_expr text;
  where_f text := 'TRUE';
  d text; v text; c text;
BEGIN
  FOR d, v IN SELECT * FROM (VALUES
      (p_filter_dim_1,p_filter_val_1),(p_filter_dim_2,p_filter_val_2),(p_filter_dim_3,p_filter_val_3),
      (p_filter_dim_4,p_filter_val_4),(p_filter_dim_5,p_filter_val_5),(p_filter_dim_6,p_filter_val_6)) AS f(d,v)
  LOOP
    c := CASE lower(coalesce(d,''))
      WHEN 'pais_origem'   THEN 'País de Origem'
      WHEN 'pais_base'     THEN 'país base'
      WHEN 'tipo'          THEN 'DESCRICAO HTS'
      WHEN 'categoria_hts' THEN 'DESCRICAO HTS'
      WHEN 'codigo_hts'    THEN 'Código HTS'
      ELSE NULL END;
    IF c IS NOT NULL AND coalesce(v,'') <> '' THEN
      IF lower(d) IN ('pais_origem', 'pais_base') THEN
        where_f := where_f || format(
          ' AND _market_ai_fold_text(_mg_country_name(%I::text)) LIKE _market_ai_fold_text(%L)',
          c,
          '%' || upper(_mg_country_name(v)) || '%'
        );
      ELSE
        where_f := where_f || format(' AND _market_ai_fold_text(%I::text) LIKE _market_ai_fold_text(%L)', c, '%' || upper(v) || '%');
      END IF;
    END IF;
  END LOOP;

  dim_col := CASE lower(coalesce(p_dimension,''))
    WHEN 'pais_origem'   THEN 'País de Origem'
    WHEN 'pais_base'     THEN 'país base'
    WHEN 'pais_destino'  THEN 'país base'
    WHEN 'importador'    THEN 'país base'
    WHEN 'tipo'          THEN 'DESCRICAO HTS'
    WHEN 'categoria_hts' THEN 'DESCRICAO HTS'
    WHEN 'codigo_hts'    THEN 'Código HTS'
    ELSE NULL END;
  IF dim_col IS NULL THEN RETURN; END IF;

  entity_expr := CASE
    WHEN lower(coalesce(p_dimension,'')) IN ('pais_origem','pais_base','pais_destino','importador')
      THEN format('_mg_country_name(%I::text)', dim_col)
    ELSE format('%I::text', dim_col)
  END;

  RETURN QUERY EXECUTE format($q$
    WITH base AS (
      SELECT %1$s AS ent,
             _mg_num(("FOB US$")::text) AS fob,
             _mg_global_cx9l(("FOB US$")::text, ("CX9L")::text) AS cx
      FROM market_global
      WHERE ($1 IS NULL OR _mg_int(("ANO")::text) >= $1)
        AND ($2 IS NULL OR _mg_int(("ANO")::text) <= $2)
        AND ($3 IS NULL OR _mg_mes(("MÊS")::text) >= $3)
        AND ($4 IS NULL OR _mg_mes(("MÊS")::text) <= $4)
        AND ($5 IS NULL OR upper("IMP/EXP"::text) = upper($5))
        AND (%2$s)
    ), agg AS (
      SELECT ent, SUM(fob) AS fob, SUM(cx) AS cx FROM base GROUP BY ent
    ), tot AS (
      SELECT NULLIF(SUM(%3$s),0) AS total FROM agg
    )
    SELECT COALESCE(NULLIF(trim(agg.ent), ''), 'Outros (sem especificação)'),
           round(agg.%3$s / tot.total * 100, 1),
           round(agg.cx, 1),
           round(agg.fob, 2)
    FROM agg, tot
    ORDER BY agg.%3$s DESC
    LIMIT $6
  $q$,
    entity_expr,
    where_f,
    CASE WHEN lower(coalesce(p_rank_by,'value')) IN ('volume','cx9l','vol') THEN 'cx' ELSE 'fob' END
  )
  USING p_ano, p_ano_fim, p_mes, p_mes_fim, p_direcao, COALESCE(p_top_n, 15);
END;
$_$;


--
-- Name: market_global_last_period(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_global_last_period"() RETURNS TABLE("ano_min" integer, "ano_max" integer)
    LANGUAGE "sql" STABLE
    SET "statement_timeout" TO '120s'
    AS $$
  SELECT MIN(_mg_int(("ANO")::text)), MAX(_mg_int(("ANO")::text))
  FROM market_global
  WHERE _mg_int(("ANO")::text) IS NOT NULL;
$$;


--
-- Name: market_global_pareto("text", integer, "text", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_global_pareto"("p_direcao" "text" DEFAULT NULL::"text", "p_ano" integer DEFAULT NULL::integer, "p_pais_base" "text" DEFAULT NULL::"text", "p_top_n" integer DEFAULT 20) RETURNS TABLE("entity" "text", "share_pct" numeric, "volume_cx9l" numeric, "fob_usd" numeric)
    LANGUAGE "sql" STABLE
    SET "statement_timeout" TO '120s'
    AS $_$
  WITH base AS (
    SELECT "País de Origem" AS origem,
           _mg_num(("FOB US$")::text) AS fob,
           _mg_num(("CX9L")::text)    AS cx
    FROM market_global
    WHERE (p_direcao   IS NULL OR upper("IMP/EXP") = upper(p_direcao))
      AND (p_ano       IS NULL OR _mg_int(("ANO")::text) = p_ano)
      AND (p_pais_base IS NULL OR upper("país base") = upper(p_pais_base))
  ), agg AS (
    SELECT origem, SUM(fob) AS fob, SUM(cx) AS cx FROM base GROUP BY origem
  ), tot AS (
    SELECT NULLIF(SUM(fob),0) AS t FROM agg
  )
  SELECT COALESCE(NULLIF(trim(agg.origem), ''), 'Outros (sem especificação)') AS entity,
         round(agg.fob / tot.t * 100, 1) AS share_pct,
         round(agg.cx, 1)  AS volume_cx9l,
         round(agg.fob, 2) AS fob_usd
  FROM agg, tot
  ORDER BY agg.fob DESC
  LIMIT COALESCE(p_top_n, 20);
$_$;


--
-- Name: market_global_pareto("text", "text", "text", "text"[], integer, integer, integer, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_global_pareto"("p_pais_base" "text", "p_direcao" "text", "p_dimension" "text", "p_hts_codes" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_mes_min" integer DEFAULT NULL::integer, "p_mes_max" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15) RETURNS TABLE("rank_pos" bigint, "entity" "text", "fob_usd" numeric, "share_pct" numeric, "cx9l" numeric, "avg_price_c9l" numeric, "total_entities" bigint)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    CASE p_dimension
      WHEN 'pais_origem'   THEN "País de Origem"
      WHEN 'codigo_hts'    THEN "Código HTS"::text
      WHEN 'descricao_hts' THEN "DESCRICAO HTS"
      ELSE NULL
    END AS entity,
    COALESCE(NULLIF(REGEXP_REPLACE(REPLACE(REPLACE(TRIM(COALESCE("FOB US$",'')),'.',''),',','.'), '[^0-9.]','','g'),'')::numeric, 0) AS fob,
    COALESCE(NULLIF(REGEXP_REPLACE(REPLACE(REPLACE(TRIM(COALESCE("CX9L",   '')),'.',''),',','.'), '[^0-9.]','','g'),'')::numeric, 0) AS vol
  FROM market_global
  WHERE lower("país base") = lower(p_pais_base)
    AND upper("IMP/EXP")   = upper(p_direcao)
    AND (p_hts_codes IS NULL OR "Código HTS"::text = ANY(p_hts_codes))
    AND (p_ano_corte IS NULL OR "ANO"::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR "ANO"::int <= p_ano_fim)
    AND (p_mes_min   IS NULL OR SUBSTR(CAST("DATA" AS text),5,2)::int >= p_mes_min)
    AND (p_mes_max   IS NULL OR SUBSTR(CAST("DATA" AS text),5,2)::int <= p_mes_max)
),
valid AS (SELECT entity, fob, vol FROM base WHERE entity IS NOT NULL AND entity <> '' AND fob > 0),
grand AS (SELECT COALESCE(SUM(fob),0) AS t FROM valid),
per_entity AS (SELECT entity, SUM(fob) AS v, SUM(vol) AS total_vol FROM valid GROUP BY entity),
ranked AS (
  SELECT entity, v, total_vol,
    ROW_NUMBER() OVER (ORDER BY v DESC) AS rn,
    COUNT(*)     OVER ()                 AS total_ent
  FROM per_entity
)
SELECT r.rn, r.entity,
  ROUND(r.v,0), ROUND((r.v/NULLIF(g.t,0))*100,1),
  ROUND(r.total_vol,1), ROUND(r.v/NULLIF(r.total_vol,0),2),
  r.total_ent
FROM ranked r CROSS JOIN grand g WHERE r.rn <= p_top_n ORDER BY r.rn;
$_$;


--
-- Name: market_global_time_series("text", "text"[], integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_global_time_series"("p_direcao" "text" DEFAULT NULL::"text", "p_entities" "text"[] DEFAULT NULL::"text"[], "p_top_n" integer DEFAULT 5) RETURNS TABLE("pais_origem" "text", "ano" integer, "share_pct" numeric, "volume_cx9l" numeric)
    LANGUAGE "sql" STABLE
    SET "statement_timeout" TO '120s'
    AS $_$
  WITH base AS (
    SELECT "País de Origem" AS origem,
           _mg_int(("ANO")::text) AS ano,
           _mg_num(("FOB US$")::text) AS fob,
           _mg_num(("CX9L")::text)    AS cx
    FROM market_global
    WHERE (p_direcao IS NULL OR upper("IMP/EXP") = upper(p_direcao))
      AND _mg_int(("ANO")::text) IS NOT NULL
  ), tot AS (
    SELECT ano, NULLIF(SUM(fob),0) AS t FROM base GROUP BY ano
  ), top_ent AS (
    SELECT origem FROM base GROUP BY origem ORDER BY SUM(fob) DESC LIMIT COALESCE(p_top_n, 5)
  ), agg AS (
    SELECT b.origem, b.ano, SUM(b.fob) AS fob, SUM(b.cx) AS cx
    FROM base b
    WHERE (p_entities IS NOT NULL AND upper(b.origem) = ANY(SELECT upper(e) FROM unnest(p_entities) e))
       OR (p_entities IS NULL AND b.origem IN (SELECT origem FROM top_ent))
    GROUP BY b.origem, b.ano
  )
  SELECT COALESCE(NULLIF(trim(a.origem), ''), 'Outros') AS pais_origem,
         a.ano,
         round(a.fob / t.t * 100, 1) AS share_pct,
         round(a.cx, 1) AS volume_cx9l
  FROM agg a JOIN tot t USING (ano)
  ORDER BY a.origem, a.ano;
$_$;


--
-- Name: market_global_time_series("text", "text", "text", integer, "text"[], integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_global_time_series"("p_pais_base" "text", "p_direcao" "text", "p_dimension" "text", "p_top_n" integer DEFAULT 5, "p_hts_codes" "text"[] DEFAULT NULL::"text"[], "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer) RETURNS TABLE("entity" "text", "ano" integer, "mes" integer, "fob_usd" numeric, "share_pct" numeric, "cx9l" numeric)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    CASE p_dimension
      WHEN 'pais_origem'   THEN "País de Origem"
      WHEN 'codigo_hts'    THEN "Código HTS"::text
      WHEN 'descricao_hts' THEN "DESCRICAO HTS"
      ELSE NULL
    END AS entity,
    "ANO"::int AS ano,
    SUBSTR(CAST("DATA" AS text),5,2)::int AS mes,
    COALESCE(NULLIF(REGEXP_REPLACE(REPLACE(REPLACE(TRIM(COALESCE("FOB US$",'')),'.',''),',','.'), '[^0-9.]','','g'),'')::numeric, 0) AS fob,
    COALESCE(NULLIF(REGEXP_REPLACE(REPLACE(REPLACE(TRIM(COALESCE("CX9L",   '')),'.',''),',','.'), '[^0-9.]','','g'),'')::numeric, 0) AS vol
  FROM market_global
  WHERE lower("país base") = lower(p_pais_base)
    AND upper("IMP/EXP")   = upper(p_direcao)
    AND (p_hts_codes IS NULL OR "Código HTS"::text = ANY(p_hts_codes))
    AND (p_ano_corte IS NULL OR "ANO"::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR "ANO"::int <= p_ano_fim)
),
valid AS (SELECT entity, ano, mes, fob, vol FROM base WHERE entity IS NOT NULL AND entity <> '' AND fob > 0),
top_entities AS (SELECT entity FROM valid GROUP BY entity ORDER BY SUM(fob) DESC LIMIT p_top_n),
monthly_grand AS (SELECT ano, mes, SUM(fob) AS total_fob FROM valid GROUP BY ano, mes),
monthly_entity AS (
  SELECT v.entity, v.ano, v.mes, SUM(v.fob) AS fob, SUM(v.vol) AS vol
  FROM valid v INNER JOIN top_entities te ON te.entity = v.entity
  GROUP BY v.entity, v.ano, v.mes
)
SELECT me.entity, me.ano, me.mes,
  ROUND(me.fob,0),
  ROUND((me.fob/NULLIF(mg.total_fob,0))*100,1),
  ROUND(me.vol,1)
FROM monthly_entity me JOIN monthly_grand mg ON mg.ano = me.ano AND mg.mes = me.mes
ORDER BY me.entity, me.ano, me.mes;
$_$;


--
-- Name: market_global_world_monthly("text", integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_global_world_monthly"("p_direcao" "text" DEFAULT NULL::"text", "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer) RETURNS TABLE("mes" integer, "total_fob_usd" numeric, "total_cx9l" numeric, "avg_price_c9l" numeric, "share_pct" numeric)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $_$
WITH filtered AS (
  SELECT
    SUBSTR(CAST("DATA" AS text),5,2)::int AS mes,
    COALESCE(NULLIF(REGEXP_REPLACE(REPLACE(REPLACE(TRIM(COALESCE("FOB US$",'')),'.',''),',','.'), '[^0-9.]','','g'),'')::numeric, 0) AS fob,
    COALESCE(NULLIF(REGEXP_REPLACE(REPLACE(REPLACE(TRIM(COALESCE("CX9L",   '')),'.',''),',','.'), '[^0-9.]','','g'),'')::numeric, 0) AS cx9l
  FROM market_global
  WHERE (p_direcao   IS NULL OR upper("IMP/EXP") = upper(p_direcao))
    AND (p_ano_corte IS NULL OR "ANO"::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR "ANO"::int <= p_ano_fim)
),
valid AS (SELECT mes, fob, cx9l FROM filtered WHERE mes BETWEEN 1 AND 12 AND fob > 0),
monthly AS (SELECT mes, SUM(fob) AS total_fob_usd, SUM(cx9l) AS total_cx9l FROM valid GROUP BY mes),
grand AS (SELECT SUM(total_fob_usd) AS grand_total FROM monthly)
SELECT m.mes, m.total_fob_usd, m.total_cx9l,
  CASE WHEN m.total_cx9l > 0 THEN ROUND(m.total_fob_usd/m.total_cx9l,2) ELSE NULL END,
  CASE WHEN g.grand_total > 0 THEN ROUND(m.total_fob_usd/g.grand_total*100,1) ELSE 0 END
FROM monthly m, grand g ORDER BY m.mes;
$_$;


--
-- Name: market_global_world_ranking("text", "text", integer, integer, integer, "text", "text", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_global_world_ranking"("p_dimension" "text", "p_direcao" "text" DEFAULT NULL::"text", "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer, "p_top_n" integer DEFAULT 15, "p_filter_dim" "text" DEFAULT NULL::"text", "p_filter_val" "text" DEFAULT NULL::"text", "p_rank_by" "text" DEFAULT 'value'::"text") RETURNS TABLE("rank_pos" bigint, "entity" "text", "fob_usd" numeric, "share_pct" numeric, "cx9l" numeric, "avg_price_c9l" numeric, "total_entities" bigint)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT
    -- Normalize to UPPER(TRIM()) so "Italy", "ITALY", "Itália" all collapse into "ITALY"
    UPPER(TRIM(
      CASE p_dimension
        WHEN 'importador' THEN "país base"
        WHEN 'origem'     THEN "País de Origem"
        WHEN 'hts'        THEN "Código HTS"::text
        ELSE NULL
      END
    )) AS entity,
    COALESCE(NULLIF(REGEXP_REPLACE(REPLACE(REPLACE(TRIM(COALESCE("FOB US$",'')),'.',''),',','.'), '[^0-9.]','','g'),'')::numeric, 0) AS fob,
    COALESCE(NULLIF(REGEXP_REPLACE(REPLACE(REPLACE(TRIM(COALESCE("CX9L",   '')),'.',''),',','.'), '[^0-9.]','','g'),'')::numeric, 0) AS vol
  FROM market_global
  WHERE (p_direcao   IS NULL OR upper("IMP/EXP") = upper(p_direcao))
    AND (p_ano_corte IS NULL OR "ANO"::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR "ANO"::int <= p_ano_fim)
    AND (
      p_filter_dim IS NULL OR p_filter_val IS NULL
      OR CASE p_filter_dim
           WHEN 'descricao_hts' THEN "DESCRICAO HTS"
           WHEN 'pais_origem'   THEN UPPER(TRIM("País de Origem"))
           ELSE NULL
         END = UPPER(TRIM(p_filter_val))
    )
),
valid      AS (SELECT entity, fob, vol FROM base WHERE entity IS NOT NULL AND entity <> '' AND fob > 0),
grand_fob  AS (SELECT COALESCE(SUM(fob), 0) AS t FROM valid),
grand_vol  AS (SELECT COALESCE(SUM(vol), 0) AS tv FROM valid),
per_entity AS (SELECT entity, SUM(fob) AS v, SUM(vol) AS total_vol FROM valid GROUP BY entity),
ranked     AS (
  SELECT entity, v, total_vol,
    ROW_NUMBER() OVER (
      ORDER BY CASE WHEN p_rank_by = 'volume' THEN total_vol ELSE v END DESC NULLS LAST
    ) AS rn,
    COUNT(*) OVER () AS cnt
  FROM per_entity
)
SELECT
  rn,
  entity,
  ROUND(v, 2)                                                                 AS fob_usd,
  CASE WHEN p_rank_by = 'volume'
    THEN ROUND(total_vol * 100.0 / NULLIF((SELECT tv FROM grand_vol), 0), 2)
    ELSE ROUND(v         * 100.0 / NULLIF((SELECT t  FROM grand_fob), 0), 2)
  END                                                                          AS share_pct,
  ROUND(total_vol, 2)                                                          AS cx9l,
  ROUND(v / NULLIF(total_vol, 0), 2)                                           AS avg_price_c9l,
  cnt                                                                          AS total_entities
FROM ranked
WHERE rn <= p_top_n
ORDER BY rn;
$_$;


--
-- Name: market_global_world_time_series("text", "text", integer, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_global_world_time_series"("p_dimension" "text" DEFAULT 'global'::"text", "p_direcao" "text" DEFAULT NULL::"text", "p_top_n" integer DEFAULT 7, "p_ano_corte" integer DEFAULT NULL::integer, "p_ano_fim" integer DEFAULT NULL::integer) RETURNS TABLE("ano" integer, "entity" "text", "fob_usd" numeric, "cx9l" numeric, "share_pct" numeric)
    LANGUAGE "sql" SECURITY DEFINER
    AS $_$
WITH base AS (
  SELECT "ANO"::int AS ano,
    CASE p_dimension
      WHEN 'global'     THEN 'WORLD'
      WHEN 'importador' THEN "país base"
      WHEN 'origem'     THEN "País de Origem"
      ELSE 'WORLD'
    END AS entity,
    COALESCE(NULLIF(REGEXP_REPLACE(REPLACE(REPLACE(TRIM(COALESCE("FOB US$",'')),'.',''),',','.'), '[^0-9.]','','g'),'')::numeric, 0) AS fob,
    COALESCE(NULLIF(REGEXP_REPLACE(REPLACE(REPLACE(TRIM(COALESCE("CX9L",   '')),'.',''),',','.'), '[^0-9.]','','g'),'')::numeric, 0) AS vol
  FROM market_global
  WHERE (p_direcao  IS NULL OR upper("IMP/EXP") = upper(p_direcao))
    AND (p_ano_corte IS NULL OR "ANO"::int >= p_ano_corte)
    AND (p_ano_fim   IS NULL OR "ANO"::int <= p_ano_fim)
),
valid AS (SELECT ano, entity, fob, vol FROM base WHERE fob > 0),
yearly_entity AS (SELECT ano, entity, SUM(fob) AS v, SUM(vol) AS total_vol FROM valid GROUP BY ano, entity),
yearly_total AS (SELECT ano, SUM(v) AS grand_total FROM yearly_entity GROUP BY ano),
top_entities AS (
  SELECT entity FROM (
    SELECT entity, SUM(v) AS tv FROM yearly_entity GROUP BY entity ORDER BY tv DESC LIMIT p_top_n
  ) sub
)
SELECT ye.ano, ye.entity,
  ROUND(ye.v,2), ROUND(ye.total_vol,2),
  ROUND(ye.v*100.0/NULLIF(yt.grand_total,0),2)
FROM yearly_entity ye JOIN yearly_total yt ON yt.ano = ye.ano
WHERE (p_dimension = 'global' OR ye.entity IN (SELECT entity FROM top_entities))
ORDER BY ye.ano ASC, ye.v DESC;
$_$;


--
-- Name: market_retail_stats("text", "text", "text", "text", "text", "text", numeric, "text", numeric, numeric, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."market_retail_stats"("p_group_by" "text", "p_categoria" "text" DEFAULT NULL::"text", "p_pais_origem" "text" DEFAULT NULL::"text", "p_nac_imp" "text" DEFAULT NULL::"text", "p_tipo" "text" DEFAULT NULL::"text", "p_fabricante" "text" DEFAULT NULL::"text", "p_tam_garrafa" numeric DEFAULT NULL::numeric, "p_fino_mesa" "text" DEFAULT NULL::"text", "p_preco_min" numeric DEFAULT NULL::numeric, "p_preco_max" numeric DEFAULT NULL::numeric, "p_top_n" integer DEFAULT 15) RETURNS TABLE("entity" "text", "preco_medio" numeric, "share_receita" numeric, "share_volume" numeric)
    LANGUAGE "plpgsql" STABLE
    SET "statement_timeout" TO '60s'
    AS $_$
DECLARE
  col_map jsonb := '{
    "categoria":   "CATEGORIA",
    "tipo":        "TIPO",
    "pais_origem": "PAIS DE ORIGEM",
    "marca":       "MARCA",
    "fabricante":  "FABRICANTE",
    "segmento":    "SEG PRECO RETAIL",
    "nac_imp":     "NAC / IMP",
    "tam_garrafa": "TAM. EMBALAGEM",
    "fino_mesa":   "FINO / MESA"
  }'::jsonb;
  dim_col     text;
  where_parts text[] := ARRAY['TRUE'];
BEGIN
  dim_col := col_map ->> lower(coalesce(p_group_by, ''));
  IF dim_col IS NULL THEN RETURN; END IF;

  IF p_categoria IS NOT NULL THEN
    where_parts := array_append(where_parts, format('upper("CATEGORIA"::text) = upper(%L)', p_categoria));
  END IF;
  IF p_pais_origem IS NOT NULL THEN
    where_parts := array_append(where_parts, format('upper("PAIS DE ORIGEM"::text) LIKE upper(%L)', '%' || p_pais_origem || '%'));
  END IF;
  IF p_nac_imp IS NOT NULL THEN
    where_parts := array_append(where_parts, format('"NAC / IMP"::text = %L', p_nac_imp));
  END IF;
  IF p_tipo IS NOT NULL THEN
    where_parts := array_append(where_parts, format('upper("TIPO"::text) = upper(%L)', p_tipo));
  END IF;
  IF p_fabricante IS NOT NULL THEN
    where_parts := array_append(where_parts, format('upper("FABRICANTE"::text) LIKE upper(%L)', '%' || p_fabricante || '%'));
  END IF;
  IF p_tam_garrafa IS NOT NULL THEN
    where_parts := array_append(where_parts, format('_mkt_num("TAM. EMBALAGEM"::text) = %L::numeric', p_tam_garrafa));
  END IF;
  IF p_fino_mesa IS NOT NULL THEN
    where_parts := array_append(where_parts, format('upper("FINO / MESA"::text) LIKE upper(%L)', '%' || p_fino_mesa || '%'));
  END IF;
  IF p_preco_min IS NOT NULL THEN
    where_parts := array_append(where_parts, format('_mkt_num("PRECO RETAIL"::text) >= %L::numeric', p_preco_min));
  END IF;
  IF p_preco_max IS NOT NULL THEN
    where_parts := array_append(where_parts, format('_mkt_num("PRECO RETAIL"::text) <= %L::numeric', p_preco_max));
  END IF;

  RETURN QUERY EXECUTE format($q$
    WITH base AS (
      SELECT
        trim(%1$I::text)                                AS ent,
        _mkt_num("PRECO RETAIL"::text)                 AS preco,
        _mkt_num("GARRAFAS"::text)                     AS garrafas
      FROM market_brasil_retail
      WHERE %2$s
        AND NULLIF(trim(%1$I::text), '') IS NOT NULL
        AND upper(trim(%1$I::text)) NOT IN (
          '-', '?', 'N/A', 'NA', 'OUTRO', 'OUTROS', 'OUTRA', 'OUTRAS',
          'OUTRA MARCA', 'OUTRAS MARCAS', 'SEM MARCA',
          'SEM ESPECIFICACAO', 'SEM ESPECIFICAÇÃO', 'NAO INFORMADO'
        )
        AND _mkt_num("GARRAFAS"::text) > 0
        AND _mkt_num("PRECO RETAIL"::text) > 0
    ), agg AS (
      SELECT ent, SUM(preco * garrafas) AS revenue, SUM(garrafas) AS total_garrafas
      FROM base
      GROUP BY ent
    ), tots AS (
      SELECT NULLIF(SUM(revenue), 0) AS grand_revenue,
             NULLIF(SUM(total_garrafas), 0) AS grand_garrafas
      FROM agg
    )
    SELECT
      agg.ent::text,
      round(agg.revenue / NULLIF(agg.total_garrafas, 0), 2) AS preco_medio,
      round(agg.revenue / tots.grand_revenue * 100, 1) AS share_receita,
      round(agg.total_garrafas / tots.grand_garrafas * 100, 1) AS share_volume
    FROM agg, tots
    ORDER BY agg.revenue DESC
    LIMIT $1
  $q$, dim_col, array_to_string(where_parts, ' AND '))
  USING COALESCE(p_top_n, 15);
END;
$_$;


--
-- Name: notify_comment_reply("uuid", "uuid", "uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."notify_comment_reply"("p_parent_comment_id" "uuid", "p_actor_id" "uuid", "p_post_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE v_comment_author uuid;
BEGIN
  SELECT user_id INTO v_comment_author FROM comments WHERE id = p_parent_comment_id;
  IF v_comment_author IS NOT NULL AND v_comment_author != p_actor_id THEN
    INSERT INTO notifications(user_id, actor_id, type, post_id, message)
    VALUES (v_comment_author, p_actor_id, 'comment_reply', p_post_id, 'respondeu seu comentário');
  END IF;
END;
$$;


--
-- Name: notify_on_comment(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."notify_on_comment"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_post_company_id uuid;
  v_post_user_id    uuid;
  v_company_owner   uuid;
  v_parent_author   uuid;
BEGIN
  IF NEW.parent_comment_id IS NULL THEN
    -- Root comment on a post
    SELECT user_id, company_page_id
      INTO v_post_user_id, v_post_company_id
      FROM public.posts
     WHERE id = NEW.post_id;

    IF v_post_company_id IS NOT NULL THEN
      SELECT owner_id INTO v_company_owner
        FROM public.company_pages
       WHERE id = v_post_company_id;

      IF v_company_owner IS NOT NULL
         AND v_company_owner != NEW.user_id
         AND (NEW.company_page_id IS NULL OR NEW.company_page_id != v_post_company_id)
      THEN
        INSERT INTO public.notifications(
          user_id, actor_id, actor_company_id, type, post_id, comment_id, message, target_company_id
        ) VALUES (
          v_company_owner,
          NEW.user_id,
          NEW.company_page_id,
          'comment',
          NEW.post_id,
          NEW.id,
          'comentou na publicação da empresa',
          v_post_company_id
        );
      END IF;
    ELSE
      IF v_post_user_id IS NOT NULL AND v_post_user_id != NEW.user_id THEN
        INSERT INTO public.notifications(
          user_id, actor_id, actor_company_id, type, post_id, comment_id, message
        ) VALUES (
          v_post_user_id,
          NEW.user_id,
          NEW.company_page_id,
          'comment',
          NEW.post_id,
          NEW.id,
          'comentou na sua publicação'
        );
      END IF;
    END IF;
  ELSE
    -- Reply: always notify the personal author of the parent comment
    SELECT user_id INTO v_parent_author
      FROM public.comments
     WHERE id = NEW.parent_comment_id;

    IF v_parent_author IS NOT NULL AND v_parent_author != NEW.user_id THEN
      INSERT INTO public.notifications(
        user_id, actor_id, actor_company_id, type, post_id, comment_id, message
      ) VALUES (
        v_parent_author,
        NEW.user_id,
        NEW.company_page_id,
        'comment_reply',
        NEW.post_id,
        NEW.id,
        'respondeu seu comentário'
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: notify_on_comment_like(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."notify_on_comment_like"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  comment_author uuid;
  post_id_val uuid;
begin
  select user_id, post_id into comment_author, post_id_val from public.comments where id = NEW.comment_id;
  if comment_author is not null and comment_author != NEW.user_id then
    insert into public.notifications(user_id, actor_id, type, post_id, comment_id, message)
    values (comment_author, NEW.user_id, 'comment_like', post_id_val, NEW.comment_id, 'curtiu seu comentário');
  end if;
  return NEW;
end;
$$;


--
-- Name: notify_on_company_follow(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."notify_on_company_follow"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_owner_id uuid;
BEGIN
  SELECT owner_id INTO v_owner_id
    FROM public.company_pages
   WHERE id = NEW.company_id;

  -- Don't notify if the follower is the company owner themselves
  IF v_owner_id IS NOT NULL AND v_owner_id != NEW.user_id THEN
    INSERT INTO public.notifications(
      user_id, actor_id, type, message, target_company_id
    ) VALUES (
      v_owner_id,
      NEW.user_id,
      'company_follow',
      'começou a seguir sua empresa',
      NEW.company_id
    );
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: notify_on_connection(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."notify_on_connection"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Notifica ao enviar pedido
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.notifications(user_id, actor_id, type, message)
    VALUES (NEW.receiver_id, NEW.requester_id, 'connection', 'quer se conectar com você');
  -- Notifica ao aceitar
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'accepted' AND OLD.status = 'pending' THEN
    INSERT INTO public.notifications(user_id, actor_id, type, message)
    VALUES (NEW.requester_id, NEW.receiver_id, 'connection_accepted', 'aceitou seu pedido de conexão');
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: notify_on_connection_accepted(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."notify_on_connection_accepted"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if NEW.status = 'accepted' and (OLD.status is null or OLD.status != 'accepted') then
    insert into public.notifications(user_id, actor_id, type, message)
    values (NEW.requester_id, NEW.receiver_id, 'connection', 'aceitou sua solicitação de conexão');
  end if;
  return NEW;
end;
$$;


--
-- Name: notify_on_follow(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."notify_on_follow"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if NEW.follower_id != NEW.following_id then
    insert into public.notifications(user_id, actor_id, type, message)
    values (NEW.following_id, NEW.follower_id, 'follow', 'começou a seguir você');
  end if;
  return NEW;
end;
$$;


--
-- Name: notify_on_like(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."notify_on_like"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_post_company_id uuid;
  v_post_user_id    uuid;
  v_company_owner   uuid;
BEGIN
  SELECT user_id, company_page_id
    INTO v_post_user_id, v_post_company_id
    FROM public.posts
   WHERE id = NEW.post_id;

  IF v_post_company_id IS NOT NULL THEN
    -- Company post: notify the company owner as a company notification
    SELECT owner_id INTO v_company_owner
      FROM public.company_pages
     WHERE id = v_post_company_id;

    -- Don't notify if the liker is the company owner themselves,
    -- or if the liker is acting as the same company
    IF v_company_owner IS NOT NULL
       AND v_company_owner != NEW.user_id
       AND (NEW.company_page_id IS NULL OR NEW.company_page_id != v_post_company_id)
    THEN
      INSERT INTO public.notifications(
        user_id, actor_id, actor_company_id, type, post_id, message, target_company_id
      ) VALUES (
        v_company_owner,
        NEW.user_id,
        NEW.company_page_id,
        'like',
        NEW.post_id,
        'curtiu a publicação da empresa',
        v_post_company_id
      );
    END IF;
  ELSE
    -- Personal post: notify the post author
    IF v_post_user_id IS NOT NULL AND v_post_user_id != NEW.user_id THEN
      INSERT INTO public.notifications(
        user_id, actor_id, actor_company_id, type, post_id, message
      ) VALUES (
        v_post_user_id,
        NEW.user_id,
        NEW.company_page_id,
        'like',
        NEW.post_id,
        'curtiu sua publicação'
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: notify_on_market_comment(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."notify_on_market_comment"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  post_author uuid;
begin
  select author_id into post_author from public.market_posts where id = NEW.post_id;
  if post_author is not null and post_author != NEW.author_id then
    insert into public.notifications(user_id, actor_id, type, message)
    values (post_author, NEW.author_id, 'comment', 'comentou na sua publicação no Ideal.BI');
  end if;
  return NEW;
end;
$$;


--
-- Name: notify_on_market_like(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."notify_on_market_like"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  post_author uuid;
begin
  select author_id into post_author from public.market_posts where id = NEW.post_id;
  if post_author is not null and post_author != NEW.user_id then
    insert into public.notifications(user_id, actor_id, type, message)
    values (post_author, NEW.user_id, 'like', 'curtiu sua publicação no Ideal.BI');
  end if;
  return NEW;
end;
$$;


--
-- Name: prevent_profile_privilege_escalation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."prevent_profile_privilege_escalation"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  caller_is_admin boolean;
begin
  -- Service-role and backend calls have no JWT (auth.uid() IS NULL).
  -- These are trusted (Stripe webhooks, admin API routes) — allow all changes.
  if auth.uid() is null then
    return NEW;
  end if;

  -- Determine if the calling user is an admin.
  select is_admin into caller_is_admin
  from public.profiles
  where id = auth.uid();

  if caller_is_admin is not true then
    -- Non-admin users: silently reset all protected columns to their old values.
    NEW.is_admin                    := OLD.is_admin;
    NEW.plan                        := OLD.plan;
    NEW.stripe_customer_id          := OLD.stripe_customer_id;
    NEW.stripe_subscription_id      := OLD.stripe_subscription_id;
    NEW.stripe_subscription_status  := OLD.stripe_subscription_status;
    NEW.stripe_current_period_end   := OLD.stripe_current_period_end;
    NEW.courtesy_until              := OLD.courtesy_until;
    NEW.is_banned                   := OLD.is_banned;
    NEW.is_shadowbanned             := OLD.is_shadowbanned;
  end if;

  return NEW;
end;
$$;


--
-- Name: record_article_view("uuid", "text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."record_article_view"("p_article_id" "uuid", "p_viewer_id" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  v_rows integer;
BEGIN
  INSERT INTO public.article_views(article_id, viewer_id, viewed_date)
  VALUES (p_article_id, p_viewer_id, CURRENT_DATE)
  ON CONFLICT DO NOTHING;

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows > 0 THEN
    UPDATE public.articles
    SET    views_count = views_count + 1
    WHERE  id = p_article_id;
  END IF;

  RETURN v_rows > 0;
END;
$$;


--
-- Name: refresh_market_ai_brasil_imports_entity_catalog(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."refresh_market_ai_brasil_imports_entity_catalog"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  refresh_started timestamptz := clock_timestamp();
BEGIN
  WITH source_terms AS (
    SELECT 'pais_origem'::text AS dimension, trim("PAIS ORIGEM"::text) AS display_value, "ANO"::integer AS source_year
    FROM market_brasil_imports
    UNION ALL
    SELECT 'distribuidor', trim("PROVÁVEL DISTRIBUIDOR"::text), "ANO"::integer FROM market_brasil_imports
    UNION ALL
    SELECT 'regiao', trim("REGIAO"::text), "ANO"::integer FROM market_brasil_imports
    UNION ALL
    SELECT 'doc', trim("DOC"::text), "ANO"::integer FROM market_brasil_imports
    UNION ALL
    SELECT 'produtor', trim("MARCA RELATORIO"::text), "ANO"::integer FROM market_brasil_imports
    UNION ALL
    SELECT 'rotulo', trim("MARCA COMPLETA"::text), "ANO"::integer FROM market_brasil_imports
  ), clean_terms AS (
    SELECT
      dimension,
      display_value,
      market_ai_normalize_brasil_imports_entity(display_value) AS normalized_value,
      source_year
    FROM source_terms
    WHERE coalesce(trim(display_value), '') <> ''
  ), grouped_terms AS (
    SELECT
      dimension,
      min(display_value) AS display_value,
      normalized_value,
      count(*) AS source_row_count,
      min(source_year) AS first_year,
      max(source_year) AS last_year
    FROM clean_terms
    WHERE normalized_value NOT IN ('', '-', 'sem especificacao')
    GROUP BY dimension, normalized_value
  )
  INSERT INTO market_ai_brasil_imports_entity_catalog (
    dimension, display_value, normalized_value, source_row_count,
    first_year, last_year, refreshed_at
  )
  SELECT
    dimension, display_value, normalized_value, source_row_count,
    first_year, last_year, refresh_started
  FROM grouped_terms
  ON CONFLICT (dimension, normalized_value) DO UPDATE SET
    display_value = EXCLUDED.display_value,
    source_row_count = EXCLUDED.source_row_count,
    first_year = EXCLUDED.first_year,
    last_year = EXCLUDED.last_year,
    refreshed_at = EXCLUDED.refreshed_at;

  DELETE FROM market_ai_brasil_imports_entity_catalog
  WHERE refreshed_at < refresh_started;
END;
$$;


--
-- Name: refresh_market_ai_brasil_imports_geography_catalog(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."refresh_market_ai_brasil_imports_geography_catalog"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  refresh_started timestamptz := clock_timestamp();
BEGIN
  WITH source_terms AS (
    SELECT 'regiao'::text AS dimension, trim("REGIAO"::text) AS display_value
    FROM market_brasil_imports
    UNION ALL
    SELECT 'doc'::text AS dimension, trim("DOC"::text) AS display_value
    FROM market_brasil_imports
  ), clean_terms AS (
    SELECT
      dimension,
      display_value,
      market_ai_normalize_brasil_imports_geography(display_value) AS normalized_value
    FROM source_terms
    WHERE coalesce(trim(display_value), '') <> ''
  ), grouped_terms AS (
    SELECT dimension, min(display_value) AS display_value, normalized_value, count(*) AS source_row_count
    FROM clean_terms
    WHERE normalized_value NOT IN ('', '-', 'sem especificacao')
    GROUP BY dimension, normalized_value
  )
  INSERT INTO market_ai_brasil_imports_geography_catalog (
    dimension, display_value, normalized_value, source_row_count, refreshed_at
  )
  SELECT dimension, display_value, normalized_value, source_row_count, refresh_started
  FROM grouped_terms
  ON CONFLICT (dimension, normalized_value) DO UPDATE SET
    display_value = EXCLUDED.display_value,
    source_row_count = EXCLUDED.source_row_count,
    refreshed_at = EXCLUDED.refreshed_at;

  DELETE FROM market_ai_brasil_imports_geography_catalog
  WHERE refreshed_at < refresh_started;
END;
$$;


--
-- Name: renew_free_ia_credits_for_period("uuid", integer, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."renew_free_ia_credits_for_period"("p_user_id" "uuid", "p_monthly_credits" integer, "p_period_start" timestamp with time zone) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_updated_count INTEGER;
BEGIN
  UPDATE ai_ia_credits
  SET credits_remaining = GREATEST(0, p_monthly_credits) + one_time_credits,
      credits_total = GREATEST(0, p_monthly_credits),
      period_start = p_period_start,
      updated_at = NOW()
  WHERE user_id = p_user_id
    AND to_char(period_start AT TIME ZONE 'UTC', 'YYYY-MM')
      < to_char(p_period_start AT TIME ZONE 'UTC', 'YYYY-MM');
  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  RETURN v_updated_count > 0;
END;
$$;


--
-- Name: search_knowledge_chunks("public"."vector", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."search_knowledge_chunks"("query_embedding" "public"."vector", "match_count" integer DEFAULT 8) RETURNS TABLE("id" "uuid", "doc_id" "uuid", "content" "text", "doc_name" "text", "similarity" double precision)
    LANGUAGE "sql" SECURITY DEFINER
    AS $$
  select
    kc.id,
    kc.doc_id,
    kc.content,
    kd.name as doc_name,
    1 - (kc.embedding <=> query_embedding) as similarity
  from knowledge_chunks kc
  join knowledge_docs kd on kd.id = kc.doc_id
  order by kc.embedding <=> query_embedding
  limit match_count;
$$;


--
-- Name: search_knowledge_chunks_semantic("public"."vector", integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."search_knowledge_chunks_semantic"("query_embedding" "public"."vector", "match_count" integer DEFAULT 20) RETURNS TABLE("id" "uuid", "doc_id" "uuid", "content" "text", "similarity" double precision)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  select
    id,
    doc_id,
    content,
    1 - (embedding <=> query_embedding) as similarity
  from knowledge_chunks
  where embedding is not null
  order by embedding <=> query_embedding
  limit match_count;
$$;


--
-- Name: set_admin_role_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."set_admin_role_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


--
-- Name: set_enterprise_interest_lead_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."set_enterprise_interest_lead_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


--
-- Name: set_wine_cellar_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."set_wine_cellar_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin NEW.updated_at = now(); return NEW; end;
$$;


--
-- Name: sync_group_members_count(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."sync_group_members_count"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.groups
    SET members_count = members_count + 1
    WHERE id = NEW.group_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.groups
    SET members_count = GREATEST(0, members_count - 1)
    WHERE id = OLD.group_id;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    -- role mudou: se antes era membro ativo e agora não é (ex: pending), desconta
    -- e vice-versa
    DECLARE
      active_roles text[] := ARRAY['member','owner','moderator','admin'];
      was_active boolean := OLD.role = ANY(active_roles);
      is_active  boolean := NEW.role = ANY(active_roles);
    BEGIN
      IF was_active AND NOT is_active THEN
        UPDATE public.groups SET members_count = GREATEST(0, members_count - 1) WHERE id = NEW.group_id;
      ELSIF NOT was_active AND is_active THEN
        UPDATE public.groups SET members_count = members_count + 1 WHERE id = NEW.group_id;
      END IF;
    END;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;


--
-- Name: sync_paid_plan_ai_credits("uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."sync_paid_plan_ai_credits"("p_user_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_plan_id TEXT;
  v_billing_day INTEGER;
  v_search_total INTEGER;
  v_ia_total INTEGER;
  v_search_period DATE;
  v_ia_period DATE;
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_anchor INTEGER;
  v_effective_day INTEGER;
  v_search ai_search_credits%ROWTYPE;
  v_ia ai_ia_credits%ROWTYPE;
  v_search_extra INTEGER;
  v_search_monthly INTEGER;
  v_search_remaining INTEGER;
  v_ia_extra INTEGER;
  v_ia_monthly INTEGER;
  v_ia_remaining INTEGER;
BEGIN
  SELECT lower(COALESCE(p.plan, 'free')), p.billing_day
  INTO STRICT v_plan_id, v_billing_day
  FROM profiles p
  WHERE p.id = p_user_id
  FOR UPDATE;

  SELECT pl.ai_search_credits, pl.ia_credits
  INTO v_search_total, v_ia_total
  FROM plans pl
  WHERE lower(pl.id) = v_plan_id
     OR (v_plan_id = 'profissional' AND lower(pl.id) = 'professional')
     OR (v_plan_id = 'professional' AND lower(pl.id) = 'profissional')
  ORDER BY (lower(pl.id) = v_plan_id) DESC
  LIMIT 1;

  v_search_total := COALESCE(v_search_total, CASE
    WHEN v_plan_id IN ('gratuito', 'free') THEN 0
    WHEN v_plan_id IN ('basico', 'profissional', 'professional', 'premium') THEN 3
    WHEN v_plan_id IN ('empresa', 'empresas', 'business') THEN 10
    WHEN v_plan_id IN ('executivo', 'exclusive', 'exclusivo') THEN 25
    ELSE 0
  END);
  v_ia_total := CASE
    WHEN v_plan_id IN ('gratuito', 'free') THEN 5
    ELSE COALESCE(v_ia_total, CASE
      WHEN v_plan_id IN ('basico', 'profissional', 'professional', 'premium') THEN 10
      WHEN v_plan_id IN ('empresa', 'empresas', 'business') THEN 30
      WHEN v_plan_id IN ('executivo', 'exclusive', 'exclusivo') THEN 80
      ELSE 3
    END)
  END;

  v_anchor := LEAST(31, GREATEST(1, COALESCE(v_billing_day, 1)));
  v_effective_day := LEAST(v_anchor, EXTRACT(DAY FROM (date_trunc('month', v_today) + INTERVAL '1 month - 1 day'))::INTEGER);
  IF EXTRACT(DAY FROM v_today)::INTEGER >= v_effective_day THEN
    v_search_period := date_trunc('month', v_today)::DATE + (v_effective_day - 1);
  ELSE
    v_search_period := (date_trunc('month', v_today) - INTERVAL '1 month')::DATE;
    v_effective_day := LEAST(v_anchor, EXTRACT(DAY FROM (date_trunc('month', v_search_period) + INTERVAL '1 month - 1 day'))::INTEGER);
    v_search_period := v_search_period + (v_effective_day - 1);
  END IF;
  v_ia_period := CASE
    WHEN v_plan_id IN ('gratuito', 'free') THEN date_trunc('month', NOW() AT TIME ZONE 'America/Sao_Paulo')::DATE
    ELSE v_search_period
  END;

  INSERT INTO ai_search_credits (user_id, credits_remaining, credits_total, period_start)
  VALUES (p_user_id, v_search_total, v_search_total, v_search_period)
  ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO ai_ia_credits (user_id, credits_remaining, credits_total, period_start)
  VALUES (p_user_id, v_ia_total, v_ia_total, v_ia_period)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO STRICT v_search FROM ai_search_credits WHERE user_id = p_user_id FOR UPDATE;
  SELECT * INTO STRICT v_ia FROM ai_ia_credits WHERE user_id = p_user_id FOR UPDATE;

  v_search_extra := GREATEST(0, v_search.credits_remaining - v_search.credits_total);
  IF v_search.period_start::DATE < v_search_period THEN
    v_search_monthly := v_search_total;
  ELSE
    v_search_monthly := GREATEST(0, LEAST(v_search.credits_remaining, v_search.credits_total));
    IF v_search_total > v_search.credits_total THEN
      v_search_monthly := LEAST(v_search_total, v_search_monthly + v_search_total - v_search.credits_total);
    ELSE
      v_search_monthly := LEAST(v_search_monthly, v_search_total);
    END IF;
  END IF;
  v_search_remaining := v_search_extra + v_search_monthly;

  v_ia_extra := GREATEST(0, COALESCE(v_ia.one_time_credits, 0));
  IF v_ia.one_time_credits_expires_at IS NOT NULL AND v_ia.one_time_credits_expires_at <= NOW() THEN
    v_ia_extra := 0;
  END IF;
  IF v_ia.period_start::DATE < v_ia_period THEN
    v_ia_monthly := v_ia_total;
  ELSE
    v_ia_monthly := GREATEST(0, v_ia.credits_remaining - GREATEST(0, COALESCE(v_ia.one_time_credits, 0)));
    IF v_ia_total > v_ia.credits_total THEN
      v_ia_monthly := LEAST(v_ia_total, v_ia_monthly + v_ia_total - v_ia.credits_total);
    ELSE
      v_ia_monthly := LEAST(v_ia_monthly, v_ia_total);
    END IF;
  END IF;
  v_ia_remaining := v_ia_extra + v_ia_monthly;

  UPDATE ai_search_credits
  SET credits_remaining = v_search_remaining, credits_total = v_search_total,
      period_start = v_search_period, updated_at = NOW()
  WHERE user_id = p_user_id;
  UPDATE ai_ia_credits
  SET credits_remaining = v_ia_remaining, credits_total = v_ia_total,
      period_start = v_ia_period, one_time_credits = v_ia_extra,
      one_time_credits_expires_at = CASE WHEN v_ia_extra = 0 THEN NULL ELSE v_ia.one_time_credits_expires_at END,
      updated_at = NOW()
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'search_remaining', v_search_remaining, 'search_total', v_search_total,
    'ia_remaining', v_ia_remaining, 'ia_total', v_ia_total,
    'ia_one_time_credits', v_ia_extra, 'search_period_start', v_search_period
  );
END;
$$;


--
-- Name: transfer_company_ownership("uuid", "uuid", "uuid"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."transfer_company_ownership"("p_page_id" "uuid", "p_new_owner" "uuid", "p_old_owner" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_current_owner uuid;
BEGIN
  -- Verify the caller is the current owner
  SELECT owner_id INTO v_current_owner
  FROM company_pages
  WHERE id = p_page_id;

  IF v_current_owner IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Página não encontrada');
  END IF;

  IF v_current_owner <> p_old_owner THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Apenas o proprietário pode transferir a propriedade');
  END IF;

  IF v_current_owner = p_new_owner THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Novo proprietário não pode ser o mesmo');
  END IF;

  -- 1. Transfer ownership
  UPDATE company_pages
  SET owner_id = p_new_owner
  WHERE id = p_page_id;

  -- 2. Remove new owner from admins table (they are now the owner)
  DELETE FROM company_page_admins
  WHERE company_page_id = p_page_id AND user_id = p_new_owner;

  -- 3. Demote old owner to editor (upsert)
  INSERT INTO company_page_admins (company_page_id, user_id, role)
  VALUES (p_page_id, p_old_owner, 'editor')
  ON CONFLICT (company_page_id, user_id) DO UPDATE SET role = 'editor';

  RETURN jsonb_build_object('ok', true);
END;
$$;


--
-- Name: admin_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."admin_roles" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: update_admin_role("uuid", "text", "text", "text"[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."update_admin_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_permissions" "text"[]) RETURNS "public"."admin_roles"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_role public.admin_roles;
BEGIN
  IF EXISTS (
    SELECT 1 FROM unnest(COALESCE(p_permissions, ARRAY[]::TEXT[])) permission_key
    WHERE permission_key NOT IN ('finance.read', 'finance.manage')
  ) THEN
    RAISE EXCEPTION 'Unsupported admin permission';
  END IF;

  UPDATE public.admin_roles
  SET name = p_name, description = p_description
  WHERE id = p_role_id
  RETURNING * INTO v_role;

  IF v_role.id IS NULL THEN
    RAISE EXCEPTION 'Admin role not found';
  END IF;

  DELETE FROM public.admin_role_permissions WHERE role_id = p_role_id;
  INSERT INTO public.admin_role_permissions (role_id, permission_key)
  SELECT p_role_id, permission_key
  FROM unnest(COALESCE(p_permissions, ARRAY[]::TEXT[])) permission_key
  ON CONFLICT (role_id, permission_key) DO NOTHING;

  RETURN v_role;
END;
$$;


--
-- Name: update_comment_likes_count(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."update_comment_likes_count"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if TG_OP = 'INSERT' then
    update public.comments set likes_count = likes_count + 1 where id = NEW.comment_id;
  elsif TG_OP = 'DELETE' then
    update public.comments set likes_count = greatest(0, likes_count - 1) where id = OLD.comment_id;
  end if;
  return null;
end;
$$;


--
-- Name: update_comments_count(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."update_comments_count"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if TG_OP = 'INSERT' then
    update public.posts set comments_count = comments_count + 1 where id = NEW.post_id;
  elsif TG_OP = 'DELETE' then
    update public.posts set comments_count = greatest(0, comments_count - 1) where id = OLD.post_id;
  end if;
  return null;
end;
$$;


--
-- Name: update_connections_count(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."update_connections_count"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if TG_OP = 'UPDATE' and NEW.status = 'accepted' and OLD.status != 'accepted' then
    update public.profiles set connections_count = connections_count + 1 where id = NEW.requester_id;
    update public.profiles set connections_count = connections_count + 1 where id = NEW.receiver_id;
  end if;
  return NEW;
end;
$$;


--
-- Name: update_event_attendees_count(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."update_event_attendees_count"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if TG_OP = 'INSERT' then
    update public.events
    set attendees_count = attendees_count + 1
    where id = NEW.event_id;
  elsif TG_OP = 'DELETE' then
    update public.events
    set attendees_count = greatest(attendees_count - 1, 0)
    where id = OLD.event_id;
  end if;
  return null;
end;
$$;


--
-- Name: update_follow_counts(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."update_follow_counts"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if TG_OP = 'INSERT' then
    update public.profiles set following_count = following_count + 1 where id = NEW.follower_id;
    update public.profiles set followers_count = followers_count + 1 where id = NEW.following_id;
  elsif TG_OP = 'DELETE' then
    update public.profiles set following_count = greatest(0, following_count - 1) where id = OLD.follower_id;
    update public.profiles set followers_count = greatest(0, followers_count - 1) where id = OLD.following_id;
  end if;
  return null;
end;
$$;


--
-- Name: update_likes_count(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."update_likes_count"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if TG_OP = 'INSERT' then
    update public.posts set likes_count = likes_count + 1 where id = NEW.post_id;
  elsif TG_OP = 'DELETE' then
    update public.posts set likes_count = greatest(0, likes_count - 1) where id = OLD.post_id;
  end if;
  return null;
end;
$$;


--
-- Name: update_opportunity_applications_count(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."update_opportunity_applications_count"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if TG_OP = 'INSERT' then
    update public.opportunities
    set applications_count = applications_count + 1
    where id = NEW.opportunity_id;
  elsif TG_OP = 'DELETE' then
    update public.opportunities
    set applications_count = greatest(applications_count - 1, 0)
    where id = OLD.opportunity_id;
  end if;
  return null;
end;
$$;


--
-- Name: update_opportunity_interests_count(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."update_opportunity_interests_count"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if TG_OP = 'INSERT' and NEW.type = 'interest' then
    update public.opportunities
    set interests_count = interests_count + 1
    where id = NEW.opportunity_id;
  elsif TG_OP = 'DELETE' and OLD.type = 'interest' then
    update public.opportunities
    set interests_count = greatest(interests_count - 1, 0)
    where id = OLD.opportunity_id;
  end if;
  return null;
end;
$$;


--
-- Name: wine_community_ratings("text"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION "public"."wine_community_ratings"("p_ean" "text" DEFAULT NULL::"text") RETURNS TABLE("ean" "text", "name" "text", "producer" "text", "vintage" "text", "grape" "text", "avg_rating" numeric, "avg_score" numeric, "total_ratings" bigint)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    ean,
    (array_agg(name         order by created_at desc))[1] as name,
    (array_agg(producer      order by created_at desc))[1] as producer,
    (array_agg(vintage       order by created_at desc))[1] as vintage,
    (array_agg(grape         order by created_at desc))[1] as grape,
    round(avg(rating)::numeric, 1)                         as avg_rating,
    round(avg(score_100)::numeric, 1)                      as avg_score,
    count(*)                                               as total_ratings
  from public.wine_cellar
  where
    is_private = false
    and rating > 0
    and ean is not null
    and ean <> ''
    and (p_ean is null or ean = p_ean)
  group by ean
  order by avg_rating desc, total_ratings desc;
$$;


--
-- Name: EXP_ARGENTINA; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."EXP_ARGENTINA" (
    "Identificador" "text" NOT NULL,
    "Item" "text",
    "Data" "text",
    "ANO" bigint,
    "Estado" "text",
    "TIPO" "text",
    "NCM-SIM" "text",
    "Exportador (RF)" "text",
    "Exportador" "text",
    "AB" "text",
    "Localidade" "text",
    "Tipo de Dado" "text",
    "Data Concluido" "text",
    "Data Carregado" "text",
    "Destino" "text",
    "Aduana" "text",
    "Via Transporte" "text",
    "Pais de Destino (RF)" "text",
    "País de Destino" "text",
    "Aduana de Destino" "text",
    "U$S Unitario" "text",
    "U$S FOB" "text",
    "Frete U$S" "text",
    "Seguro" "text",
    "Quantidade" "text",
    "Unidade" "text",
    "UND/CX" bigint,
    "GARRAFA" "text",
    "LITROS" "text",
    "C9L" "text",
    "US$/C9L" "text",
    "SEG PRECO" "text",
    "dif" "text",
    "Ok/ERRO" "text",
    "VERIFICADO" "text",
    "Kgs. Liquidos" "text",
    "Item_1" bigint,
    "Marca - Sufixos" "text",
    "Quantidade_1" "text",
    "Unitario Divisa" "text",
    "FOB Moeda" "text",
    "Moeda" "text",
    "Condicao  de Venta" "text",
    "Marca ou Descricao" "text",
    "Descripcion Arancelaria" "text",
    "Data Concluído" "text",
    "País de Destino (RF)" "text",
    "U$S Unitário" "text",
    "SEG PREÇO" "text",
    "Kgs. Líquidos" "text",
    "Unitário Divisa" "text",
    "Condição de Venta" "text",
    "Marca ou Descrição" "text",
    "Condicao de Venta" "text"
);


--
-- Name: TABLE "EXP_ARGENTINA"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."EXP_ARGENTINA" IS 'EXPORTAÇÃO ARGENTINA';


--
-- Name: EXP_BRASIL; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."EXP_BRASIL" (
    "DUA" "text" NOT NULL,
    "DESPACH" bigint,
    "DATA" "text",
    "ANO" bigint,
    "ANO MÊS" bigint,
    "MES" "text",
    "ARANCEL" "text",
    "TIPO" "text",
    "DESTINO" "text",
    "PORTO" "text",
    "ESTADO" "text",
    "FOB UNIT U$S" "text",
    "FOB U$S" bigint,
    "QANTIDADE" bigint,
    "UNIDADE MEDIDA" "text",
    "CX-9L" "text",
    "KG. LIQUID." bigint,
    "DESCRICAO" "text",
    "A" "text",
    "TIPO_1" "text",
    "SEG PRECO" "text"
);


--
-- Name: TABLE "EXP_BRASIL"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."EXP_BRASIL" IS 'EXPORTAÇÃO BRASIL';


--
-- Name: EXP_CHILE; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."EXP_CHILE" (
    "DUA" "text" NOT NULL,
    "DATE" "text",
    "AA/BB" "text",
    "YEAR/MONTH" "text",
    "MONTH" "text",
    "YER" "text",
    "Código SACH" "text",
    "TYPE" "text",
    "TIPO1" "text",
    "EXPORTER" "text",
    "DESTINATION" "text",
    "U$S FOB" "text",
    "C9L" "text",
    "US$/C9L" "text",
    "VALUE SEGMENTATION" "text",
    "COLOR" "text",
    "GRAPE" "text",
    "Variedade" "text",
    "MARCA" "text"
);


--
-- Name: TABLE "EXP_CHILE"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."EXP_CHILE" IS 'EXPORTAÇÃO CHILE';


--
-- Name: EXP_URUGUAI; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."EXP_URUGUAI" (
    "DUA" "text" NOT NULL,
    "Período" "text",
    "Código NCM" bigint,
    "País de Destino(*)" "text",
    "País de Destino" "text",
    "Aduana de Embarque" "text",
    "Aduana de Saída" "text",
    "U$S FOB" "text",
    "Quantidade Comercial" bigint,
    "Unidade de Medida" "text",
    "U$S Unitário" "text",
    "Kgs. Líquidos" "text",
    "Kgs. Brutos" "text",
    "Exportador" "text",
    "RUC" bigint,
    "Descrição Comercial" "text",
    "Transporte" "text",
    "Nome do Transportador" "text",
    "Despachante" "text",
    "Volume Físico" "text",
    "Unidade Vol. Fisico" "text",
    "Deposito" "text",
    "Nome Depósito" "text",
    "Taxa de Câmbio" bigint,
    "C9L" "text",
    "ANO" bigint,
    "MÊS" "text",
    "US$/C9L" "text",
    "SEG. PREÇO" "text",
    "TIPO" "text"
);


--
-- Name: TABLE "EXP_URUGUAI"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."EXP_URUGUAI" IS 'EXPORTAÇÃO URUGUAI';


--
-- Name: IMP_COLOMBIA; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."IMP_COLOMBIA" (
    "ID" "text" NOT NULL,
    "DATA" "text",
    "NANDINA" bigint,
    "MES" "text",
    "ANO" bigint,
    "ano movel" "text",
    "IMPORTADOR" "text",
    "FACTURA" "text",
    "ALFANDEGA" "text",
    "TRANSPORTE" "text",
    "NOME TRANSPORTE" "text",
    "PAIS ORIGEM(F)" "text",
    "PAIS ORIGEM" "text",
    "PAIS PROCEDENCIA" "text",
    "QANTIDADE" "text",
    "UNIDADE MEDIDA" "text",
    "CXS - 9L" "text",
    "FOB MD" "text",
    "SEG FOB" "text",
    "SEG ESPECIAL - VINA SAN PEDRO" "text",
    "FOB U$S" "text",
    "FOB UNIT U$S" "text",
    "CIF U$S" "text",
    "CIF UNIT U$S" "text",
    "FLETE U$S" "text",
    "KG. LIQUIDOS" "text",
    "KG. BRUTOS" "text",
    "DESCRICAO DE MERCADORIA" "text",
    "BULTOS" "text",
    "NANDINA_1" "text",
    "IVA" "text",
    "OTROS" "text",
    "TIPO" "text",
    "FORNECEDOR" "text",
    "FORNECEDOR - ENDERECO" "text",
    "FORNECEDOR - LOCALIDADE" "text",
    "FORNECEDOR - CONTACTO" "text",
    "Column37" "text"
);


--
-- Name: TABLE "IMP_COLOMBIA"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."IMP_COLOMBIA" IS 'IMPORTAÇÃO COLOMBIA';


--
-- Name: IMP_EQUADOR; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."IMP_EQUADOR" (
    "ORDINAL" "text" NOT NULL,
    "DATA" "text",
    "MES" "text",
    "ANO" bigint,
    "ANO MOVEL" "text",
    "NANDINA" bigint,
    "KG. LIQUIDOS" "text",
    "C9L" "text",
    "ORIGEM(1)" "text",
    "ORIGEM" "text",
    "IMPORTADOR" "text",
    "FORNECEDOR" "text",
    "ALF?NDEGA" "text",
    "PORTO EMBARQUE" "text",
    "FOB U$S" "text",
    "FOB US$/CX 9L" "text",
    "SEG PREÇO - VINA SAN PEDRO" "text",
    "FRETE U$S" "text",
    "SEGURO U$S" "text",
    "CIF U$S" "text",
    "CIF UNIT U$S" "text",
    "QUANTIDADE" "text",
    "VIA TRANSPORTE" "text",
    "AGENCIA TRANSPORTE" "text",
    "DESCRI??O DE MERCADORIA" "text",
    "DESCRICAO MERCADORIA" "text",
    "TIPO" "text",
    "MARCA" "text",
    "Column28" "text"
);


--
-- Name: TABLE "IMP_EQUADOR"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."IMP_EQUADOR" IS 'IMPORTAÇÃO EQUADOR';


--
-- Name: IMP_MEXICO; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."IMP_MEXICO" (
    "Ordinal" "text" NOT NULL,
    "Data" bigint,
    "Ano" bigint,
    "Mês" "text",
    "Ano móvel" "text",
    "Código SH" "text",
    "País de Orígen(RF)" "text",
    "País de Orígen" "text",
    "Importador" "text",
    "Fornecedor" "text",
    "Aduana" "text",
    "U$S CIF" "text",
    "U$S Unitário" "text",
    "Quantidade Comercial" "text",
    "Unidade de Medida" "text",
    "Volume Físico" "text",
    "U.V.F." "text",
    "Kgs. Brutos" "text",
    "Transporte" "text",
    "CXS-9L" "text",
    "US$/CX-9L" "text",
    "SEG VSP" "text",
    "Tipo" "text",
    "Descrição de Mercadoria" "text"
);


--
-- Name: TABLE "IMP_MEXICO"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."IMP_MEXICO" IS 'IMPORTAÇÃO MEXICO';


--
-- Name: IMP_PANAMA; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."IMP_PANAMA" (
    "ID" "text" NOT NULL,
    "DATA" "text",
    "NANDINA" "text",
    "MÊS" "text",
    "ANO" bigint,
    "ano movel" "text",
    "IMPORTADOR" "text",
    "FACTURA" "text",
    "ALF?NDEGA" "text",
    "TRANSPORTE" "text",
    "NOME TRANSPORTE" "text",
    "PAIS ORIGEM(*)" "text",
    "PAIS ORIGEM" "text",
    "PAIS PROCED?NCIA" "text",
    "QANTIDADE" "text",
    "UNIDADE MEDIDA" "text",
    "CXS - 9L" bigint,
    "FOB MD" "text",
    "SEG FOB" "text",
    "SEG ESPECIAL - VINA SAN PEDRO" "text",
    "FOB U$S" "text",
    "FOB UNIT U$S" "text",
    "CIF U$S" "text",
    "CIF UNIT U$S" "text",
    "FLETE U$S" "text",
    "KG. LIQUIDOS" "text",
    "KG. BRUTOS" "text",
    "DESCRI??O DE MERCADORIA" "text",
    "BULTOS" "text",
    "NANDINA_1" "text",
    "IVA" "text",
    "OTROS" "text",
    "TIPO" "text",
    "FORNECEDOR" "text",
    "FORNECEDOR - ENDERE?O" "text",
    "FORNECEDOR - LOCALIDADE" "text",
    "FORNECEDOR - CONTACTO" "text",
    "Column37" "text"
);


--
-- Name: TABLE "IMP_PANAMA"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."IMP_PANAMA" IS 'IMPORTAÇÃO PANAMA';


--
-- Name: IMP_PERU; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."IMP_PERU" (
    "DUI" "text" NOT NULL,
    "DATA" "text",
    "ANO" bigint,
    "MÊS" "text",
    "ANO MÓVEL" "text",
    "COD.NCM" bigint,
    "IMPORTADOR(RF)" "text",
    "IMPORTADOR" "text",
    "ALF?NDEGA" "text",
    "TRANSPORTE" "text",
    "NOME TRANSPORTE" "text",
    "PAIS ORIGEM(rf)" "text",
    "PAIS ORIGEM" "text",
    "PAIS PROCED?NCIA" "text",
    "QANTIDADE" "text",
    "UNIDADE MEDIDA" "text",
    "FOB U$S" "text",
    "FOB UNIT U$S" "text",
    "CX - 9L" "text",
    "US$ / CX 9L" "text",
    "SEG US$ / CX 9L" "text",
    "SEG ESPECIAL WINES OF CHILE" "text",
    "SEG ESPECIAL VINA SAN PEDRO" "text",
    "CIF U$S" "text",
    "CIF UNIT U$S" "text",
    "FRETE U$S" "text",
    "KG. LIQUIDOS" "text",
    "KG. BRUTOS" "text",
    "FORNECEDOR" "text",
    "MARCA" "text",
    "TIPO" "text",
    "DESCRIÇÃO DE MERCADORIA" "text",
    "MERCADORIA" "text"
);


--
-- Name: TABLE "IMP_PERU"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."IMP_PERU" IS 'IMPORTAÇÃO PERU';


--
-- Name: IMP_REPDOMINICANA; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."IMP_REPDOMINICANA" (
    "ID" "text" NOT NULL,
    "DATA" "text",
    "Ms" "text",
    "MÊS" "text",
    "ANO" "text",
    "ano movel" "text",
    "Item" "text",
    "Fecha de Liquidación" "text",
    "NANDINA" "text",
    "PAIS ORIGEM(F)" "text",
    "PAIS ORIGEM" "text",
    "PAIS PROCED?NCIA" "text",
    "IMPORTADOR" "text",
    "Importador Ruc" "text",
    "FORNECEDOR" "text",
    "NOME TRANSPORTE" "text",
    "ALF?NDEGA" "text",
    "Régimen" "text",
    "CIF U$S" "text",
    "FOB U$S" "text",
    "QANTIDADE" "text",
    "UNIDADE MEDIDA" "text",
    "KG. LIQUIDOS" "text",
    "RD$ CIF" "text",
    "Total RD$" "text",
    "Seguro" "text",
    "FLETE U$S" "text",
    "Modelo" "text",
    "Cor" "text",
    "Descrição Comercial" "text",
    "CXS - 9L" "text",
    "FOB MD" "text",
    "SEG FOB" "text",
    "TIPO" "text",
    "Descrição  Tarifária" "text",
    "DESCRI??O DE MERCADORIA" "text",
    "FACTURA" "text",
    "TRANSPORTE" "text",
    "SEG ESPECIAL - VINA SAN PEDRO" "text",
    "FOB UNIT U$S" "text",
    "CIF UNIT U$S" "text",
    "KG. BRUTOS" "text",
    "BULTOS" "text",
    "NANDINA_1" "text",
    "IVA" "text",
    "OTROS" "text",
    "FORNECEDOR - ENDERE?O" "text",
    "FORNECEDOR - LOCALIDADE" "text",
    "FORNECEDOR - CONTACTO" "text"
);


--
-- Name: TABLE "IMP_REPDOMINICANA"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."IMP_REPDOMINICANA" IS 'IMPORTAÇÃO DA REPUBLICA DOMINCANA';


--
-- Name: admin_invite_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."admin_invite_links" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "code" "text" NOT NULL,
    "label" "text" NOT NULL,
    "description" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_profile_id" "uuid"
);


--
-- Name: admin_role_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."admin_role_permissions" (
    "role_id" "uuid" NOT NULL,
    "permission_key" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "admin_role_permissions_permission_key_check" CHECK (("permission_key" = ANY (ARRAY['finance.read'::"text", 'finance.manage'::"text"])))
);


--
-- Name: admin_user_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."admin_user_roles" (
    "user_id" "uuid" NOT NULL,
    "role_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: ai_credit_usage_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."ai_credit_usage_log" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "credit_type" "text" NOT NULL,
    "credits_used" integer DEFAULT 1 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "session_id" "uuid",
    CONSTRAINT "ai_credit_usage_log_credit_type_check" CHECK (("credit_type" = ANY (ARRAY['ai_search'::"text", 'bi_reveal'::"text", 'market_ia'::"text"])))
);


--
-- Name: ai_ia_credits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."ai_ia_credits" (
    "user_id" "uuid" NOT NULL,
    "credits_remaining" integer DEFAULT 5 NOT NULL,
    "credits_total" integer DEFAULT 5 NOT NULL,
    "period_start" "date" DEFAULT ("date_trunc"('month'::"text", "now"()))::"date" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "one_time_credits_expires_at" timestamp with time zone,
    "one_time_credits" integer DEFAULT 0 NOT NULL
);


--
-- Name: ai_search_credits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."ai_search_credits" (
    "user_id" "uuid" NOT NULL,
    "credits_remaining" integer DEFAULT 3 NOT NULL,
    "credits_total" integer DEFAULT 3 NOT NULL,
    "period_start" "date" DEFAULT ("date_trunc"('month'::"text", "now"()))::"date" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: article_views; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."article_views" (
    "article_id" "uuid" NOT NULL,
    "viewer_id" "text" NOT NULL,
    "viewed_date" "date" DEFAULT CURRENT_DATE NOT NULL
);


--
-- Name: articles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."articles" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "slug" "text" NOT NULL,
    "title" "text" NOT NULL,
    "summary" "text",
    "content" "text" NOT NULL,
    "cover_url" "text",
    "tags" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "read_time_minutes" integer DEFAULT 1 NOT NULL,
    "views_count" bigint DEFAULT 0 NOT NULL,
    "is_featured" boolean DEFAULT false NOT NULL,
    "author_id" "uuid" NOT NULL,
    "company_page_id" "uuid",
    "published_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: bi_exportadores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."bi_exportadores" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "origem_exportador" "text" DEFAULT ''::"text" NOT NULL,
    "name" "text",
    "distribuidor" "text"
);


--
-- Name: bi_exportadores_financeiro; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."bi_exportadores_financeiro" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "fob_usd" numeric(15,2),
    "cx9l" numeric(12,2),
    "usd_por_cx9l" numeric(10,2),
    "periodo" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: bi_importadores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."bi_importadores" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "pais" "text" NOT NULL,
    "segmentos" "text" NOT NULL,
    "exportador" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: bi_produtores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."bi_produtores" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "regiao" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name_fantasia" "text",
    "estado" "text"
);


--
-- Name: bi_reveal_credits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."bi_reveal_credits" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "credits_remaining" integer DEFAULT 0 NOT NULL,
    "credits_total" integer DEFAULT 0 NOT NULL,
    "period_start" "date" DEFAULT ("date_trunc"('month'::"text", (CURRENT_DATE)::timestamp with time zone))::"date" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"()
);


--
-- Name: bi_reveal_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."bi_reveal_log" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "record_type" "text" NOT NULL,
    "record_key" "text" NOT NULL,
    "revealed_at" timestamp with time zone DEFAULT "now"()
);


--
-- Name: bookmarks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."bookmarks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "post_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: bug_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."bug_reports" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "title" "text" NOT NULL,
    "description" "text" NOT NULL,
    "severity" "text" NOT NULL,
    "steps" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: campaign_visits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."campaign_visits" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "utm_source" "text",
    "utm_medium" "text",
    "utm_campaign" "text",
    "utm_term" "text",
    "utm_content" "text",
    "ref_page" "text",
    "session_id" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: certification_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."certification_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "issuer" "text" NOT NULL,
    "cert_number" "text",
    "date" "text",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "reviewed_at" timestamp with time zone,
    "reviewed_by" "uuid",
    CONSTRAINT "certification_requests_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'verified'::"text", 'rejected'::"text"])))
);


--
-- Name: comment_likes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."comment_likes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "comment_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."comments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "post_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "content" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "likes_count" integer DEFAULT 0 NOT NULL,
    "company_page_id" "uuid",
    "parent_comment_id" "uuid"
);


--
-- Name: company_follows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."company_follows" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: company_page_admins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."company_page_admins" (
    "company_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "role" "text" DEFAULT 'admin'::"text" NOT NULL,
    "added_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: company_pages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."company_pages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "owner_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "username" "text",
    "avatar_url" "text",
    "bio" "text",
    "website" "text",
    "industry" "text",
    "location" "text",
    "plan" "text" DEFAULT 'gratuito'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "can_post_market" boolean DEFAULT false NOT NULL,
    "cover_url" "text",
    "slug" "text",
    "can_post_articles" boolean DEFAULT false NOT NULL
);


--
-- Name: company_products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."company_products" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "company_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "price" "text",
    "category" "text" DEFAULT 'produto'::"text" NOT NULL,
    "image_url" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: connections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."connections" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "requester_id" "uuid" NOT NULL,
    "receiver_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "connections_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'accepted'::"text", 'rejected'::"text"])))
);

ALTER TABLE ONLY "public"."connections" REPLICA IDENTITY FULL;


--
-- Name: conversation_participants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."conversation_participants" (
    "conversation_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "accepted" boolean DEFAULT true NOT NULL,
    "last_read_at" timestamp with time zone,
    "company_page_id" "uuid",
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL
);

ALTER TABLE ONLY "public"."conversation_participants" REPLICA IDENTITY FULL;


--
-- Name: conversations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."conversations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "is_group" boolean DEFAULT false NOT NULL,
    "name" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "company_page_id" "uuid",
    "avatar_url" "text"
);

ALTER TABLE ONLY "public"."conversations" REPLICA IDENTITY FULL;


--
-- Name: crash_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."crash_reports" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "type" "text" NOT NULL,
    "message" "text",
    "stack" "text",
    "component_stack" "text",
    "device_info" "jsonb",
    "app_version" "text",
    "build_version" "text",
    "ip" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "crash_reports_type_check" CHECK (("type" = ANY (ARRAY['js_error'::"text", 'render_error'::"text", 'unhandled_rejection'::"text"])))
);


--
-- Name: credit_packages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."credit_packages" (
    "id" "text" NOT NULL,
    "label" "text" NOT NULL,
    "ai_credits" integer DEFAULT 0 NOT NULL,
    "revelation_credits" integer DEFAULT 0 NOT NULL,
    "price_brl" integer NOT NULL,
    "stripe_price_id" "text",
    "active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "ia_credits" integer DEFAULT 0 NOT NULL
);


--
-- Name: credit_purchase_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."credit_purchase_log" (
    "id" bigint NOT NULL,
    "checkout_session_id" "text" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "credited_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "ia_credits_granted" integer DEFAULT 0
);


--
-- Name: credit_purchase_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE "public"."credit_purchase_log_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: credit_purchase_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE "public"."credit_purchase_log_id_seq" OWNED BY "public"."credit_purchase_log"."id";


--
-- Name: enterprise_interest_leads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."enterprise_interest_leads" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "full_name" "text" NOT NULL,
    "company" "text" NOT NULL,
    "cnpj" "text" NOT NULL,
    "email" "text" NOT NULL,
    "phone" "text" NOT NULL,
    "preferred_contact" "text" NOT NULL,
    "seats" integer NOT NULL,
    "interest_message" "text" NOT NULL,
    "status" "text" DEFAULT 'new'::"text" NOT NULL,
    "internal_notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "enterprise_interest_leads_preferred_contact_check" CHECK (("preferred_contact" = ANY (ARRAY['email'::"text", 'phone'::"text", 'whatsapp'::"text"]))),
    CONSTRAINT "enterprise_interest_leads_seats_check" CHECK (("seats" > 0)),
    CONSTRAINT "enterprise_interest_leads_status_check" CHECK (("status" = ANY (ARRAY['new'::"text", 'contacted'::"text", 'qualified'::"text", 'converted'::"text", 'closed'::"text"])))
);


--
-- Name: event_attendees; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."event_attendees" (
    "event_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "status" "text" DEFAULT 'confirmed'::"text" NOT NULL,
    "id" "uuid" DEFAULT "gen_random_uuid"(),
    CONSTRAINT "event_attendees_status_check" CHECK (("status" = ANY (ARRAY['confirmed'::"text", 'waitlist'::"text", 'cancelled'::"text"])))
);


--
-- Name: event_registrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."event_registrations" (
    "id" bigint NOT NULL,
    "name" "text" NOT NULL,
    "email" "text" NOT NULL,
    "whatsapp" "text" NOT NULL,
    "company" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "event_slug" "text" NOT NULL,
    "brevo_synced_at" timestamp with time zone,
    "confirmation_email_sent_at" timestamp with time zone
);


--
-- Name: event_registrations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE "public"."event_registrations_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: event_registrations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE "public"."event_registrations_id_seq" OWNED BY "public"."event_registrations"."id";


--
-- Name: events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "title" "text" DEFAULT 'Novo Evento'::"text" NOT NULL,
    "description" "text",
    "date" timestamp with time zone,
    "cover_url" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "location" "text",
    "visibility" "text" DEFAULT 'publico'::"text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "pay_link" "text",
    "attendees_count" integer DEFAULT 0 NOT NULL,
    "start_date" timestamp with time zone,
    "end_date" timestamp with time zone,
    "location_type" "text",
    "entry_type" "text",
    "capacity" integer,
    "company_page_id" "uuid",
    "link" "text",
    "image_url" "text",
    "restricted_positions" "text"[] DEFAULT '{}'::"text"[]
);


--
-- Name: feature_flags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."feature_flags" (
    "key" "text" NOT NULL,
    "enabled" boolean DEFAULT true NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_by" "uuid"
);


--
-- Name: follows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."follows" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "follower_id" "uuid" NOT NULL,
    "following_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: group_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."group_members" (
    "group_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "role" "text" DEFAULT 'member'::"text" NOT NULL,
    "joined_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "company_page_id" "uuid",
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "group_members_role_check" CHECK (("role" = ANY (ARRAY['owner'::"text", 'member'::"text", 'moderator'::"text", 'admin'::"text", 'pending'::"text"])))
);


--
-- Name: group_message_clears; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."group_message_clears" (
    "user_id" "uuid" NOT NULL,
    "conversation_id" "uuid" NOT NULL,
    "cleared_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: group_mutes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."group_mutes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "group_id" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: groups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."groups" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "owner_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "category" "text" DEFAULT 'Outros'::"text" NOT NULL,
    "access" "text" DEFAULT 'aberto'::"text" NOT NULL,
    "avatar_url" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "members_count" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "groups_access_check" CHECK (("access" = ANY (ARRAY['aberto'::"text", 'fechado'::"text", 'restrito'::"text"])))
);


--
-- Name: knowledge_chunks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."knowledge_chunks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "doc_id" "uuid" NOT NULL,
    "content" "text" NOT NULL,
    "embedding" "public"."vector"(1536),
    "chunk_index" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: knowledge_docs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."knowledge_docs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "chunk_count" integer DEFAULT 0 NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "content_text" "text",
    "source_document_id" "uuid"
);


--
-- Name: likes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."likes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "post_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "reaction_type" "text",
    "company_page_id" "uuid",
    CONSTRAINT "likes_reaction_type_check" CHECK ((("reaction_type" IS NULL) OR ("reaction_type" = ANY (ARRAY['saude'::"text", 'bravo'::"text", 'destaque'::"text", 'incrivel'::"text"]))))
);


--
-- Name: market_ai_access_grants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_ai_access_grants" (
    "user_id" "uuid" NOT NULL,
    "granted_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: market_ai_audit_findings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_ai_audit_findings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "session_id" "uuid" NOT NULL,
    "finding_key" "text" NOT NULL,
    "code" "text" NOT NULL,
    "severity" "text" NOT NULL,
    "message_index" integer,
    "detail" "text" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "review_note" "text",
    "reviewed_by" "uuid",
    "reviewed_at" timestamp with time zone,
    "manual_credit_adjustment" integer,
    "first_detected_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_detected_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "market_ai_audit_findings_manual_credit_adjustment_check" CHECK ((("manual_credit_adjustment" IS NULL) OR ("manual_credit_adjustment" >= 0))),
    CONSTRAINT "market_ai_audit_findings_severity_check" CHECK (("severity" = ANY (ARRAY['warning'::"text", 'critical'::"text"]))),
    CONSTRAINT "market_ai_audit_findings_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'confirmed'::"text", 'false_positive'::"text", 'corrected'::"text"])))
);


--
-- Name: COLUMN "market_ai_audit_findings"."manual_credit_adjustment"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN "public"."market_ai_audit_findings"."manual_credit_adjustment" IS 'Quantidade de créditos que um administrador informa ter ajustado manualmente. Este campo nunca altera o saldo.';


--
-- Name: market_ai_brasil_imports_entity_aliases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_ai_brasil_imports_entity_aliases" (
    "dimension" "text" NOT NULL,
    "alias_value" "text" NOT NULL,
    "normalized_alias" "text" NOT NULL,
    "canonical_normalized_value" "text" NOT NULL,
    "confirmed" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: market_ai_brasil_imports_entity_catalog; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_ai_brasil_imports_entity_catalog" (
    "dimension" "text" NOT NULL,
    "display_value" "text" NOT NULL,
    "normalized_value" "text" NOT NULL,
    "source_row_count" bigint DEFAULT 0 NOT NULL,
    "first_year" integer,
    "last_year" integer,
    "refreshed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "market_ai_brasil_imports_entity_catalog_dimension_check" CHECK (("dimension" = ANY (ARRAY['pais_origem'::"text", 'distribuidor'::"text", 'regiao'::"text", 'doc'::"text", 'produtor'::"text", 'rotulo'::"text"])))
);


--
-- Name: market_ai_brasil_imports_geography_catalog; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_ai_brasil_imports_geography_catalog" (
    "dimension" "text" NOT NULL,
    "display_value" "text" NOT NULL,
    "normalized_value" "text" NOT NULL,
    "source_row_count" bigint DEFAULT 0 NOT NULL,
    "refreshed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "market_ai_brasil_imports_geography_catalog_dimension_check" CHECK (("dimension" = ANY (ARRAY['regiao'::"text", 'doc'::"text"])))
);


--
-- Name: market_ai_feedback; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_ai_feedback" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "session_id" "uuid",
    "question" "text" DEFAULT ''::"text" NOT NULL,
    "ai_response" "text" DEFAULT ''::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "type" "text" DEFAULT 'negative'::"text" NOT NULL,
    CONSTRAINT "market_ai_feedback_type_check" CHECK (("type" = ANY (ARRAY['positive'::"text", 'negative'::"text"])))
);


--
-- Name: market_ai_knowledge_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_ai_knowledge_documents" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "original_name" "text" NOT NULL,
    "mime_type" "text" NOT NULL,
    "byte_size" bigint NOT NULL,
    "object_path" "text" NOT NULL,
    "uploaded_by" "uuid" NOT NULL,
    "status" "text" DEFAULT 'uploading'::"text" NOT NULL,
    "chunk_count" integer DEFAULT 0 NOT NULL,
    "error_message" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "processed_at" timestamp with time zone,
    CONSTRAINT "market_ai_knowledge_documents_byte_size_check" CHECK ((("byte_size" > 0) AND ("byte_size" <= 26214400))),
    CONSTRAINT "market_ai_knowledge_documents_chunk_count_check" CHECK (("chunk_count" >= 0)),
    CONSTRAINT "market_ai_knowledge_documents_mime_type_check" CHECK (("mime_type" = ANY (ARRAY['application/pdf'::"text", 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'::"text"]))),
    CONSTRAINT "market_ai_knowledge_documents_object_path_check" CHECK (("object_path" ~~ '/objects/uploads/%'::"text")),
    CONSTRAINT "market_ai_knowledge_documents_original_name_check" CHECK ((("char_length"("original_name") >= 1) AND ("char_length"("original_name") <= 220))),
    CONSTRAINT "market_ai_knowledge_documents_status_check" CHECK (("status" = ANY (ARRAY['uploading'::"text", 'processing'::"text", 'ready'::"text", 'failed'::"text"])))
);


--
-- Name: market_ai_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_ai_messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "session_id" "uuid" NOT NULL,
    "role" "text" NOT NULL,
    "content" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "market_ai_messages_role_check" CHECK (("role" = ANY (ARRAY['user'::"text", 'assistant'::"text"])))
);


--
-- Name: market_ai_missed_searches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_ai_missed_searches" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "produto" "text",
    "pais" "text" NOT NULL,
    "direcao" "text" NOT NULL,
    "periodo" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: market_ai_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_ai_sessions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "filtros" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "title" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: market_brasil_imports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_brasil_imports" (
    "ID" bigint NOT NULL,
    "ANO" bigint,
    "MÊS" "text",
    "DESCRICAO_NCM" "text",
    "PAIS ORIGEM" "text",
    "PAIS AQUISICAO" "text",
    "CONTINENTE" "text",
    "DESCRICAO DETALHADA DO PRODUTO" "text",
    "FOB US$" numeric,
    "LITRO / GF" numeric,
    "GARRAFAS" numeric,
    "LITRO TOTAL" numeric,
    "C9L" numeric,
    "US$/C9L" numeric,
    "SEG PREÇO FOB / C9L" "text",
    "SEG" "text",
    "UVA" "text",
    "TIPO" "text",
    "MARCA COMPLETA" "text",
    "MARCA RELATORIO" "text",
    "PROVÁVEL DISTRIBUIDOR" "text",
    "DISTRIBUIÇÃO" "text",
    "REGIAO" "text",
    "DOC" "text",
    "TIPO ESPUMANTES" "text",
    "DATA" integer,
    "NCM" "text",
    "TAMANHO DE GARRAFA" numeric,
    "SEGMENTAÇÃO POR US$ / CX9L" "text",
    "TIPO DE SEGMENTAÇÃO" "text",
    "ROTULO" "text",
    "EXPORTADOR" "text",
    "IMPORTADOR" "text",
    "TIPO DE DISTRIBUIÇÃO" "text",
    "UNIDADE DESEMBARACO" "text"
);


--
-- Name: market_brasil_imports_backup_202606; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_brasil_imports_backup_202606" (
    "ID" bigint,
    "ANO" bigint,
    "MÊS" "text",
    "DESCRICAO_NCM" "text",
    "PAIS ORIGEM" "text",
    "PAIS AQUISICAO" "text",
    "CONTINENTE" "text",
    "DESCRICAO DETALHADA DO PRODUTO" "text",
    "FOB US$" numeric,
    "LITRO / GF" numeric,
    "GARRAFAS" numeric,
    "LITRO TOTAL" numeric,
    "C9L" numeric,
    "US$/C9L" numeric,
    "SEG PREÇO FOB / C9L" "text",
    "SEG" "text",
    "UVA" "text",
    "TIPO" "text",
    "MARCA COMPLETA" "text",
    "MARCA RELATORIO" "text",
    "PROVÁVEL DISTRIBUIDOR" "text",
    "DISTRIBUIÇÃO" "text",
    "REGIAO" "text",
    "DOC" "text",
    "TIPO ESPUMANTES" "text",
    "DATA" integer,
    "NCM" "text",
    "TAMANHO DE GARRAFA" numeric,
    "SEGMENTAÇÃO POR US$ / CX9L" "text",
    "TIPO DE SEGMENTAÇÃO" "text",
    "ROTULO" "text",
    "EXPORTADOR" "text",
    "IMPORTADOR" "text",
    "TIPO DE DISTRIBUIÇÃO" "text",
    "UNIDADE DESEMBARACO" "text"
);


--
-- Name: market_brasil_imports_candidate_202606; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_brasil_imports_candidate_202606" (
    "ID" bigint,
    "DATA" bigint,
    "ANO" bigint,
    "MÊS" "text",
    "NCM" "text",
    "PAIS ORIGEM" "text",
    "PAIS AQUISICAO" "text",
    "CONTINENTE" "text",
    "DESCRICAO DETALHADA DO PRODUTO" "text",
    "FOB US$" numeric,
    "TAMANHO DE GARRAFA" numeric,
    "GARRAFAS" numeric,
    "LITRO TOTAL" numeric,
    "C9L" numeric,
    "US$/C9L" numeric,
    "SEGMENTAÇÃO POR US$ / CX9L" "text",
    "TIPO DE SEGMENTAÇÃO" "text",
    "UVA" "text",
    "TIPO" "text",
    "ROTULO" "text",
    "EXPORTADOR" "text",
    "IMPORTADOR" "text",
    "TIPO DE DISTRIBUIÇÃO" "text",
    "REGIAO" "text",
    "DOC" "text",
    "TIPO ESPUMANTES" "text",
    "UNIDADE DESEMBARACO" "text",
    "DESCRICAO_NCM" "text",
    "LITRO / GF" numeric,
    "SEG PREÇO FOB / C9L" "text",
    "SEG" "text",
    "MARCA COMPLETA" "text",
    "MARCA RELATORIO" "text",
    "PROVÁVEL DISTRIBUIDOR" "text",
    "DISTRIBUIÇÃO" "text"
);


--
-- Name: market_brasil_imports_staging_202606; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_brasil_imports_staging_202606" (
    "DATA" bigint,
    "ANO" bigint,
    "MÊS" "text",
    "NCM" "text",
    "PAIS ORIGEM" "text",
    "PAIS AQUISICAO" "text",
    "CONTINENTE" "text",
    "DESCRICAO DETALHADA DO PRODUTO" "text",
    "FOB US$" numeric,
    "TAMANHO DE GARRAFA" numeric,
    "GARRAFAS" numeric,
    "LITRO TOTAL" numeric,
    "C9L" numeric,
    "US$/C9L" numeric,
    "SEGMENTAÇÃO POR US$ / CX9L" "text",
    "TIPO DE SEGMENTAÇÃO" "text",
    "UVA" "text",
    "TIPO" "text",
    "ROTULO" "text",
    "EXPORTADOR" "text",
    "IMPORTADOR" "text",
    "TIPO DE DISTRIBUIÇÃO" "text",
    "REGIAO" "text",
    "DOC" "text",
    "TIPO ESPUMANTES" "text",
    "UNIDADE DESEMBARACO" "text"
);


--
-- Name: TABLE "market_brasil_imports_staging_202606"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."market_brasil_imports_staging_202606" IS 'Atualização de Junho';


--
-- Name: market_brasil_retail; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_brasil_retail" (
    "id" bigint,
    "DESCRICAO COMPLETA" "text",
    "CODIGO BARRA" bigint,
    "CONTEUDO" "text",
    "MARCA" "text",
    "FABRICANTE" "text",
    "CATEGORIA" "text",
    "TIPO" "text",
    "IMP 24 MESES" "text",
    "NAC / IMP" "text",
    "PAIS DE ORIGEM" "text",
    "TAM. EMBALAGEM" "text",
    "TAM. GARRAFA" "text",
    "PRECO RETAIL" "text",
    "PRECO POR LITRO" "text",
    "FINO / MESA" "text",
    "PRECO POR LITRO_1" "text",
    "GARRAFAS" "text",
    "LITROS TOTAIS" "text",
    "CX9L" "text",
    "SEG PRECO RETAIL" "text",
    "FATURAMENTO TOTAL" "text",
    "FONTE" "text"
);


--
-- Name: TABLE "market_brasil_retail"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."market_brasil_retail" IS 'brasil retail';


--
-- Name: market_comment_likes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_comment_likes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "comment_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: market_global; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_global" (
    "Ordinal" "text" NOT NULL,
    "país base" "text",
    "IMP/EXP" "text",
    "DATA" bigint,
    "MÊS" "text",
    "ANO" bigint,
    "Código HTS" "text",
    "DESCRICAO HTS" "text",
    "País de Origem" "text",
    "Quant. 1 (Consumo)" "text",
    "Unidade de Medida 1" "text",
    "FOB (Consumo)" "text",
    "MOEDA" "text",
    "PARIEDADE EURO/DOLAR" "text",
    "FOB US$" "text",
    "CX9L" "text"
);

ALTER TABLE ONLY "public"."market_global" REPLICA IDENTITY FULL;


--
-- Name: TABLE "market_global"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."market_global" IS 'Mercado Global';


--
-- Name: market_overview; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_overview" (
    "period" "text" NOT NULL,
    "kpis" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "chart_area" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "chart_bar" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "tendencias" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "regioes" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "variedades" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "market_overview_period_check" CHECK (("period" = ANY (ARRAY['mes'::"text", 'trimestre'::"text", 'ano'::"text"])))
);


--
-- Name: market_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_permissions" (
    "id" "text" NOT NULL,
    "title" "text" NOT NULL,
    "icon" "text" DEFAULT 'bar-chart-2'::"text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "section_type" "text" DEFAULT 'lista'::"text" NOT NULL,
    "periods" "text"[] DEFAULT ARRAY['mes'::"text", 'trimestre'::"text", 'ano'::"text"],
    "font_size" integer DEFAULT 14
);


--
-- Name: market_post_comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_post_comments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "post_id" "uuid" NOT NULL,
    "author_id" "uuid" NOT NULL,
    "content" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "parent_comment_id" "uuid",
    "likes_count" integer DEFAULT 0 NOT NULL
);


--
-- Name: market_post_likes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_post_likes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "post_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "reaction_type" "text" DEFAULT 'saude'::"text"
);


--
-- Name: market_post_poll_votes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_post_poll_votes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "post_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "option_id" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


--
-- Name: market_posts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_posts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "author_id" "uuid" NOT NULL,
    "content" "text" NOT NULL,
    "image_url" "text",
    "likes_count" integer DEFAULT 0 NOT NULL,
    "comments_count" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "video_url" "text",
    "poll_options" "jsonb",
    "company_page_id" "uuid",
    "poll_allow_multiple" boolean DEFAULT false NOT NULL
);


--
-- Name: market_presentations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."market_presentations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "description" "text",
    "cover_url" "text",
    "content_url" "text" NOT NULL,
    "published" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: message_reactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."message_reactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "message_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "emoji" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE ONLY "public"."message_reactions" REPLICA IDENTITY FULL;


--
-- Name: messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "conversation_id" "uuid" NOT NULL,
    "sender_id" "uuid" NOT NULL,
    "content" "text" DEFAULT ''::"text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "message_type" "text" DEFAULT 'text'::"text" NOT NULL,
    "media_url" "text",
    "reply_to_id" "uuid",
    "read_at" timestamp with time zone,
    "metadata" "jsonb",
    "from_company_page_id" "uuid",
    "file_name" "text",
    "deleted_at" timestamp with time zone,
    CONSTRAINT "messages_message_type_check" CHECK (("message_type" = ANY (ARRAY['text'::"text", 'image'::"text", 'video'::"text", 'audio'::"text", 'file'::"text", 'post_share'::"text", 'wine_card'::"text"])))
);

ALTER TABLE ONLY "public"."messages" REPLICA IDENTITY FULL;


--
-- Name: notification_broadcasts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."notification_broadcasts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sent_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "title" "text" NOT NULL,
    "body" "text" NOT NULL,
    "segment" "text" DEFAULT 'all'::"text" NOT NULL,
    "deep_link" "text",
    "sent_by" "uuid",
    "sent_count" integer DEFAULT 0 NOT NULL
);


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "actor_id" "uuid",
    "type" "text" NOT NULL,
    "post_id" "uuid",
    "message" "text",
    "read" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "opportunity_id" "uuid",
    "comment_id" "uuid",
    "metadata" "jsonb",
    "actor_company_id" "uuid",
    "target_company_id" "uuid"
);

ALTER TABLE ONLY "public"."notifications" REPLICA IDENTITY FULL;


--
-- Name: opportunities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."opportunities" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "type" "text" DEFAULT 'vaga'::"text",
    "title" "text",
    "description" "text",
    "category" "text",
    "location" "text",
    "price" "text",
    "company" "text",
    "contract_type" "text",
    "salary" "text",
    "contact_email" "text",
    "expires_at" timestamp with time zone,
    "is_active" boolean DEFAULT true NOT NULL,
    "cover_image_url" "text",
    "interests_count" integer DEFAULT 0 NOT NULL,
    "applications_count" integer DEFAULT 0 NOT NULL,
    "company_page_id" "uuid",
    "view_count" integer DEFAULT 0 NOT NULL,
    "sold" boolean DEFAULT false NOT NULL,
    "sold_via_ibhub" boolean DEFAULT false NOT NULL,
    CONSTRAINT "opportunities_type_check" CHECK (("type" = ANY (ARRAY['vaga'::"text", 'marketplace'::"text"])))
);


--
-- Name: opportunity_applications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."opportunity_applications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "opportunity_id" "uuid" NOT NULL,
    "applicant_id" "uuid" NOT NULL,
    "cv_url" "text",
    "message" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL
);


--
-- Name: opportunity_saves; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."opportunity_saves" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "opportunity_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: partner_territories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."partner_territories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "partner_id" "uuid" NOT NULL,
    "country_code" "text" NOT NULL,
    "country_name" "text" NOT NULL,
    "country_flag" "text",
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "commission_pct" numeric(5,2) DEFAULT NULL::numeric
);


--
-- Name: TABLE "partner_territories"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE "public"."partner_territories" IS 'Liga um representante/parceiro a um ou mais países. Usuários daquele país são atribuídos automaticamente ao parceiro.';


--
-- Name: COLUMN "partner_territories"."country_code"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN "public"."partner_territories"."country_code" IS 'ISO 3166-1 alpha-2. Deve coincidir com profiles.country dos usuários do território.';


--
-- Name: COLUMN "partner_territories"."notes"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN "public"."partner_territories"."notes" IS 'Observações internas do admin (acordo comercial, contato, etc.)';


--
-- Name: COLUMN "partner_territories"."commission_pct"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN "public"."partner_territories"."commission_pct" IS 'Commission % for the territory partner (sócio). NULL = auto tier (10/15/20% based on user count). Separate from profiles.commission_override which belongs to national representantes.';


--
-- Name: plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."plans" (
    "id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "subtitle" "text" DEFAULT ''::"text" NOT NULL,
    "price_cents" integer DEFAULT 0 NOT NULL,
    "features" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "delivery_strategy" "text" DEFAULT 'NONE'::"text" NOT NULL,
    "stripe_price_id" "text",
    "description" "text",
    "original_price_cents" integer,
    "ai_search_credits" integer DEFAULT 0 NOT NULL,
    "reveal_credits" integer DEFAULT 0 NOT NULL,
    "stripe_price_id_annual_onetime" "text",
    "stripe_price_id_annual_recurring" "text",
    "price_cents_annual_onetime" integer,
    "price_cents_annual_recurring" integer,
    "ia_credits" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "plans_delivery_strategy_check" CHECK (("delivery_strategy" = ANY (ARRAY['RANDOM_DAILY'::"text", 'SEQUENTIAL_MONTHLY'::"text", 'FULL_ACCESS'::"text", 'NONE'::"text"])))
);


--
-- Name: COLUMN "plans"."stripe_price_id"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN "public"."plans"."stripe_price_id" IS 'Stripe Price ID (e.g. price_1AbCdEfGhIjKlMnO) for checkout. Leave blank for free plans.';


--
-- Name: COLUMN "plans"."description"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN "public"."plans"."description" IS 'Long-form marketing description shown on subscription/registration screens';


--
-- Name: COLUMN "plans"."original_price_cents"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN "public"."plans"."original_price_cents" IS 'Original (crossed-out) price in cents for "De: X Por: Y" marketing display. NULL means no discount shown.';


--
-- Name: COLUMN "plans"."price_cents_annual_onetime"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN "public"."plans"."price_cents_annual_onetime" IS 'Full annual one-time price in BRL centavos (display/UI use). Set alongside stripe_price_id_annual_onetime.';


--
-- Name: COLUMN "plans"."price_cents_annual_recurring"; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN "public"."plans"."price_cents_annual_recurring" IS 'Monthly recurring price (with annual commitment) in BRL centavos (display/UI use). Set alongside stripe_price_id_annual_recurring.';


--
-- Name: post_hidden; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."post_hidden" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "post_id" "uuid" NOT NULL,
    "hidden_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: posts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."posts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "content" "text" DEFAULT ''::"text" NOT NULL,
    "image_url" "text",
    "likes_count" integer DEFAULT 0 NOT NULL,
    "comments_count" integer DEFAULT 0 NOT NULL,
    "shares_count" integer DEFAULT 0 NOT NULL,
    "hashtags" "text"[] DEFAULT '{}'::"text"[],
    "poll" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "image_urls" "text"[],
    "view_count" integer DEFAULT 0 NOT NULL,
    "location" "text",
    "company_page_id" "uuid",
    "video_url" "text",
    "is_pinned" boolean DEFAULT false NOT NULL,
    "parent_id" "uuid",
    "pdf_url" "text",
    "pdf_name" "text"
);


--
-- Name: profile_views; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."profile_views" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "viewer_id" "uuid" NOT NULL,
    "profile_id" "uuid" NOT NULL,
    "viewed_at" "date" DEFAULT CURRENT_DATE NOT NULL
);


--
-- Name: push_notification_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."push_notification_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "titulo" "text" NOT NULL,
    "mensagem" "text" NOT NULL,
    "segmento" "text" DEFAULT 'Todos os usuários'::"text" NOT NULL,
    "deep_link" "text",
    "sent_by" "uuid",
    "sent_at" timestamp with time zone,
    "recipients_count" integer DEFAULT 0
);


--
-- Name: push_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."push_tokens" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "token" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."reports" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "post_id" "uuid",
    "reported_by" "uuid" NOT NULL,
    "reason" "text" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "reported_user_id" "uuid",
    CONSTRAINT "reports_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'approved'::"text", 'rejected'::"text"]))),
    CONSTRAINT "reports_target_check" CHECK (((("post_id" IS NOT NULL) AND ("reported_user_id" IS NULL)) OR (("post_id" IS NULL) AND ("reported_user_id" IS NOT NULL))))
);


--
-- Name: slides; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."slides" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "presentation_id" "uuid" NOT NULL,
    "storage_path" "text" NOT NULL,
    "sequence_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: stories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."stories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "image_url" "text",
    "text" "text",
    "tagged_users" "uuid"[] DEFAULT '{}'::"uuid"[],
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expires_at" timestamp with time zone DEFAULT ("now"() + '24:00:00'::interval) NOT NULL,
    "company_page_id" "uuid",
    "video_url" "text"
);

ALTER TABLE ONLY "public"."stories" REPLICA IDENTITY FULL;


--
-- Name: story_likes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."story_likes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "story_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: story_views; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."story_views" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "story_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "viewed_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: support_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."support_messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "subject" "text" NOT NULL,
    "category" "text" NOT NULL,
    "message" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: user_badges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."user_badges" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "badge_key" "text" NOT NULL,
    "granted_by" "uuid",
    "notes" "text",
    "granted_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: user_blocks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."user_blocks" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "blocker_id" "uuid" NOT NULL,
    "blocked_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "user_blocks_no_self_block" CHECK (("blocker_id" <> "blocked_id"))
);


--
-- Name: user_unlocked_slides; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."user_unlocked_slides" (
    "user_id" "uuid" NOT NULL,
    "slide_id" "uuid" NOT NULL,
    "unlocked_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: web_push_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."web_push_subscriptions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "endpoint" "text" NOT NULL,
    "keys_p256dh" "text" NOT NULL,
    "keys_auth" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


--
-- Name: wine_cellar; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."wine_cellar" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "producer" "text",
    "vintage" "text",
    "region" "text",
    "country" "text",
    "grape" "text",
    "qty" integer DEFAULT 1 NOT NULL,
    "price" numeric(10,2),
    "buy_date" "date",
    "drink_by" "date",
    "storage" "text",
    "notes" "text",
    "rating" integer DEFAULT 0,
    "status" "text" DEFAULT 'adega'::"text" NOT NULL,
    "is_private" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "ean" "text",
    "aroma" "text",
    "sabor" "text",
    "harmonizacao" "text",
    "score_100" integer,
    CONSTRAINT "wine_cellar_rating_check" CHECK ((("rating" >= 0) AND ("rating" <= 5))),
    CONSTRAINT "wine_cellar_score_100_check" CHECK ((("score_100" IS NULL) OR (("score_100" >= 0) AND ("score_100" <= 100)))),
    CONSTRAINT "wine_cellar_status_check" CHECK (("status" = ANY (ARRAY['adega'::"text", 'consumido'::"text", 'presenteado'::"text", 'wishlist'::"text"])))
);


--
-- Name: wine_imports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."wine_imports" (
    "id" bigint NOT NULL,
    "marca_completa" "text" NOT NULL,
    "exportador" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "pais_de_origem" "text",
    "importador" "text"
);


--
-- Name: wine_imports_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE "public"."wine_imports_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: wine_imports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE "public"."wine_imports_id_seq" OWNED BY "public"."wine_imports"."id";


--
-- Name: wine_price_list; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."wine_price_list" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "descricao_detalhada" "text",
    "codigo_barras" "text",
    "marca_completa" "text",
    "distribuidor" "text",
    "pais_de_origem" "text",
    "preco_medio" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "fonte" "text"
);


--
-- Name: wine_reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."wine_reviews" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "wine_id" "uuid" NOT NULL,
    "source" "text" NOT NULL,
    "is_official" boolean DEFAULT false NOT NULL,
    "source_url" "text",
    "nota" integer NOT NULL,
    "resenha" "text",
    "reviewer_id" "uuid",
    "tasting_date" "date",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "corpo" "text",
    "acidez" "text",
    "taninos" "text",
    "potencial_evolucao" "text",
    CONSTRAINT "wine_reviews_nota_check" CHECK ((("nota" >= 0) AND ("nota" <= 100)))
);


--
-- Name: wines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE "public"."wines" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "nome" "text" NOT NULL,
    "produtor" "text" NOT NULL,
    "safra" integer,
    "regiao" "text",
    "pais" "text",
    "tipo" "text",
    "teor_alcoolico" "text",
    "importador" "text",
    "preco_real" numeric(10,2),
    "ean" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "uva" "text",
    "cor" "text",
    "denominacao" "text",
    "amadurecimento" "text",
    "nivel_doçura" "text",
    "potencial_guarda" "text",
    "temperatura_servico" "text",
    "harmonizacao" "text",
    "barrica" boolean DEFAULT false,
    "barrica_meses" integer,
    "barrica_tipo" "text",
    "is_admin_upload" boolean DEFAULT false NOT NULL,
    CONSTRAINT "wines_cor_check" CHECK ((("cor" IS NULL) OR ("cor" = ANY (ARRAY['Tinto'::"text", 'Branco'::"text", 'Rosé'::"text", 'Laranja'::"text"])))),
    CONSTRAINT "wines_tipo_check" CHECK ((("tipo" IS NULL) OR ("tipo" = ANY (ARRAY['Vinho'::"text", 'Espumante'::"text", 'Champagne'::"text"]))))
);


--
-- Name: credit_purchase_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."credit_purchase_log" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."credit_purchase_log_id_seq"'::"regclass");


--
-- Name: event_registrations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."event_registrations" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."event_registrations_id_seq"'::"regclass");


--
-- Name: wine_imports id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."wine_imports" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."wine_imports_id_seq"'::"regclass");


--
-- Name: EXP_ARGENTINA EXP_ARGENTINA_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."EXP_ARGENTINA"
    ADD CONSTRAINT "EXP_ARGENTINA_pkey" PRIMARY KEY ("Identificador");


--
-- Name: EXP_BRASIL EXP_BRASIL_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."EXP_BRASIL"
    ADD CONSTRAINT "EXP_BRASIL_pkey" PRIMARY KEY ("DUA");


--
-- Name: EXP_CHILE EXP_CHILE_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."EXP_CHILE"
    ADD CONSTRAINT "EXP_CHILE_pkey" PRIMARY KEY ("DUA");


--
-- Name: EXP_URUGUAI EXP_URUGUAI_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."EXP_URUGUAI"
    ADD CONSTRAINT "EXP_URUGUAI_pkey" PRIMARY KEY ("DUA");


--
-- Name: IMP_COLOMBIA IMP_COLOMBIA_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."IMP_COLOMBIA"
    ADD CONSTRAINT "IMP_COLOMBIA_pkey" PRIMARY KEY ("ID");


--
-- Name: IMP_EQUADOR IMP_EQUADOR_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."IMP_EQUADOR"
    ADD CONSTRAINT "IMP_EQUADOR_pkey" PRIMARY KEY ("ORDINAL");


--
-- Name: IMP_MEXICO IMP_MEXICO_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."IMP_MEXICO"
    ADD CONSTRAINT "IMP_MEXICO_pkey" PRIMARY KEY ("Ordinal");


--
-- Name: IMP_PANAMA IMP_PANAMA_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."IMP_PANAMA"
    ADD CONSTRAINT "IMP_PANAMA_pkey" PRIMARY KEY ("ID");


--
-- Name: IMP_PERU IMP_PERU_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."IMP_PERU"
    ADD CONSTRAINT "IMP_PERU_pkey" PRIMARY KEY ("DUI");


--
-- Name: IMP_REPDOMINICANA IMP_REPDOMINICANA_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."IMP_REPDOMINICANA"
    ADD CONSTRAINT "IMP_REPDOMINICANA_pkey" PRIMARY KEY ("ID");


--
-- Name: admin_invite_links admin_invite_links_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."admin_invite_links"
    ADD CONSTRAINT "admin_invite_links_code_key" UNIQUE ("code");


--
-- Name: admin_invite_links admin_invite_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."admin_invite_links"
    ADD CONSTRAINT "admin_invite_links_pkey" PRIMARY KEY ("id");


--
-- Name: admin_role_permissions admin_role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."admin_role_permissions"
    ADD CONSTRAINT "admin_role_permissions_pkey" PRIMARY KEY ("role_id", "permission_key");


--
-- Name: admin_roles admin_roles_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."admin_roles"
    ADD CONSTRAINT "admin_roles_name_key" UNIQUE ("name");


--
-- Name: admin_roles admin_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."admin_roles"
    ADD CONSTRAINT "admin_roles_pkey" PRIMARY KEY ("id");


--
-- Name: admin_user_roles admin_user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."admin_user_roles"
    ADD CONSTRAINT "admin_user_roles_pkey" PRIMARY KEY ("user_id", "role_id");


--
-- Name: ai_credit_usage_log ai_credit_usage_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."ai_credit_usage_log"
    ADD CONSTRAINT "ai_credit_usage_log_pkey" PRIMARY KEY ("id");


--
-- Name: ai_ia_credits ai_ia_credits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."ai_ia_credits"
    ADD CONSTRAINT "ai_ia_credits_pkey" PRIMARY KEY ("user_id");


--
-- Name: ai_search_credits ai_search_credits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."ai_search_credits"
    ADD CONSTRAINT "ai_search_credits_pkey" PRIMARY KEY ("user_id");


--
-- Name: article_views article_views_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."article_views"
    ADD CONSTRAINT "article_views_pkey" PRIMARY KEY ("article_id", "viewer_id", "viewed_date");


--
-- Name: articles articles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."articles"
    ADD CONSTRAINT "articles_pkey" PRIMARY KEY ("id");


--
-- Name: articles articles_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."articles"
    ADD CONSTRAINT "articles_slug_key" UNIQUE ("slug");


--
-- Name: bi_exportadores_financeiro bi_exportadores_financeiro_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bi_exportadores_financeiro"
    ADD CONSTRAINT "bi_exportadores_financeiro_name_key" UNIQUE ("name");


--
-- Name: bi_exportadores_financeiro bi_exportadores_financeiro_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bi_exportadores_financeiro"
    ADD CONSTRAINT "bi_exportadores_financeiro_pkey" PRIMARY KEY ("id");


--
-- Name: bi_exportadores bi_exportadores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bi_exportadores"
    ADD CONSTRAINT "bi_exportadores_pkey" PRIMARY KEY ("id");


--
-- Name: bi_importadores bi_importadores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bi_importadores"
    ADD CONSTRAINT "bi_importadores_pkey" PRIMARY KEY ("id");


--
-- Name: bi_produtores bi_produtores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bi_produtores"
    ADD CONSTRAINT "bi_produtores_pkey" PRIMARY KEY ("id");


--
-- Name: bi_reveal_credits bi_reveal_credits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bi_reveal_credits"
    ADD CONSTRAINT "bi_reveal_credits_pkey" PRIMARY KEY ("id");


--
-- Name: bi_reveal_credits bi_reveal_credits_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bi_reveal_credits"
    ADD CONSTRAINT "bi_reveal_credits_user_id_key" UNIQUE ("user_id");


--
-- Name: bi_reveal_log bi_reveal_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bi_reveal_log"
    ADD CONSTRAINT "bi_reveal_log_pkey" PRIMARY KEY ("id");


--
-- Name: bookmarks bookmarks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bookmarks"
    ADD CONSTRAINT "bookmarks_pkey" PRIMARY KEY ("id");


--
-- Name: bookmarks bookmarks_post_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bookmarks"
    ADD CONSTRAINT "bookmarks_post_id_user_id_key" UNIQUE ("post_id", "user_id");


--
-- Name: bug_reports bug_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bug_reports"
    ADD CONSTRAINT "bug_reports_pkey" PRIMARY KEY ("id");


--
-- Name: campaign_visits campaign_visits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."campaign_visits"
    ADD CONSTRAINT "campaign_visits_pkey" PRIMARY KEY ("id");


--
-- Name: certification_requests certification_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."certification_requests"
    ADD CONSTRAINT "certification_requests_pkey" PRIMARY KEY ("id");


--
-- Name: comment_likes comment_likes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."comment_likes"
    ADD CONSTRAINT "comment_likes_pkey" PRIMARY KEY ("id");


--
-- Name: comment_likes comment_likes_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."comment_likes"
    ADD CONSTRAINT "comment_likes_unique" UNIQUE ("comment_id", "user_id");


--
-- Name: comments comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."comments"
    ADD CONSTRAINT "comments_pkey" PRIMARY KEY ("id");


--
-- Name: company_follows company_follows_company_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."company_follows"
    ADD CONSTRAINT "company_follows_company_id_user_id_key" UNIQUE ("company_id", "user_id");


--
-- Name: company_follows company_follows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."company_follows"
    ADD CONSTRAINT "company_follows_pkey" PRIMARY KEY ("id");


--
-- Name: company_page_admins company_page_admins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."company_page_admins"
    ADD CONSTRAINT "company_page_admins_pkey" PRIMARY KEY ("company_id", "user_id");


--
-- Name: company_pages company_pages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."company_pages"
    ADD CONSTRAINT "company_pages_pkey" PRIMARY KEY ("id");


--
-- Name: company_pages company_pages_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."company_pages"
    ADD CONSTRAINT "company_pages_username_key" UNIQUE ("username");


--
-- Name: company_products company_products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."company_products"
    ADD CONSTRAINT "company_products_pkey" PRIMARY KEY ("id");


--
-- Name: connections connections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."connections"
    ADD CONSTRAINT "connections_pkey" PRIMARY KEY ("id");


--
-- Name: connections connections_requester_id_receiver_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."connections"
    ADD CONSTRAINT "connections_requester_id_receiver_id_key" UNIQUE ("requester_id", "receiver_id");


--
-- Name: conversation_participants conversation_participants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."conversation_participants"
    ADD CONSTRAINT "conversation_participants_pkey" PRIMARY KEY ("id");


--
-- Name: conversation_participants conversation_participants_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."conversation_participants"
    ADD CONSTRAINT "conversation_participants_unique" UNIQUE NULLS NOT DISTINCT ("conversation_id", "user_id", "company_page_id");


--
-- Name: conversations conversations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."conversations"
    ADD CONSTRAINT "conversations_pkey" PRIMARY KEY ("id");


--
-- Name: crash_reports crash_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."crash_reports"
    ADD CONSTRAINT "crash_reports_pkey" PRIMARY KEY ("id");


--
-- Name: credit_packages credit_packages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."credit_packages"
    ADD CONSTRAINT "credit_packages_pkey" PRIMARY KEY ("id");


--
-- Name: credit_purchase_log credit_purchase_log_checkout_session_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."credit_purchase_log"
    ADD CONSTRAINT "credit_purchase_log_checkout_session_id_key" UNIQUE ("checkout_session_id");


--
-- Name: credit_purchase_log credit_purchase_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."credit_purchase_log"
    ADD CONSTRAINT "credit_purchase_log_pkey" PRIMARY KEY ("id");


--
-- Name: enterprise_interest_leads enterprise_interest_leads_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."enterprise_interest_leads"
    ADD CONSTRAINT "enterprise_interest_leads_pkey" PRIMARY KEY ("id");


--
-- Name: enterprise_interest_leads enterprise_interest_leads_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."enterprise_interest_leads"
    ADD CONSTRAINT "enterprise_interest_leads_user_id_key" UNIQUE ("user_id");


--
-- Name: event_attendees event_attendees_event_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."event_attendees"
    ADD CONSTRAINT "event_attendees_event_id_user_id_key" UNIQUE ("event_id", "user_id");


--
-- Name: event_attendees event_attendees_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."event_attendees"
    ADD CONSTRAINT "event_attendees_id_key" UNIQUE ("id");


--
-- Name: event_attendees event_attendees_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."event_attendees"
    ADD CONSTRAINT "event_attendees_pkey" PRIMARY KEY ("event_id", "user_id");


--
-- Name: event_registrations event_registrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."event_registrations"
    ADD CONSTRAINT "event_registrations_pkey" PRIMARY KEY ("id");


--
-- Name: events events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."events"
    ADD CONSTRAINT "events_pkey" PRIMARY KEY ("id");


--
-- Name: feature_flags feature_flags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."feature_flags"
    ADD CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("key");


--
-- Name: follows follows_follower_id_following_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."follows"
    ADD CONSTRAINT "follows_follower_id_following_id_key" UNIQUE ("follower_id", "following_id");


--
-- Name: follows follows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."follows"
    ADD CONSTRAINT "follows_pkey" PRIMARY KEY ("id");


--
-- Name: group_members group_members_group_user_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."group_members"
    ADD CONSTRAINT "group_members_group_user_unique" UNIQUE ("group_id", "user_id");


--
-- Name: group_members group_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."group_members"
    ADD CONSTRAINT "group_members_pkey" PRIMARY KEY ("id");


--
-- Name: group_members group_members_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."group_members"
    ADD CONSTRAINT "group_members_unique" UNIQUE NULLS NOT DISTINCT ("group_id", "user_id", "company_page_id");


--
-- Name: group_message_clears group_message_clears_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."group_message_clears"
    ADD CONSTRAINT "group_message_clears_pkey" PRIMARY KEY ("user_id", "conversation_id");


--
-- Name: group_mutes group_mutes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."group_mutes"
    ADD CONSTRAINT "group_mutes_pkey" PRIMARY KEY ("id");


--
-- Name: group_mutes group_mutes_user_id_group_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."group_mutes"
    ADD CONSTRAINT "group_mutes_user_id_group_id_key" UNIQUE ("user_id", "group_id");


--
-- Name: groups groups_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."groups"
    ADD CONSTRAINT "groups_pkey" PRIMARY KEY ("id");


--
-- Name: knowledge_chunks knowledge_chunks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."knowledge_chunks"
    ADD CONSTRAINT "knowledge_chunks_pkey" PRIMARY KEY ("id");


--
-- Name: knowledge_docs knowledge_docs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."knowledge_docs"
    ADD CONSTRAINT "knowledge_docs_pkey" PRIMARY KEY ("id");


--
-- Name: likes likes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."likes"
    ADD CONSTRAINT "likes_pkey" PRIMARY KEY ("id");


--
-- Name: market_ai_access_grants market_ai_access_grants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_access_grants"
    ADD CONSTRAINT "market_ai_access_grants_pkey" PRIMARY KEY ("user_id");


--
-- Name: market_ai_audit_findings market_ai_audit_findings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_audit_findings"
    ADD CONSTRAINT "market_ai_audit_findings_pkey" PRIMARY KEY ("id");


--
-- Name: market_ai_audit_findings market_ai_audit_findings_session_id_finding_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_audit_findings"
    ADD CONSTRAINT "market_ai_audit_findings_session_id_finding_key_key" UNIQUE ("session_id", "finding_key");


--
-- Name: market_ai_brasil_imports_entity_aliases market_ai_brasil_imports_entity_aliases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_brasil_imports_entity_aliases"
    ADD CONSTRAINT "market_ai_brasil_imports_entity_aliases_pkey" PRIMARY KEY ("dimension", "normalized_alias");


--
-- Name: market_ai_brasil_imports_entity_catalog market_ai_brasil_imports_entity_catalog_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_brasil_imports_entity_catalog"
    ADD CONSTRAINT "market_ai_brasil_imports_entity_catalog_pkey" PRIMARY KEY ("dimension", "normalized_value");


--
-- Name: market_ai_brasil_imports_geography_catalog market_ai_brasil_imports_geography_catalog_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_brasil_imports_geography_catalog"
    ADD CONSTRAINT "market_ai_brasil_imports_geography_catalog_pkey" PRIMARY KEY ("dimension", "normalized_value");


--
-- Name: market_ai_feedback market_ai_feedback_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_feedback"
    ADD CONSTRAINT "market_ai_feedback_pkey" PRIMARY KEY ("id");


--
-- Name: market_ai_knowledge_documents market_ai_knowledge_documents_object_path_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_knowledge_documents"
    ADD CONSTRAINT "market_ai_knowledge_documents_object_path_key" UNIQUE ("object_path");


--
-- Name: market_ai_knowledge_documents market_ai_knowledge_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_knowledge_documents"
    ADD CONSTRAINT "market_ai_knowledge_documents_pkey" PRIMARY KEY ("id");


--
-- Name: market_ai_messages market_ai_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_messages"
    ADD CONSTRAINT "market_ai_messages_pkey" PRIMARY KEY ("id");


--
-- Name: market_ai_missed_searches market_ai_missed_searches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_missed_searches"
    ADD CONSTRAINT "market_ai_missed_searches_pkey" PRIMARY KEY ("id");


--
-- Name: market_ai_sessions market_ai_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_sessions"
    ADD CONSTRAINT "market_ai_sessions_pkey" PRIMARY KEY ("id");


--
-- Name: market_brasil_imports market_brasil_imports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_brasil_imports"
    ADD CONSTRAINT "market_brasil_imports_pkey" PRIMARY KEY ("ID");


--
-- Name: market_comment_likes market_comment_likes_comment_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_comment_likes"
    ADD CONSTRAINT "market_comment_likes_comment_id_user_id_key" UNIQUE ("comment_id", "user_id");


--
-- Name: market_comment_likes market_comment_likes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_comment_likes"
    ADD CONSTRAINT "market_comment_likes_pkey" PRIMARY KEY ("id");


--
-- Name: market_overview market_overview_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_overview"
    ADD CONSTRAINT "market_overview_pkey" PRIMARY KEY ("period");


--
-- Name: market_permissions market_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_permissions"
    ADD CONSTRAINT "market_permissions_pkey" PRIMARY KEY ("id");


--
-- Name: market_post_comments market_post_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_post_comments"
    ADD CONSTRAINT "market_post_comments_pkey" PRIMARY KEY ("id");


--
-- Name: market_post_likes market_post_likes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_post_likes"
    ADD CONSTRAINT "market_post_likes_pkey" PRIMARY KEY ("id");


--
-- Name: market_post_likes market_post_likes_post_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_post_likes"
    ADD CONSTRAINT "market_post_likes_post_id_user_id_key" UNIQUE ("post_id", "user_id");


--
-- Name: market_post_poll_votes market_post_poll_votes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_post_poll_votes"
    ADD CONSTRAINT "market_post_poll_votes_pkey" PRIMARY KEY ("id");


--
-- Name: market_posts market_posts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_posts"
    ADD CONSTRAINT "market_posts_pkey" PRIMARY KEY ("id");


--
-- Name: market_presentations market_presentations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_presentations"
    ADD CONSTRAINT "market_presentations_pkey" PRIMARY KEY ("id");


--
-- Name: message_reactions message_reactions_message_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."message_reactions"
    ADD CONSTRAINT "message_reactions_message_id_user_id_key" UNIQUE ("message_id", "user_id");


--
-- Name: message_reactions message_reactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."message_reactions"
    ADD CONSTRAINT "message_reactions_pkey" PRIMARY KEY ("id");


--
-- Name: messages messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_pkey" PRIMARY KEY ("id");


--
-- Name: notification_broadcasts notification_broadcasts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."notification_broadcasts"
    ADD CONSTRAINT "notification_broadcasts_pkey" PRIMARY KEY ("id");


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_pkey" PRIMARY KEY ("id");


--
-- Name: opportunities opportunities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."opportunities"
    ADD CONSTRAINT "opportunities_pkey" PRIMARY KEY ("id");


--
-- Name: opportunity_applications opportunity_applications_opportunity_id_applicant_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."opportunity_applications"
    ADD CONSTRAINT "opportunity_applications_opportunity_id_applicant_id_key" UNIQUE ("opportunity_id", "applicant_id");


--
-- Name: opportunity_applications opportunity_applications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."opportunity_applications"
    ADD CONSTRAINT "opportunity_applications_pkey" PRIMARY KEY ("id");


--
-- Name: opportunity_saves opportunity_saves_opportunity_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."opportunity_saves"
    ADD CONSTRAINT "opportunity_saves_opportunity_id_user_id_key" UNIQUE ("opportunity_id", "user_id");


--
-- Name: opportunity_saves opportunity_saves_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."opportunity_saves"
    ADD CONSTRAINT "opportunity_saves_pkey" PRIMARY KEY ("id");


--
-- Name: partner_territories partner_territories_country_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."partner_territories"
    ADD CONSTRAINT "partner_territories_country_unique" UNIQUE ("country_code");


--
-- Name: partner_territories partner_territories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."partner_territories"
    ADD CONSTRAINT "partner_territories_pkey" PRIMARY KEY ("id");


--
-- Name: plans plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."plans"
    ADD CONSTRAINT "plans_pkey" PRIMARY KEY ("id");


--
-- Name: post_hidden post_hidden_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."post_hidden"
    ADD CONSTRAINT "post_hidden_pkey" PRIMARY KEY ("id");


--
-- Name: post_hidden post_hidden_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."post_hidden"
    ADD CONSTRAINT "post_hidden_unique" UNIQUE ("user_id", "post_id");


--
-- Name: posts posts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."posts"
    ADD CONSTRAINT "posts_pkey" PRIMARY KEY ("id");


--
-- Name: profile_views profile_views_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."profile_views"
    ADD CONSTRAINT "profile_views_pkey" PRIMARY KEY ("id");


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");


--
-- Name: profiles profiles_referral_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_referral_code_unique" UNIQUE ("referral_code");


--
-- Name: profiles profiles_stripe_customer_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_stripe_customer_id_key" UNIQUE ("stripe_customer_id");


--
-- Name: profiles profiles_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_username_key" UNIQUE ("username");


--
-- Name: push_notification_logs push_notification_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."push_notification_logs"
    ADD CONSTRAINT "push_notification_logs_pkey" PRIMARY KEY ("id");


--
-- Name: push_tokens push_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."push_tokens"
    ADD CONSTRAINT "push_tokens_pkey" PRIMARY KEY ("id");


--
-- Name: push_tokens push_tokens_user_id_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."push_tokens"
    ADD CONSTRAINT "push_tokens_user_id_token_key" UNIQUE ("user_id", "token");


--
-- Name: reports reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_pkey" PRIMARY KEY ("id");


--
-- Name: slides slides_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."slides"
    ADD CONSTRAINT "slides_pkey" PRIMARY KEY ("id");


--
-- Name: stories stories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."stories"
    ADD CONSTRAINT "stories_pkey" PRIMARY KEY ("id");


--
-- Name: story_likes story_likes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."story_likes"
    ADD CONSTRAINT "story_likes_pkey" PRIMARY KEY ("id");


--
-- Name: story_likes story_likes_story_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."story_likes"
    ADD CONSTRAINT "story_likes_story_id_user_id_key" UNIQUE ("story_id", "user_id");


--
-- Name: story_views story_views_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."story_views"
    ADD CONSTRAINT "story_views_pkey" PRIMARY KEY ("id");


--
-- Name: story_views story_views_story_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."story_views"
    ADD CONSTRAINT "story_views_story_id_user_id_key" UNIQUE ("story_id", "user_id");


--
-- Name: support_messages support_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."support_messages"
    ADD CONSTRAINT "support_messages_pkey" PRIMARY KEY ("id");


--
-- Name: user_badges user_badges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."user_badges"
    ADD CONSTRAINT "user_badges_pkey" PRIMARY KEY ("id");


--
-- Name: user_badges user_badges_user_id_badge_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."user_badges"
    ADD CONSTRAINT "user_badges_user_id_badge_key_key" UNIQUE ("user_id", "badge_key");


--
-- Name: user_blocks user_blocks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."user_blocks"
    ADD CONSTRAINT "user_blocks_pkey" PRIMARY KEY ("id");


--
-- Name: user_blocks user_blocks_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."user_blocks"
    ADD CONSTRAINT "user_blocks_unique" UNIQUE ("blocker_id", "blocked_id");


--
-- Name: user_unlocked_slides user_unlocked_slides_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."user_unlocked_slides"
    ADD CONSTRAINT "user_unlocked_slides_pkey" PRIMARY KEY ("user_id", "slide_id");


--
-- Name: web_push_subscriptions web_push_subscriptions_endpoint_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."web_push_subscriptions"
    ADD CONSTRAINT "web_push_subscriptions_endpoint_key" UNIQUE ("endpoint");


--
-- Name: web_push_subscriptions web_push_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."web_push_subscriptions"
    ADD CONSTRAINT "web_push_subscriptions_pkey" PRIMARY KEY ("id");


--
-- Name: wine_cellar wine_cellar_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."wine_cellar"
    ADD CONSTRAINT "wine_cellar_pkey" PRIMARY KEY ("id");


--
-- Name: wine_imports wine_imports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."wine_imports"
    ADD CONSTRAINT "wine_imports_pkey" PRIMARY KEY ("id");


--
-- Name: wine_price_list wine_price_list_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."wine_price_list"
    ADD CONSTRAINT "wine_price_list_pkey" PRIMARY KEY ("id");


--
-- Name: wine_reviews wine_reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."wine_reviews"
    ADD CONSTRAINT "wine_reviews_pkey" PRIMARY KEY ("id");


--
-- Name: wines wines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."wines"
    ADD CONSTRAINT "wines_pkey" PRIMARY KEY ("id");


--
-- Name: admin_role_permissions_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "admin_role_permissions_key_idx" ON "public"."admin_role_permissions" USING "btree" ("permission_key");


--
-- Name: admin_user_roles_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "admin_user_roles_user_id_idx" ON "public"."admin_user_roles" USING "btree" ("user_id");


--
-- Name: ai_credit_usage_log_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ai_credit_usage_log_created_at_idx" ON "public"."ai_credit_usage_log" USING "btree" ("created_at" DESC);


--
-- Name: ai_credit_usage_log_session_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ai_credit_usage_log_session_idx" ON "public"."ai_credit_usage_log" USING "btree" ("session_id", "created_at" DESC);


--
-- Name: ai_credit_usage_log_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "ai_credit_usage_log_user_idx" ON "public"."ai_credit_usage_log" USING "btree" ("user_id", "created_at" DESC);


--
-- Name: articles_author_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "articles_author_idx" ON "public"."articles" USING "btree" ("author_id");


--
-- Name: articles_one_featured_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "articles_one_featured_idx" ON "public"."articles" USING "btree" ("is_featured") WHERE ("is_featured" = true);


--
-- Name: articles_published_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "articles_published_at_idx" ON "public"."articles" USING "btree" ("published_at" DESC) WHERE ("published_at" IS NOT NULL);


--
-- Name: articles_tags_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "articles_tags_idx" ON "public"."articles" USING "gin" ("tags");


--
-- Name: bi_exp_fin_name_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "bi_exp_fin_name_idx" ON "public"."bi_exportadores_financeiro" USING "btree" ("name");


--
-- Name: bi_exportadores_origem_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "bi_exportadores_origem_idx" ON "public"."bi_exportadores" USING "btree" ("origem_exportador");


--
-- Name: bi_reveal_credits_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "bi_reveal_credits_user_idx" ON "public"."bi_reveal_credits" USING "btree" ("user_id");


--
-- Name: bi_reveal_log_user_type_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "bi_reveal_log_user_type_key_idx" ON "public"."bi_reveal_log" USING "btree" ("user_id", "record_type", "record_key");


--
-- Name: company_follows_company_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "company_follows_company_id_idx" ON "public"."company_follows" USING "btree" ("company_id");


--
-- Name: company_products_company_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "company_products_company_id_idx" ON "public"."company_products" USING "btree" ("company_id");


--
-- Name: enterprise_interest_leads_status_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "enterprise_interest_leads_status_created_idx" ON "public"."enterprise_interest_leads" USING "btree" ("status", "created_at" DESC);


--
-- Name: event_registrations_event_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "event_registrations_event_created_idx" ON "public"."event_registrations" USING "btree" ("event_slug", "created_at" DESC);


--
-- Name: event_registrations_event_email_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "event_registrations_event_email_unique" ON "public"."event_registrations" USING "btree" ("event_slug", "email");


--
-- Name: idx_brasil_imports_ano; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_brasil_imports_ano" ON "public"."market_brasil_imports" USING "btree" ("ANO");


--
-- Name: idx_brasil_imports_pareto_covering; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_brasil_imports_pareto_covering" ON "public"."market_brasil_imports" USING "btree" ("ANO", "DESCRICAO_NCM") INCLUDE ("MARCA RELATORIO", "PAIS ORIGEM", "TIPO", "SEG PREÇO FOB / C9L", "DISTRIBUIÇÃO", "FOB US$");


--
-- Name: idx_campaign_visits_session_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_campaign_visits_session_id" ON "public"."campaign_visits" USING "btree" ("session_id", "created_at");


--
-- Name: idx_campaign_visits_source_campaign; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_campaign_visits_source_campaign" ON "public"."campaign_visits" USING "btree" ("utm_source", "utm_campaign");


--
-- Name: idx_company_pages_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_company_pages_owner" ON "public"."company_pages" USING "btree" ("owner_id");


--
-- Name: idx_company_pages_slug; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "idx_company_pages_slug" ON "public"."company_pages" USING "btree" ("slug") WHERE ("slug" IS NOT NULL);


--
-- Name: idx_events_company_page_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_events_company_page_id" ON "public"."events" USING "btree" ("company_page_id");


--
-- Name: idx_exp_argentina_ano; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_exp_argentina_ano" ON "public"."EXP_ARGENTINA" USING "btree" ("ANO");


--
-- Name: idx_exp_argentina_exportador; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_exp_argentina_exportador" ON "public"."EXP_ARGENTINA" USING "btree" ("Exportador");


--
-- Name: idx_exp_argentina_pais_destino; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_exp_argentina_pais_destino" ON "public"."EXP_ARGENTINA" USING "btree" ("País de Destino");


--
-- Name: idx_exp_argentina_pareto_covering; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_exp_argentina_pareto_covering" ON "public"."EXP_ARGENTINA" USING "btree" ("ANO", "TIPO") INCLUDE ("Exportador", "País de Destino", "SEG PREÇO", "U$S FOB");


--
-- Name: idx_exp_argentina_tipo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_exp_argentina_tipo" ON "public"."EXP_ARGENTINA" USING "btree" ("TIPO");


--
-- Name: idx_exp_chile_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_exp_chile_date" ON "public"."EXP_CHILE" USING "btree" ("DATE");


--
-- Name: idx_exp_chile_dest; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_exp_chile_dest" ON "public"."EXP_CHILE" USING "btree" ("DESTINATION");


--
-- Name: idx_exp_chile_exporter; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_exp_chile_exporter" ON "public"."EXP_CHILE" USING "btree" ("EXPORTER");


--
-- Name: idx_exp_chile_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_exp_chile_type" ON "public"."EXP_CHILE" USING "btree" ("TYPE");


--
-- Name: idx_fk_bookmarks_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_bookmarks_user_id" ON "public"."bookmarks" USING "btree" ("user_id");


--
-- Name: idx_fk_bug_reports_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_bug_reports_user_id" ON "public"."bug_reports" USING "btree" ("user_id");


--
-- Name: idx_fk_certification_requests_reviewed_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_certification_requests_reviewed_by" ON "public"."certification_requests" USING "btree" ("reviewed_by");


--
-- Name: idx_fk_certification_requests_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_certification_requests_user_id" ON "public"."certification_requests" USING "btree" ("user_id");


--
-- Name: idx_fk_comment_likes_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_comment_likes_user_id" ON "public"."comment_likes" USING "btree" ("user_id");


--
-- Name: idx_fk_comments_company_page_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_comments_company_page_id" ON "public"."comments" USING "btree" ("company_page_id");


--
-- Name: idx_fk_comments_parent_comment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_comments_parent_comment_id" ON "public"."comments" USING "btree" ("parent_comment_id");


--
-- Name: idx_fk_comments_post_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_comments_post_id" ON "public"."comments" USING "btree" ("post_id");


--
-- Name: idx_fk_comments_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_comments_user_id" ON "public"."comments" USING "btree" ("user_id");


--
-- Name: idx_fk_company_follows_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_company_follows_user_id" ON "public"."company_follows" USING "btree" ("user_id");


--
-- Name: idx_fk_company_page_admins_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_company_page_admins_user_id" ON "public"."company_page_admins" USING "btree" ("user_id");


--
-- Name: idx_fk_connections_receiver_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_connections_receiver_id" ON "public"."connections" USING "btree" ("receiver_id");


--
-- Name: idx_fk_conv_participants_company_page_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_conv_participants_company_page_id" ON "public"."conversation_participants" USING "btree" ("company_page_id");


--
-- Name: idx_fk_conversation_participants_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_conversation_participants_user_id" ON "public"."conversation_participants" USING "btree" ("user_id");


--
-- Name: idx_fk_conversations_company_page_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_conversations_company_page_id" ON "public"."conversations" USING "btree" ("company_page_id");


--
-- Name: idx_fk_event_attendees_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_event_attendees_user_id" ON "public"."event_attendees" USING "btree" ("user_id");


--
-- Name: idx_fk_events_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_events_user_id" ON "public"."events" USING "btree" ("user_id");


--
-- Name: idx_fk_feature_flags_updated_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_feature_flags_updated_by" ON "public"."feature_flags" USING "btree" ("updated_by");


--
-- Name: idx_fk_follows_following_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_follows_following_id" ON "public"."follows" USING "btree" ("following_id");


--
-- Name: idx_fk_group_members_company_page_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_group_members_company_page_id" ON "public"."group_members" USING "btree" ("company_page_id");


--
-- Name: idx_fk_group_members_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_group_members_user_id" ON "public"."group_members" USING "btree" ("user_id");


--
-- Name: idx_fk_groups_owner_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_groups_owner_id" ON "public"."groups" USING "btree" ("owner_id");


--
-- Name: idx_fk_likes_company_page_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_likes_company_page_id" ON "public"."likes" USING "btree" ("company_page_id");


--
-- Name: idx_fk_likes_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_likes_user_id" ON "public"."likes" USING "btree" ("user_id");


--
-- Name: idx_fk_market_comment_likes_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_market_comment_likes_user_id" ON "public"."market_comment_likes" USING "btree" ("user_id");


--
-- Name: idx_fk_market_poll_votes_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_market_poll_votes_user_id" ON "public"."market_post_poll_votes" USING "btree" ("user_id");


--
-- Name: idx_fk_market_post_comments_author_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_market_post_comments_author_id" ON "public"."market_post_comments" USING "btree" ("author_id");


--
-- Name: idx_fk_market_post_likes_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_market_post_likes_user_id" ON "public"."market_post_likes" USING "btree" ("user_id");


--
-- Name: idx_fk_market_posts_author_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_market_posts_author_id" ON "public"."market_posts" USING "btree" ("author_id");


--
-- Name: idx_fk_market_posts_company_page_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_market_posts_company_page_id" ON "public"."market_posts" USING "btree" ("company_page_id");


--
-- Name: idx_fk_messages_conversation_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_messages_conversation_id" ON "public"."messages" USING "btree" ("conversation_id");


--
-- Name: idx_fk_messages_from_company_page_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_messages_from_company_page_id" ON "public"."messages" USING "btree" ("from_company_page_id");


--
-- Name: idx_fk_messages_reply_to_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_messages_reply_to_id" ON "public"."messages" USING "btree" ("reply_to_id");


--
-- Name: idx_fk_messages_sender_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_messages_sender_id" ON "public"."messages" USING "btree" ("sender_id");


--
-- Name: idx_fk_mpc_parent_comment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_mpc_parent_comment_id" ON "public"."market_post_comments" USING "btree" ("parent_comment_id");


--
-- Name: idx_fk_mpc_post_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_mpc_post_id" ON "public"."market_post_comments" USING "btree" ("post_id");


--
-- Name: idx_fk_notification_broadcasts_sent_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_notification_broadcasts_sent_by" ON "public"."notification_broadcasts" USING "btree" ("sent_by");


--
-- Name: idx_fk_notifications_actor_company_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_notifications_actor_company_id" ON "public"."notifications" USING "btree" ("actor_company_id");


--
-- Name: idx_fk_notifications_actor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_notifications_actor_id" ON "public"."notifications" USING "btree" ("actor_id");


--
-- Name: idx_fk_notifications_comment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_notifications_comment_id" ON "public"."notifications" USING "btree" ("comment_id");


--
-- Name: idx_fk_notifications_opportunity_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_notifications_opportunity_id" ON "public"."notifications" USING "btree" ("opportunity_id");


--
-- Name: idx_fk_notifications_post_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_notifications_post_id" ON "public"."notifications" USING "btree" ("post_id");


--
-- Name: idx_fk_notifications_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_notifications_user_id" ON "public"."notifications" USING "btree" ("user_id");


--
-- Name: idx_fk_opportunities_created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_opportunities_created_by" ON "public"."opportunities" USING "btree" ("created_by");


--
-- Name: idx_fk_opportunity_applications_applicant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_opportunity_applications_applicant_id" ON "public"."opportunity_applications" USING "btree" ("applicant_id");


--
-- Name: idx_fk_opportunity_saves_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_opportunity_saves_user_id" ON "public"."opportunity_saves" USING "btree" ("user_id");


--
-- Name: idx_fk_post_hidden_post_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_post_hidden_post_id" ON "public"."post_hidden" USING "btree" ("post_id");


--
-- Name: idx_fk_posts_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_posts_user_id" ON "public"."posts" USING "btree" ("user_id");


--
-- Name: idx_fk_profiles_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_profiles_user_id" ON "public"."profiles" USING "btree" ("user_id");


--
-- Name: idx_fk_push_notification_logs_sent_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_push_notification_logs_sent_by" ON "public"."push_notification_logs" USING "btree" ("sent_by");


--
-- Name: idx_fk_reports_post_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_reports_post_id" ON "public"."reports" USING "btree" ("post_id");


--
-- Name: idx_fk_reports_reported_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_reports_reported_by" ON "public"."reports" USING "btree" ("reported_by");


--
-- Name: idx_fk_reports_reported_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_reports_reported_user_id" ON "public"."reports" USING "btree" ("reported_user_id");


--
-- Name: idx_fk_slides_presentation_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_slides_presentation_id" ON "public"."slides" USING "btree" ("presentation_id");


--
-- Name: idx_fk_stories_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_stories_user_id" ON "public"."stories" USING "btree" ("user_id");


--
-- Name: idx_fk_story_likes_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_story_likes_user_id" ON "public"."story_likes" USING "btree" ("user_id");


--
-- Name: idx_fk_story_views_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_story_views_user_id" ON "public"."story_views" USING "btree" ("user_id");


--
-- Name: idx_fk_support_messages_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_support_messages_user_id" ON "public"."support_messages" USING "btree" ("user_id");


--
-- Name: idx_fk_user_unlocked_slides_slide_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_fk_user_unlocked_slides_slide_id" ON "public"."user_unlocked_slides" USING "btree" ("slide_id");


--
-- Name: idx_market_ai_access_grants_granted_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_market_ai_access_grants_granted_by" ON "public"."market_ai_access_grants" USING "btree" ("granted_by");


--
-- Name: idx_market_ai_messages_session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_market_ai_messages_session" ON "public"."market_ai_messages" USING "btree" ("session_id");


--
-- Name: idx_market_ai_sessions_updated; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_market_ai_sessions_updated" ON "public"."market_ai_sessions" USING "btree" ("updated_at" DESC);


--
-- Name: idx_market_ai_sessions_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_market_ai_sessions_user" ON "public"."market_ai_sessions" USING "btree" ("user_id");


--
-- Name: idx_mbi_ano; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_mbi_ano" ON "public"."market_brasil_imports" USING "btree" ("ANO");


--
-- Name: idx_mbi_marca; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_mbi_marca" ON "public"."market_brasil_imports" USING "btree" ("MARCA RELATORIO");


--
-- Name: idx_mbi_regiao; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_mbi_regiao" ON "public"."market_brasil_imports" USING "btree" ("REGIAO");


--
-- Name: idx_mg_ano; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_mg_ano" ON "public"."market_global" USING "btree" ("ANO");


--
-- Name: idx_mg_impexp; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_mg_impexp" ON "public"."market_global" USING "btree" ("IMP/EXP");


--
-- Name: idx_mg_pais_base; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_mg_pais_base" ON "public"."market_global" USING "btree" ("país base");


--
-- Name: idx_notifications_target_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_notifications_target_company" ON "public"."notifications" USING "btree" ("target_company_id", "created_at" DESC);


--
-- Name: idx_opportunities_company_page_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_opportunities_company_page_id" ON "public"."opportunities" USING "btree" ("company_page_id");


--
-- Name: idx_partner_territories_partner_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_partner_territories_partner_id" ON "public"."partner_territories" USING "btree" ("partner_id");


--
-- Name: idx_post_hidden_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_post_hidden_user" ON "public"."post_hidden" USING "btree" ("user_id");


--
-- Name: idx_posts_company_page_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_posts_company_page_id" ON "public"."posts" USING "btree" ("company_page_id") WHERE ("company_page_id" IS NOT NULL);


--
-- Name: idx_posts_parent_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_posts_parent_id" ON "public"."posts" USING "btree" ("parent_id") WHERE ("parent_id" IS NOT NULL);


--
-- Name: idx_posts_pinned; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_posts_pinned" ON "public"."posts" USING "btree" ("is_pinned") WHERE ("is_pinned" = true);


--
-- Name: idx_profiles_admin_link_ref; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_profiles_admin_link_ref" ON "public"."profiles" USING "btree" ("admin_link_ref") WHERE ("admin_link_ref" IS NOT NULL);


--
-- Name: idx_profiles_country; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_profiles_country" ON "public"."profiles" USING "btree" ("country") WHERE ("country" IS NOT NULL);


--
-- Name: idx_profiles_invited_by_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_profiles_invited_by_id" ON "public"."profiles" USING "btree" ("invited_by_id");


--
-- Name: idx_profiles_signup_utm_campaign; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_profiles_signup_utm_campaign" ON "public"."profiles" USING "btree" ("signup_utm_campaign") WHERE ("signup_utm_campaign" IS NOT NULL);


--
-- Name: idx_profiles_signup_utm_source; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_profiles_signup_utm_source" ON "public"."profiles" USING "btree" ("signup_utm_source") WHERE ("signup_utm_source" IS NOT NULL);


--
-- Name: idx_stories_company_page; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_stories_company_page" ON "public"."stories" USING "btree" ("company_page_id") WHERE ("company_page_id" IS NOT NULL);


--
-- Name: idx_user_blocks_blocked; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_user_blocks_blocked" ON "public"."user_blocks" USING "btree" ("blocked_id");


--
-- Name: idx_user_blocks_blocker; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_user_blocks_blocker" ON "public"."user_blocks" USING "btree" ("blocker_id");


--
-- Name: idx_wine_cellar_ean; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_wine_cellar_ean" ON "public"."wine_cellar" USING "btree" ("ean") WHERE ("ean" IS NOT NULL);


--
-- Name: idx_wine_cellar_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "idx_wine_cellar_user" ON "public"."wine_cellar" USING "btree" ("user_id");


--
-- Name: knowledge_chunks_embedding_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "knowledge_chunks_embedding_idx" ON "public"."knowledge_chunks" USING "ivfflat" ("embedding" "public"."vector_cosine_ops") WITH ("lists"='100');


--
-- Name: knowledge_docs_source_document_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "knowledge_docs_source_document_id_idx" ON "public"."knowledge_docs" USING "btree" ("source_document_id");


--
-- Name: market_ai_audit_findings_session_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_ai_audit_findings_session_idx" ON "public"."market_ai_audit_findings" USING "btree" ("session_id");


--
-- Name: market_ai_audit_findings_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_ai_audit_findings_status_idx" ON "public"."market_ai_audit_findings" USING "btree" ("status", "last_detected_at" DESC);


--
-- Name: market_ai_feedback_type_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_ai_feedback_type_idx" ON "public"."market_ai_feedback" USING "btree" ("type", "created_at" DESC);


--
-- Name: market_ai_feedback_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_ai_feedback_user_idx" ON "public"."market_ai_feedback" USING "btree" ("user_id", "created_at" DESC);


--
-- Name: market_ai_knowledge_documents_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_ai_knowledge_documents_created_at_idx" ON "public"."market_ai_knowledge_documents" USING "btree" ("created_at" DESC);


--
-- Name: market_ai_messages_session_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_ai_messages_session_id_idx" ON "public"."market_ai_messages" USING "btree" ("session_id", "created_at");


--
-- Name: market_ai_missed_searches_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_ai_missed_searches_created_at_idx" ON "public"."market_ai_missed_searches" USING "btree" ("created_at" DESC);


--
-- Name: market_ai_sessions_updated_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_ai_sessions_updated_at_idx" ON "public"."market_ai_sessions" USING "btree" ("user_id", "updated_at" DESC);


--
-- Name: market_ai_sessions_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_ai_sessions_user_id_idx" ON "public"."market_ai_sessions" USING "btree" ("user_id", "created_at" DESC);


--
-- Name: market_brasil_candidate_202606_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "market_brasil_candidate_202606_id_idx" ON "public"."market_brasil_imports_candidate_202606" USING "btree" ("ID");


--
-- Name: market_brasil_candidate_202606_importer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_brasil_candidate_202606_importer_idx" ON "public"."market_brasil_imports_candidate_202606" USING "btree" ("IMPORTADOR");


--
-- Name: market_brasil_candidate_202606_label_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_brasil_candidate_202606_label_idx" ON "public"."market_brasil_imports_candidate_202606" USING "btree" ("ROTULO");


--
-- Name: market_brasil_candidate_202606_origin_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_brasil_candidate_202606_origin_idx" ON "public"."market_brasil_imports_candidate_202606" USING "btree" ("PAIS ORIGEM");


--
-- Name: market_brasil_candidate_202606_period_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "market_brasil_candidate_202606_period_idx" ON "public"."market_brasil_imports_candidate_202606" USING "btree" ("ANO", "MÊS");


--
-- Name: message_reactions_message_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "message_reactions_message_id_idx" ON "public"."message_reactions" USING "btree" ("message_id");


--
-- Name: message_reactions_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "message_reactions_user_id_idx" ON "public"."message_reactions" USING "btree" ("user_id");


--
-- Name: posts_view_count_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "posts_view_count_idx" ON "public"."posts" USING "btree" ("view_count" DESC);


--
-- Name: profile_views_profile_week_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "profile_views_profile_week_idx" ON "public"."profile_views" USING "btree" ("profile_id", "viewed_at");


--
-- Name: profile_views_unique_daily; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "profile_views_unique_daily" ON "public"."profile_views" USING "btree" ("viewer_id", "profile_id", "viewed_at");


--
-- Name: profiles_stripe_customer_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "profiles_stripe_customer_id_idx" ON "public"."profiles" USING "btree" ("stripe_customer_id") WHERE ("stripe_customer_id" IS NOT NULL);


--
-- Name: profiles_stripe_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "profiles_stripe_status_idx" ON "public"."profiles" USING "btree" ("stripe_subscription_status") WHERE ("stripe_subscription_status" IS NOT NULL);


--
-- Name: push_tokens_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "push_tokens_user_id_idx" ON "public"."push_tokens" USING "btree" ("user_id");


--
-- Name: uidx_mppv_post_user_option; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "uidx_mppv_post_user_option" ON "public"."market_post_poll_votes" USING "btree" ("post_id", "user_id", "option_id");


--
-- Name: uq_likes_company; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "uq_likes_company" ON "public"."likes" USING "btree" ("post_id", "company_page_id") WHERE ("company_page_id" IS NOT NULL);


--
-- Name: uq_likes_personal; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "uq_likes_personal" ON "public"."likes" USING "btree" ("post_id", "user_id") WHERE ("company_page_id" IS NULL);


--
-- Name: web_push_subscriptions_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "web_push_subscriptions_user_id_idx" ON "public"."web_push_subscriptions" USING "btree" ("user_id");


--
-- Name: wine_imports_importador_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wine_imports_importador_idx" ON "public"."wine_imports" USING "btree" ("importador");


--
-- Name: wine_imports_marca_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wine_imports_marca_trgm_idx" ON "public"."wine_imports" USING "gin" ("to_tsvector"('"simple"'::"regconfig", COALESCE("marca_completa", ''::"text")));


--
-- Name: wine_reviews_is_official_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wine_reviews_is_official_idx" ON "public"."wine_reviews" USING "btree" ("is_official");


--
-- Name: wine_reviews_official_wine_source_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "wine_reviews_official_wine_source_unique" ON "public"."wine_reviews" USING "btree" ("wine_id", "source") WHERE ("is_official" = true);


--
-- Name: wine_reviews_reviewer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wine_reviews_reviewer_idx" ON "public"."wine_reviews" USING "btree" ("reviewer_id");


--
-- Name: wine_reviews_source_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wine_reviews_source_idx" ON "public"."wine_reviews" USING "btree" ("source");


--
-- Name: wine_reviews_wine_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wine_reviews_wine_id_idx" ON "public"."wine_reviews" USING "btree" ("wine_id");


--
-- Name: wine_reviews_wine_reviewer_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "wine_reviews_wine_reviewer_unique" ON "public"."wine_reviews" USING "btree" ("wine_id", "reviewer_id") WHERE ("reviewer_id" IS NOT NULL);


--
-- Name: wines_cor_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wines_cor_idx" ON "public"."wines" USING "btree" ("cor");


--
-- Name: wines_denominacao_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wines_denominacao_idx" ON "public"."wines" USING "btree" ("denominacao");


--
-- Name: wines_ean_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "wines_ean_unique" ON "public"."wines" USING "btree" ("ean") WHERE ("ean" IS NOT NULL);


--
-- Name: wines_identity_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "wines_identity_key" ON "public"."wines" USING "btree" ("nome", "produtor", COALESCE("safra", '-1'::integer));


--
-- Name: wines_importador_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wines_importador_idx" ON "public"."wines" USING "btree" ("importador");


--
-- Name: wines_is_admin_upload_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wines_is_admin_upload_idx" ON "public"."wines" USING "btree" ("is_admin_upload");


--
-- Name: wines_nivel_doçura_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wines_nivel_doçura_idx" ON "public"."wines" USING "btree" ("nivel_doçura");


--
-- Name: wines_nome_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wines_nome_trgm_idx" ON "public"."wines" USING "gin" ("nome" "public"."gin_trgm_ops");


--
-- Name: wines_pais_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wines_pais_idx" ON "public"."wines" USING "btree" ("pais");


--
-- Name: wines_safra_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wines_safra_idx" ON "public"."wines" USING "btree" ("safra");


--
-- Name: wines_tipo_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wines_tipo_idx" ON "public"."wines" USING "btree" ("tipo");


--
-- Name: wines_uva_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "wines_uva_idx" ON "public"."wines" USING "btree" ("uva");


--
-- Name: admin_roles admin_roles_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "admin_roles_updated_at" BEFORE UPDATE ON "public"."admin_roles" FOR EACH ROW EXECUTE FUNCTION "public"."set_admin_role_updated_at"();


--
-- Name: comment_likes comment_like_notification_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "comment_like_notification_trigger" AFTER INSERT ON "public"."comment_likes" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_comment_like"();


--
-- Name: comment_likes comment_likes_count_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "comment_likes_count_trigger" AFTER INSERT OR DELETE ON "public"."comment_likes" FOR EACH ROW EXECUTE FUNCTION "public"."update_comment_likes_count"();


--
-- Name: comments comment_notification_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "comment_notification_trigger" AFTER INSERT ON "public"."comments" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_comment"();


--
-- Name: comments comments_count_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "comments_count_trigger" AFTER INSERT OR DELETE ON "public"."comments" FOR EACH ROW EXECUTE FUNCTION "public"."update_comments_count"();


--
-- Name: company_follows company_follow_notification_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "company_follow_notification_trigger" AFTER INSERT ON "public"."company_follows" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_company_follow"();


--
-- Name: connections connection_accepted_notification_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "connection_accepted_notification_trigger" AFTER UPDATE ON "public"."connections" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_connection_accepted"();


--
-- Name: connections connections_count_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "connections_count_trigger" AFTER UPDATE ON "public"."connections" FOR EACH ROW EXECUTE FUNCTION "public"."update_connections_count"();


--
-- Name: enterprise_interest_leads enterprise_interest_leads_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "enterprise_interest_leads_set_updated_at" BEFORE UPDATE ON "public"."enterprise_interest_leads" FOR EACH ROW EXECUTE FUNCTION "public"."set_enterprise_interest_lead_updated_at"();


--
-- Name: follows follow_count_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "follow_count_trigger" AFTER INSERT OR DELETE ON "public"."follows" FOR EACH ROW EXECUTE FUNCTION "public"."update_follow_counts"();


--
-- Name: follows follow_notification_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "follow_notification_trigger" AFTER INSERT ON "public"."follows" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_follow"();


--
-- Name: groups group_owner_auto_member; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "group_owner_auto_member" AFTER INSERT ON "public"."groups" FOR EACH ROW EXECUTE FUNCTION "public"."add_group_owner_as_member"();


--
-- Name: likes like_notification_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "like_notification_trigger" AFTER INSERT ON "public"."likes" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_like"();


--
-- Name: market_brasil_imports market_ai_brasil_imports_entity_catalog_refresh; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "market_ai_brasil_imports_entity_catalog_refresh" AFTER INSERT OR DELETE OR UPDATE OF "PAIS ORIGEM", "PROVÁVEL DISTRIBUIDOR", "REGIAO", "DOC", "MARCA RELATORIO", "MARCA COMPLETA" ON "public"."market_brasil_imports" FOR EACH STATEMENT EXECUTE FUNCTION "public"."market_ai_refresh_brasil_imports_entity_catalog_trigger"();


--
-- Name: market_brasil_imports market_ai_brasil_imports_geography_catalog_refresh; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "market_ai_brasil_imports_geography_catalog_refresh" AFTER INSERT OR DELETE OR UPDATE OF "REGIAO", "DOC" ON "public"."market_brasil_imports" FOR EACH STATEMENT EXECUTE FUNCTION "public"."market_ai_refresh_brasil_imports_geography_catalog_trigger"();


--
-- Name: market_ai_messages market_ai_messages_bump_session; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "market_ai_messages_bump_session" AFTER INSERT ON "public"."market_ai_messages" FOR EACH ROW EXECUTE FUNCTION "public"."bump_market_ai_session_updated_at"();


--
-- Name: market_post_comments market_comment_notification_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "market_comment_notification_trigger" AFTER INSERT ON "public"."market_post_comments" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_market_comment"();


--
-- Name: market_post_likes market_like_notification_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "market_like_notification_trigger" AFTER INSERT ON "public"."market_post_likes" FOR EACH ROW EXECUTE FUNCTION "public"."notify_on_market_like"();


--
-- Name: profiles on_referral_grant_credits; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "on_referral_grant_credits" AFTER INSERT ON "public"."profiles" FOR EACH ROW WHEN (("new"."invited_by_id" IS NOT NULL)) EXECUTE FUNCTION "public"."grant_referral_ia_credits"();


--
-- Name: profiles profiles_privilege_escalation_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "profiles_privilege_escalation_guard" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."prevent_profile_privilege_escalation"();


--
-- Name: groups trg_auto_add_group_owner; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "trg_auto_add_group_owner" AFTER INSERT ON "public"."groups" FOR EACH ROW EXECUTE FUNCTION "public"."auto_add_group_owner"();


--
-- Name: comments trg_comment_deleted; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "trg_comment_deleted" AFTER DELETE ON "public"."comments" FOR EACH ROW EXECUTE FUNCTION "public"."_trg_decrement_post_comments"();


--
-- Name: comments trg_comment_inserted; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "trg_comment_inserted" AFTER INSERT ON "public"."comments" FOR EACH ROW EXECUTE FUNCTION "public"."_trg_increment_post_comments"();


--
-- Name: event_attendees trg_event_attendees_count; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "trg_event_attendees_count" AFTER INSERT OR DELETE ON "public"."event_attendees" FOR EACH ROW EXECUTE FUNCTION "public"."update_event_attendees_count"();


--
-- Name: opportunity_applications trg_opportunity_applications_count; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "trg_opportunity_applications_count" AFTER INSERT OR DELETE ON "public"."opportunity_applications" FOR EACH ROW EXECUTE FUNCTION "public"."update_opportunity_applications_count"();


--
-- Name: notifications trg_opportunity_interests_count; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "trg_opportunity_interests_count" AFTER INSERT OR DELETE ON "public"."notifications" FOR EACH ROW EXECUTE FUNCTION "public"."update_opportunity_interests_count"();


--
-- Name: group_members trg_sync_group_members_count; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "trg_sync_group_members_count" AFTER INSERT OR DELETE OR UPDATE OF "role" ON "public"."group_members" FOR EACH ROW EXECUTE FUNCTION "public"."sync_group_members_count"();


--
-- Name: wine_cellar wine_cellar_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "wine_cellar_updated_at" BEFORE UPDATE ON "public"."wine_cellar" FOR EACH ROW EXECUTE FUNCTION "public"."set_wine_cellar_updated_at"();


--
-- Name: admin_invite_links admin_invite_links_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."admin_invite_links"
    ADD CONSTRAINT "admin_invite_links_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;


--
-- Name: admin_invite_links admin_invite_links_owner_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."admin_invite_links"
    ADD CONSTRAINT "admin_invite_links_owner_profile_id_fkey" FOREIGN KEY ("owner_profile_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;


--
-- Name: admin_role_permissions admin_role_permissions_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."admin_role_permissions"
    ADD CONSTRAINT "admin_role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "public"."admin_roles"("id") ON DELETE CASCADE;


--
-- Name: admin_user_roles admin_user_roles_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."admin_user_roles"
    ADD CONSTRAINT "admin_user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "public"."admin_roles"("id") ON DELETE CASCADE;


--
-- Name: admin_user_roles admin_user_roles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."admin_user_roles"
    ADD CONSTRAINT "admin_user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: ai_credit_usage_log ai_credit_usage_log_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."ai_credit_usage_log"
    ADD CONSTRAINT "ai_credit_usage_log_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "public"."market_ai_sessions"("id") ON DELETE SET NULL;


--
-- Name: ai_credit_usage_log ai_credit_usage_log_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."ai_credit_usage_log"
    ADD CONSTRAINT "ai_credit_usage_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: ai_ia_credits ai_ia_credits_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."ai_ia_credits"
    ADD CONSTRAINT "ai_ia_credits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: ai_search_credits ai_search_credits_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."ai_search_credits"
    ADD CONSTRAINT "ai_search_credits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: article_views article_views_article_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."article_views"
    ADD CONSTRAINT "article_views_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE CASCADE;


--
-- Name: articles articles_company_page_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."articles"
    ADD CONSTRAINT "articles_company_page_id_fkey" FOREIGN KEY ("company_page_id") REFERENCES "public"."company_pages"("id") ON DELETE SET NULL;


--
-- Name: bi_reveal_credits bi_reveal_credits_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bi_reveal_credits"
    ADD CONSTRAINT "bi_reveal_credits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: bi_reveal_log bi_reveal_log_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bi_reveal_log"
    ADD CONSTRAINT "bi_reveal_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: bookmarks bookmarks_post_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bookmarks"
    ADD CONSTRAINT "bookmarks_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE CASCADE;


--
-- Name: bookmarks bookmarks_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bookmarks"
    ADD CONSTRAINT "bookmarks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: bug_reports bug_reports_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."bug_reports"
    ADD CONSTRAINT "bug_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;


--
-- Name: certification_requests certification_requests_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."certification_requests"
    ADD CONSTRAINT "certification_requests_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;


--
-- Name: certification_requests certification_requests_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."certification_requests"
    ADD CONSTRAINT "certification_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: comment_likes comment_likes_comment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."comment_likes"
    ADD CONSTRAINT "comment_likes_comment_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "public"."comments"("id") ON DELETE CASCADE;


--
-- Name: comment_likes comment_likes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."comment_likes"
    ADD CONSTRAINT "comment_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: comments comments_company_page_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."comments"
    ADD CONSTRAINT "comments_company_page_id_fkey" FOREIGN KEY ("company_page_id") REFERENCES "public"."company_pages"("id") ON DELETE SET NULL;


--
-- Name: comments comments_parent_comment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."comments"
    ADD CONSTRAINT "comments_parent_comment_id_fkey" FOREIGN KEY ("parent_comment_id") REFERENCES "public"."comments"("id") ON DELETE CASCADE;


--
-- Name: comments comments_post_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."comments"
    ADD CONSTRAINT "comments_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE CASCADE;


--
-- Name: comments comments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."comments"
    ADD CONSTRAINT "comments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: company_follows company_follows_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."company_follows"
    ADD CONSTRAINT "company_follows_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."company_pages"("id") ON DELETE CASCADE;


--
-- Name: company_follows company_follows_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."company_follows"
    ADD CONSTRAINT "company_follows_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: company_page_admins company_page_admins_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."company_page_admins"
    ADD CONSTRAINT "company_page_admins_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."company_pages"("id") ON DELETE CASCADE;


--
-- Name: company_page_admins company_page_admins_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."company_page_admins"
    ADD CONSTRAINT "company_page_admins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: company_pages company_pages_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."company_pages"
    ADD CONSTRAINT "company_pages_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: company_products company_products_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."company_products"
    ADD CONSTRAINT "company_products_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."company_pages"("id") ON DELETE CASCADE;


--
-- Name: connections connections_receiver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."connections"
    ADD CONSTRAINT "connections_receiver_id_fkey" FOREIGN KEY ("receiver_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: connections connections_requester_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."connections"
    ADD CONSTRAINT "connections_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: conversation_participants conversation_participants_company_page_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."conversation_participants"
    ADD CONSTRAINT "conversation_participants_company_page_id_fkey" FOREIGN KEY ("company_page_id") REFERENCES "public"."company_pages"("id") ON DELETE CASCADE;


--
-- Name: conversation_participants conversation_participants_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."conversation_participants"
    ADD CONSTRAINT "conversation_participants_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE CASCADE;


--
-- Name: conversation_participants conversation_participants_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."conversation_participants"
    ADD CONSTRAINT "conversation_participants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: conversations conversations_company_page_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."conversations"
    ADD CONSTRAINT "conversations_company_page_id_fkey" FOREIGN KEY ("company_page_id") REFERENCES "public"."company_pages"("id") ON DELETE SET NULL;


--
-- Name: credit_purchase_log credit_purchase_log_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."credit_purchase_log"
    ADD CONSTRAINT "credit_purchase_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: enterprise_interest_leads enterprise_interest_leads_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."enterprise_interest_leads"
    ADD CONSTRAINT "enterprise_interest_leads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: event_attendees event_attendees_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."event_attendees"
    ADD CONSTRAINT "event_attendees_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE CASCADE;


--
-- Name: event_attendees event_attendees_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."event_attendees"
    ADD CONSTRAINT "event_attendees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: events events_company_page_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."events"
    ADD CONSTRAINT "events_company_page_id_fkey" FOREIGN KEY ("company_page_id") REFERENCES "public"."company_pages"("id") ON DELETE SET NULL;


--
-- Name: events events_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."events"
    ADD CONSTRAINT "events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: feature_flags feature_flags_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."feature_flags"
    ADD CONSTRAINT "feature_flags_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;


--
-- Name: follows follows_follower_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."follows"
    ADD CONSTRAINT "follows_follower_id_fkey" FOREIGN KEY ("follower_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: follows follows_following_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."follows"
    ADD CONSTRAINT "follows_following_id_fkey" FOREIGN KEY ("following_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: group_members group_members_company_page_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."group_members"
    ADD CONSTRAINT "group_members_company_page_id_fkey" FOREIGN KEY ("company_page_id") REFERENCES "public"."company_pages"("id") ON DELETE CASCADE;


--
-- Name: group_members group_members_group_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."group_members"
    ADD CONSTRAINT "group_members_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE CASCADE;


--
-- Name: group_members group_members_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."group_members"
    ADD CONSTRAINT "group_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: group_message_clears group_message_clears_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."group_message_clears"
    ADD CONSTRAINT "group_message_clears_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: groups groups_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."groups"
    ADD CONSTRAINT "groups_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: knowledge_chunks knowledge_chunks_doc_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."knowledge_chunks"
    ADD CONSTRAINT "knowledge_chunks_doc_id_fkey" FOREIGN KEY ("doc_id") REFERENCES "public"."knowledge_docs"("id") ON DELETE CASCADE;


--
-- Name: knowledge_docs knowledge_docs_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."knowledge_docs"
    ADD CONSTRAINT "knowledge_docs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;


--
-- Name: knowledge_docs knowledge_docs_source_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."knowledge_docs"
    ADD CONSTRAINT "knowledge_docs_source_document_id_fkey" FOREIGN KEY ("source_document_id") REFERENCES "public"."market_ai_knowledge_documents"("id") ON DELETE CASCADE;


--
-- Name: likes likes_company_page_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."likes"
    ADD CONSTRAINT "likes_company_page_id_fkey" FOREIGN KEY ("company_page_id") REFERENCES "public"."company_pages"("id") ON DELETE SET NULL;


--
-- Name: likes likes_post_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."likes"
    ADD CONSTRAINT "likes_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE CASCADE;


--
-- Name: likes likes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."likes"
    ADD CONSTRAINT "likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: market_ai_access_grants market_ai_access_grants_granted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_access_grants"
    ADD CONSTRAINT "market_ai_access_grants_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;


--
-- Name: market_ai_access_grants market_ai_access_grants_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_access_grants"
    ADD CONSTRAINT "market_ai_access_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: market_ai_audit_findings market_ai_audit_findings_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_audit_findings"
    ADD CONSTRAINT "market_ai_audit_findings_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;


--
-- Name: market_ai_audit_findings market_ai_audit_findings_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_audit_findings"
    ADD CONSTRAINT "market_ai_audit_findings_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "public"."market_ai_sessions"("id") ON DELETE CASCADE;


--
-- Name: market_ai_brasil_imports_entity_aliases market_ai_brasil_imports_enti_dimension_canonical_normaliz_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_brasil_imports_entity_aliases"
    ADD CONSTRAINT "market_ai_brasil_imports_enti_dimension_canonical_normaliz_fkey" FOREIGN KEY ("dimension", "canonical_normalized_value") REFERENCES "public"."market_ai_brasil_imports_entity_catalog"("dimension", "normalized_value") ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: market_ai_feedback market_ai_feedback_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_feedback"
    ADD CONSTRAINT "market_ai_feedback_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "public"."market_ai_sessions"("id") ON DELETE SET NULL;


--
-- Name: market_ai_feedback market_ai_feedback_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_feedback"
    ADD CONSTRAINT "market_ai_feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: market_ai_knowledge_documents market_ai_knowledge_documents_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_knowledge_documents"
    ADD CONSTRAINT "market_ai_knowledge_documents_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE RESTRICT;


--
-- Name: market_ai_messages market_ai_messages_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_messages"
    ADD CONSTRAINT "market_ai_messages_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "public"."market_ai_sessions"("id") ON DELETE CASCADE;


--
-- Name: market_ai_missed_searches market_ai_missed_searches_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_missed_searches"
    ADD CONSTRAINT "market_ai_missed_searches_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;


--
-- Name: market_ai_sessions market_ai_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_ai_sessions"
    ADD CONSTRAINT "market_ai_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: market_comment_likes market_comment_likes_comment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_comment_likes"
    ADD CONSTRAINT "market_comment_likes_comment_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "public"."market_post_comments"("id") ON DELETE CASCADE;


--
-- Name: market_comment_likes market_comment_likes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_comment_likes"
    ADD CONSTRAINT "market_comment_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: market_post_comments market_post_comments_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_post_comments"
    ADD CONSTRAINT "market_post_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: market_post_comments market_post_comments_parent_comment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_post_comments"
    ADD CONSTRAINT "market_post_comments_parent_comment_id_fkey" FOREIGN KEY ("parent_comment_id") REFERENCES "public"."market_post_comments"("id") ON DELETE CASCADE;


--
-- Name: market_post_comments market_post_comments_post_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_post_comments"
    ADD CONSTRAINT "market_post_comments_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "public"."market_posts"("id") ON DELETE CASCADE;


--
-- Name: market_post_likes market_post_likes_post_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_post_likes"
    ADD CONSTRAINT "market_post_likes_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "public"."market_posts"("id") ON DELETE CASCADE;


--
-- Name: market_post_likes market_post_likes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_post_likes"
    ADD CONSTRAINT "market_post_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: market_post_poll_votes market_post_poll_votes_post_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_post_poll_votes"
    ADD CONSTRAINT "market_post_poll_votes_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "public"."market_posts"("id") ON DELETE CASCADE;


--
-- Name: market_post_poll_votes market_post_poll_votes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_post_poll_votes"
    ADD CONSTRAINT "market_post_poll_votes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: market_posts market_posts_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_posts"
    ADD CONSTRAINT "market_posts_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: market_posts market_posts_company_page_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."market_posts"
    ADD CONSTRAINT "market_posts_company_page_id_fkey" FOREIGN KEY ("company_page_id") REFERENCES "public"."company_pages"("id") ON DELETE SET NULL;


--
-- Name: message_reactions message_reactions_message_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."message_reactions"
    ADD CONSTRAINT "message_reactions_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE CASCADE;


--
-- Name: message_reactions message_reactions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."message_reactions"
    ADD CONSTRAINT "message_reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: messages messages_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE CASCADE;


--
-- Name: messages messages_from_company_page_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_from_company_page_id_fkey" FOREIGN KEY ("from_company_page_id") REFERENCES "public"."company_pages"("id") ON DELETE SET NULL;


--
-- Name: messages messages_reply_to_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_reply_to_id_fkey" FOREIGN KEY ("reply_to_id") REFERENCES "public"."messages"("id") ON DELETE SET NULL;


--
-- Name: messages messages_sender_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: notification_broadcasts notification_broadcasts_sent_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."notification_broadcasts"
    ADD CONSTRAINT "notification_broadcasts_sent_by_fkey" FOREIGN KEY ("sent_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;


--
-- Name: notifications notifications_actor_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_actor_company_id_fkey" FOREIGN KEY ("actor_company_id") REFERENCES "public"."company_pages"("id") ON DELETE SET NULL;


--
-- Name: notifications notifications_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;


--
-- Name: notifications notifications_comment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_comment_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "public"."comments"("id") ON DELETE SET NULL;


--
-- Name: notifications notifications_opportunity_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE CASCADE;


--
-- Name: notifications notifications_post_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE CASCADE;


--
-- Name: notifications notifications_target_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_target_company_id_fkey" FOREIGN KEY ("target_company_id") REFERENCES "public"."company_pages"("id") ON DELETE CASCADE;


--
-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: opportunities opportunities_company_page_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."opportunities"
    ADD CONSTRAINT "opportunities_company_page_id_fkey" FOREIGN KEY ("company_page_id") REFERENCES "public"."company_pages"("id") ON DELETE SET NULL;


--
-- Name: opportunities opportunities_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."opportunities"
    ADD CONSTRAINT "opportunities_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: opportunity_applications opportunity_applications_applicant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."opportunity_applications"
    ADD CONSTRAINT "opportunity_applications_applicant_id_fkey" FOREIGN KEY ("applicant_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: opportunity_applications opportunity_applications_opportunity_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."opportunity_applications"
    ADD CONSTRAINT "opportunity_applications_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE CASCADE;


--
-- Name: opportunity_saves opportunity_saves_opportunity_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."opportunity_saves"
    ADD CONSTRAINT "opportunity_saves_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE CASCADE;


--
-- Name: opportunity_saves opportunity_saves_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."opportunity_saves"
    ADD CONSTRAINT "opportunity_saves_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: partner_territories partner_territories_partner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."partner_territories"
    ADD CONSTRAINT "partner_territories_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: post_hidden post_hidden_post_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."post_hidden"
    ADD CONSTRAINT "post_hidden_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE CASCADE;


--
-- Name: post_hidden post_hidden_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."post_hidden"
    ADD CONSTRAINT "post_hidden_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: posts posts_company_page_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."posts"
    ADD CONSTRAINT "posts_company_page_id_fkey" FOREIGN KEY ("company_page_id") REFERENCES "public"."company_pages"("id") ON DELETE SET NULL;


--
-- Name: posts posts_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."posts"
    ADD CONSTRAINT "posts_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "public"."posts"("id") ON DELETE SET NULL;


--
-- Name: posts posts_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."posts"
    ADD CONSTRAINT "posts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: profile_views profile_views_profile_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."profile_views"
    ADD CONSTRAINT "profile_views_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: profile_views profile_views_viewer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."profile_views"
    ADD CONSTRAINT "profile_views_viewer_id_fkey" FOREIGN KEY ("viewer_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: profiles profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: profiles profiles_invited_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;


--
-- Name: profiles profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id");


--
-- Name: push_notification_logs push_notification_logs_sent_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."push_notification_logs"
    ADD CONSTRAINT "push_notification_logs_sent_by_fkey" FOREIGN KEY ("sent_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;


--
-- Name: push_tokens push_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."push_tokens"
    ADD CONSTRAINT "push_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: reports reports_post_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE CASCADE;


--
-- Name: reports reports_reported_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_reported_by_fkey" FOREIGN KEY ("reported_by") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: reports reports_reported_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_reported_user_id_fkey" FOREIGN KEY ("reported_user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: slides slides_presentation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."slides"
    ADD CONSTRAINT "slides_presentation_id_fkey" FOREIGN KEY ("presentation_id") REFERENCES "public"."market_presentations"("id") ON DELETE CASCADE;


--
-- Name: stories stories_company_page_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."stories"
    ADD CONSTRAINT "stories_company_page_id_fkey" FOREIGN KEY ("company_page_id") REFERENCES "public"."company_pages"("id") ON DELETE CASCADE;


--
-- Name: stories stories_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."stories"
    ADD CONSTRAINT "stories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: story_likes story_likes_story_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."story_likes"
    ADD CONSTRAINT "story_likes_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE CASCADE;


--
-- Name: story_likes story_likes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."story_likes"
    ADD CONSTRAINT "story_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: story_views story_views_story_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."story_views"
    ADD CONSTRAINT "story_views_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "public"."stories"("id") ON DELETE CASCADE;


--
-- Name: story_views story_views_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."story_views"
    ADD CONSTRAINT "story_views_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: support_messages support_messages_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."support_messages"
    ADD CONSTRAINT "support_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;


--
-- Name: user_badges user_badges_granted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."user_badges"
    ADD CONSTRAINT "user_badges_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;


--
-- Name: user_badges user_badges_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."user_badges"
    ADD CONSTRAINT "user_badges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: user_blocks user_blocks_blocked_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."user_blocks"
    ADD CONSTRAINT "user_blocks_blocked_id_fkey" FOREIGN KEY ("blocked_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: user_blocks user_blocks_blocker_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."user_blocks"
    ADD CONSTRAINT "user_blocks_blocker_id_fkey" FOREIGN KEY ("blocker_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;


--
-- Name: user_unlocked_slides user_unlocked_slides_slide_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."user_unlocked_slides"
    ADD CONSTRAINT "user_unlocked_slides_slide_id_fkey" FOREIGN KEY ("slide_id") REFERENCES "public"."slides"("id") ON DELETE CASCADE;


--
-- Name: user_unlocked_slides user_unlocked_slides_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."user_unlocked_slides"
    ADD CONSTRAINT "user_unlocked_slides_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: web_push_subscriptions web_push_subscriptions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."web_push_subscriptions"
    ADD CONSTRAINT "web_push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: wine_cellar wine_cellar_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."wine_cellar"
    ADD CONSTRAINT "wine_cellar_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;


--
-- Name: wine_reviews wine_reviews_reviewer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."wine_reviews"
    ADD CONSTRAINT "wine_reviews_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;


--
-- Name: wine_reviews wine_reviews_wine_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY "public"."wine_reviews"
    ADD CONSTRAINT "wine_reviews_wine_id_fkey" FOREIGN KEY ("wine_id") REFERENCES "public"."wines"("id") ON DELETE CASCADE;


--
-- Name: admin_invite_links Admin invite links: admins delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin invite links: admins delete" ON "public"."admin_invite_links" FOR DELETE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: admin_invite_links Admin invite links: admins insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin invite links: admins insert" ON "public"."admin_invite_links" FOR INSERT TO "authenticated" WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: admin_invite_links Admin invite links: admins read all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admin invite links: admins read all" ON "public"."admin_invite_links" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: bug_reports Admins can read all bug reports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can read all bug reports" ON "public"."bug_reports" FOR SELECT TO "authenticated" USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: support_messages Admins can read all support messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can read all support messages" ON "public"."support_messages" FOR SELECT TO "authenticated" USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: market_overview Admins can upsert market_overview; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can upsert market_overview" ON "public"."market_overview" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: opportunity_applications App delete self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "App delete self" ON "public"."opportunity_applications" FOR DELETE TO "authenticated" USING (("auth"."uid"() = "applicant_id"));


--
-- Name: opportunity_applications App insert self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "App insert self" ON "public"."opportunity_applications" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "applicant_id"));


--
-- Name: opportunity_applications App select self or creator; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "App select self or creator" ON "public"."opportunity_applications" FOR SELECT TO "authenticated" USING ((("auth"."uid"() = "applicant_id") OR ("auth"."uid"() = ( SELECT "opportunities"."created_by"
   FROM "public"."opportunities"
  WHERE ("opportunities"."id" = "opportunity_applications"."opportunity_id"))) OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: event_attendees Attendees public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Attendees public read" ON "public"."event_attendees" FOR SELECT USING (true);


--
-- Name: event_attendees Attendees self delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Attendees self delete" ON "public"."event_attendees" FOR DELETE TO "authenticated" USING (("auth"."uid"() = "user_id"));


--
-- Name: event_attendees Attendees self insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Attendees self insert" ON "public"."event_attendees" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: event_attendees Attendees self update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Attendees self update" ON "public"."event_attendees" FOR UPDATE TO "authenticated" USING (("auth"."uid"() = "user_id"));


--
-- Name: wine_imports Authenticated users can read wine_imports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can read wine_imports" ON "public"."wine_imports" FOR SELECT TO "authenticated" USING (true);


--
-- Name: opportunity_applications Creator reads applications; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Creator reads applications" ON "public"."opportunity_applications" FOR SELECT TO "authenticated" USING ((("auth"."uid"() = "applicant_id") OR (EXISTS ( SELECT 1
   FROM "public"."opportunities" "o"
  WHERE (("o"."id" = "opportunity_applications"."opportunity_id") AND ("o"."created_by" = "auth"."uid"()))))));


--
-- Name: opportunities Creator update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Creator update" ON "public"."opportunities" FOR UPDATE TO "authenticated" USING (("auth"."uid"() = "created_by")) WITH CHECK (("auth"."uid"() = "created_by"));


--
-- Name: EXP_ARGENTINA; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."EXP_ARGENTINA" ENABLE ROW LEVEL SECURITY;

--
-- Name: EXP_BRASIL; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."EXP_BRASIL" ENABLE ROW LEVEL SECURITY;

--
-- Name: EXP_CHILE; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."EXP_CHILE" ENABLE ROW LEVEL SECURITY;

--
-- Name: EXP_URUGUAI; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."EXP_URUGUAI" ENABLE ROW LEVEL SECURITY;

--
-- Name: opportunities Empresa only insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Empresa only insert" ON "public"."opportunities" FOR INSERT TO "authenticated" WITH CHECK ((("auth"."uid"() = "created_by") AND (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."profile_type" = 'empresa'::"text"))))));


--
-- Name: bi_exportadores Enable read access for all users; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Enable read access for all users" ON "public"."bi_exportadores" FOR SELECT USING (true);


--
-- Name: bi_importadores Enable read access for all users; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Enable read access for all users" ON "public"."bi_importadores" FOR SELECT USING (true);


--
-- Name: bi_produtores Enable read access for all users; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Enable read access for all users" ON "public"."bi_produtores" FOR SELECT USING (true);


--
-- Name: crash_reports Enable read access for all users; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Enable read access for all users" ON "public"."crash_reports" FOR SELECT USING (true);


--
-- Name: events Events auth insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Events auth insert" ON "public"."events" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: events Events owner or admin delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Events owner or admin delete" ON "public"."events" FOR DELETE TO "authenticated" USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: events Events owner update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Events owner update" ON "public"."events" FOR UPDATE TO "authenticated" USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: events Events public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Events public read" ON "public"."events" FOR SELECT USING ((("is_active" = true) AND (("visibility" = 'publico'::"text") OR ("auth"."uid"() = "user_id"))));


--
-- Name: IMP_COLOMBIA; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."IMP_COLOMBIA" ENABLE ROW LEVEL SECURITY;

--
-- Name: IMP_EQUADOR; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."IMP_EQUADOR" ENABLE ROW LEVEL SECURITY;

--
-- Name: IMP_MEXICO; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."IMP_MEXICO" ENABLE ROW LEVEL SECURITY;

--
-- Name: IMP_PANAMA; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."IMP_PANAMA" ENABLE ROW LEVEL SECURITY;

--
-- Name: IMP_PERU; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."IMP_PERU" ENABLE ROW LEVEL SECURITY;

--
-- Name: IMP_REPDOMINICANA; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."IMP_REPDOMINICANA" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_ai_missed_searches No direct user access to missed_searches; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "No direct user access to missed_searches" ON "public"."market_ai_missed_searches" TO "authenticated" USING (false) WITH CHECK (false);


--
-- Name: opportunities Opp delete owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Opp delete owner" ON "public"."opportunities" FOR DELETE TO "authenticated" USING ((("auth"."uid"() = "created_by") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: opportunities Opp insert auth; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Opp insert auth" ON "public"."opportunities" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "created_by"));


--
-- Name: opportunities Opp select public; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Opp select public" ON "public"."opportunities" FOR SELECT USING (("is_active" = true));


--
-- Name: opportunities Opp update owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Opp update owner" ON "public"."opportunities" FOR UPDATE TO "authenticated" USING ((("auth"."uid"() = "created_by") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: conversation_participants Participants can delete own row; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Participants can delete own row" ON "public"."conversation_participants" FOR DELETE TO "authenticated" USING (("user_id" = "auth"."uid"()));


--
-- Name: conversation_participants Participants can update own row; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Participants can update own row" ON "public"."conversation_participants" FOR UPDATE TO "authenticated" USING (("user_id" = "auth"."uid"())) WITH CHECK (("user_id" = "auth"."uid"()));


--
-- Name: messages Permitir envio de mensagens para usuarios logados; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Permitir envio de mensagens para usuarios logados" ON "public"."messages" FOR INSERT WITH CHECK (("auth"."uid"() IS NOT NULL));


--
-- Name: credit_packages Public can read active credit packages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public can read active credit packages" ON "public"."credit_packages" FOR SELECT USING (("active" = true));


--
-- Name: ai_ia_credits Service role full access on ai_ia_credits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role full access on ai_ia_credits" ON "public"."ai_ia_credits" TO "service_role" USING (true) WITH CHECK (true);


--
-- Name: ai_search_credits Service role full access on ai_search_credits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role full access on ai_search_credits" ON "public"."ai_search_credits" TO "service_role" USING (true) WITH CHECK (true);


--
-- Name: market_ai_messages Service role full access on market_ai_messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role full access on market_ai_messages" ON "public"."market_ai_messages" TO "service_role" USING (true) WITH CHECK (true);


--
-- Name: market_ai_missed_searches Service role full access on market_ai_missed_searches; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role full access on market_ai_missed_searches" ON "public"."market_ai_missed_searches" TO "service_role" USING (true) WITH CHECK (true);


--
-- Name: market_ai_sessions Service role full access on market_ai_sessions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role full access on market_ai_sessions" ON "public"."market_ai_sessions" TO "service_role" USING (true) WITH CHECK (true);


--
-- Name: wine_imports Service role full access on wine_imports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Service role full access on wine_imports" ON "public"."wine_imports" TO "service_role" USING (true) WITH CHECK (true);


--
-- Name: bug_reports Users can insert their own bug reports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert their own bug reports" ON "public"."bug_reports" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: support_messages Users can insert their own support messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert their own support messages" ON "public"."support_messages" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: market_ai_sessions Users can manage own sessions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage own sessions" ON "public"."market_ai_sessions" USING (("auth"."uid"() = "user_id"));


--
-- Name: ai_search_credits Users can read own credits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own credits" ON "public"."ai_search_credits" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));


--
-- Name: ai_ia_credits Users can read own ia_credits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own ia_credits" ON "public"."ai_ia_credits" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));


--
-- Name: market_ai_messages Users can read own session messages; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can read own session messages" ON "public"."market_ai_messages" FOR SELECT USING (("session_id" IN ( SELECT "market_ai_sessions"."id"
   FROM "public"."market_ai_sessions"
  WHERE ("market_ai_sessions"."user_id" = "auth"."uid"()))));


--
-- Name: ai_ia_credits Users can view own ia credits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own ia credits" ON "public"."ai_ia_credits" FOR SELECT USING (("auth"."uid"() = "user_id"));


--
-- Name: admin_invite_links; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."admin_invite_links" ENABLE ROW LEVEL SECURITY;

--
-- Name: admin_role_permissions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."admin_role_permissions" ENABLE ROW LEVEL SECURITY;

--
-- Name: admin_role_permissions admin_role_permissions_super_admin_only; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admin_role_permissions_super_admin_only" ON "public"."admin_role_permissions" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: admin_roles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."admin_roles" ENABLE ROW LEVEL SECURITY;

--
-- Name: admin_roles admin_roles_super_admin_only; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admin_roles_super_admin_only" ON "public"."admin_roles" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: admin_user_roles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."admin_user_roles" ENABLE ROW LEVEL SECURITY;

--
-- Name: admin_user_roles admin_user_roles_super_admin_only; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admin_user_roles_super_admin_only" ON "public"."admin_user_roles" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: user_badges admins_delete_badges; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admins_delete_badges" ON "public"."user_badges" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: user_badges admins_insert_badges; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admins_insert_badges" ON "public"."user_badges" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: user_badges admins_read_all_badges; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admins_read_all_badges" ON "public"."user_badges" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: ai_credit_usage_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."ai_credit_usage_log" ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_credit_usage_log ai_credit_usage_log_no_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "ai_credit_usage_log_no_access" ON "public"."ai_credit_usage_log" USING (false) WITH CHECK (false);


--
-- Name: ai_ia_credits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."ai_ia_credits" ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_search_credits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."ai_search_credits" ENABLE ROW LEVEL SECURITY;

--
-- Name: article_views; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."article_views" ENABLE ROW LEVEL SECURITY;

--
-- Name: articles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."articles" ENABLE ROW LEVEL SECURITY;

--
-- Name: articles articles_read_published; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "articles_read_published" ON "public"."articles" FOR SELECT TO "authenticated" USING (("published_at" IS NOT NULL));


--
-- Name: bi_exportadores_financeiro b1_exportadores_financeiro_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "b1_exportadores_financeiro_select" ON "public"."bi_exportadores_financeiro" FOR SELECT TO "authenticated" USING (true);


--
-- Name: bi_exportadores b1_exportadores_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "b1_exportadores_select" ON "public"."bi_exportadores" FOR SELECT TO "authenticated" USING (true);


--
-- Name: bi_importadores b1_importadores_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "b1_importadores_select" ON "public"."bi_importadores" FOR SELECT TO "authenticated" USING (true);


--
-- Name: bi_produtores b1_produtores_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "b1_produtores_select" ON "public"."bi_produtores" FOR SELECT TO "authenticated" USING (true);


--
-- Name: bi_exportadores; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."bi_exportadores" ENABLE ROW LEVEL SECURITY;

--
-- Name: bi_exportadores_financeiro; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."bi_exportadores_financeiro" ENABLE ROW LEVEL SECURITY;

--
-- Name: bi_exportadores_financeiro bi_exportadores_financeiro_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "bi_exportadores_financeiro_select" ON "public"."bi_exportadores_financeiro" FOR SELECT TO "authenticated" USING (true);


--
-- Name: bi_exportadores bi_exportadores_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "bi_exportadores_select" ON "public"."bi_exportadores" FOR SELECT TO "authenticated" USING (true);


--
-- Name: bi_importadores; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."bi_importadores" ENABLE ROW LEVEL SECURITY;

--
-- Name: bi_importadores bi_importadores_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "bi_importadores_select" ON "public"."bi_importadores" FOR SELECT TO "authenticated" USING (true);


--
-- Name: bi_produtores; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."bi_produtores" ENABLE ROW LEVEL SECURITY;

--
-- Name: bi_produtores bi_produtores_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "bi_produtores_select" ON "public"."bi_produtores" FOR SELECT TO "authenticated" USING (true);


--
-- Name: bi_reveal_credits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."bi_reveal_credits" ENABLE ROW LEVEL SECURITY;

--
-- Name: bi_reveal_credits bi_reveal_credits_read_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "bi_reveal_credits_read_own" ON "public"."bi_reveal_credits" FOR SELECT USING (("auth"."uid"() = "user_id"));


--
-- Name: bi_reveal_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."bi_reveal_log" ENABLE ROW LEVEL SECURITY;

--
-- Name: bi_reveal_log bi_reveal_log_read_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "bi_reveal_log_read_own" ON "public"."bi_reveal_log" FOR SELECT USING (("auth"."uid"() = "user_id"));


--
-- Name: bookmarks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."bookmarks" ENABLE ROW LEVEL SECURITY;

--
-- Name: bookmarks bookmarks_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "bookmarks_delete" ON "public"."bookmarks" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: bookmarks bookmarks_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "bookmarks_insert" ON "public"."bookmarks" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: bookmarks bookmarks_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "bookmarks_select" ON "public"."bookmarks" FOR SELECT USING (("auth"."uid"() = "user_id"));


--
-- Name: bug_reports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."bug_reports" ENABLE ROW LEVEL SECURITY;

--
-- Name: campaign_visits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."campaign_visits" ENABLE ROW LEVEL SECURITY;

--
-- Name: certification_requests cert_requests_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cert_requests_insert" ON "public"."certification_requests" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: certification_requests cert_requests_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cert_requests_select_own" ON "public"."certification_requests" FOR SELECT USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: certification_requests cert_requests_update_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cert_requests_update_admin" ON "public"."certification_requests" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: certification_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."certification_requests" ENABLE ROW LEVEL SECURITY;

--
-- Name: comment_likes cl_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cl_delete" ON "public"."comment_likes" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: comment_likes cl_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cl_insert" ON "public"."comment_likes" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: comment_likes cl_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cl_select" ON "public"."comment_likes" FOR SELECT USING (true);


--
-- Name: comment_likes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."comment_likes" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_comment_likes comment_likes_auth_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "comment_likes_auth_delete" ON "public"."market_comment_likes" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: market_comment_likes comment_likes_auth_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "comment_likes_auth_insert" ON "public"."market_comment_likes" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: comment_likes comment_likes_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "comment_likes_delete" ON "public"."comment_likes" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: comment_likes comment_likes_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "comment_likes_insert" ON "public"."comment_likes" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: market_comment_likes comment_likes_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "comment_likes_public_read" ON "public"."market_comment_likes" FOR SELECT USING (true);


--
-- Name: comment_likes comment_likes_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "comment_likes_select" ON "public"."comment_likes" FOR SELECT USING (true);


--
-- Name: comments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."comments" ENABLE ROW LEVEL SECURITY;

--
-- Name: comments comments_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "comments_delete" ON "public"."comments" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: comments comments_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "comments_insert" ON "public"."comments" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: comments comments_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "comments_select" ON "public"."comments" FOR SELECT USING (true);


--
-- Name: company_follows; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."company_follows" ENABLE ROW LEVEL SECURITY;

--
-- Name: company_follows company_follows_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "company_follows_delete" ON "public"."company_follows" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: company_follows company_follows_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "company_follows_insert" ON "public"."company_follows" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: company_follows company_follows_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "company_follows_select" ON "public"."company_follows" FOR SELECT USING (true);


--
-- Name: company_page_admins; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."company_page_admins" ENABLE ROW LEVEL SECURITY;

--
-- Name: company_pages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."company_pages" ENABLE ROW LEVEL SECURITY;

--
-- Name: company_products; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."company_products" ENABLE ROW LEVEL SECURITY;

--
-- Name: company_products company_products_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "company_products_delete" ON "public"."company_products" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."company_pages"
  WHERE (("company_pages"."id" = "company_products"."company_id") AND ("company_pages"."owner_id" = "auth"."uid"())))));


--
-- Name: company_products company_products_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "company_products_insert" ON "public"."company_products" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."company_pages"
  WHERE (("company_pages"."id" = "company_products"."company_id") AND ("company_pages"."owner_id" = "auth"."uid"())))));


--
-- Name: company_products company_products_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "company_products_select" ON "public"."company_products" FOR SELECT USING (true);


--
-- Name: company_products company_products_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "company_products_update" ON "public"."company_products" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."company_pages"
  WHERE (("company_pages"."id" = "company_products"."company_id") AND ("company_pages"."owner_id" = "auth"."uid"())))));


--
-- Name: connections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."connections" ENABLE ROW LEVEL SECURITY;

--
-- Name: connections connections_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "connections_delete" ON "public"."connections" FOR DELETE USING ((("auth"."uid"() = "requester_id") OR ("auth"."uid"() = "receiver_id")));


--
-- Name: connections connections_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "connections_insert" ON "public"."connections" FOR INSERT WITH CHECK (("auth"."uid"() = "requester_id"));


--
-- Name: connections connections_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "connections_select" ON "public"."connections" FOR SELECT USING ((("auth"."uid"() = "requester_id") OR ("auth"."uid"() = "receiver_id") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: connections connections_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "connections_update" ON "public"."connections" FOR UPDATE USING ((("auth"."uid"() = "receiver_id") OR ("auth"."uid"() = "requester_id")));


--
-- Name: conversation_participants; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."conversation_participants" ENABLE ROW LEVEL SECURITY;

--
-- Name: conversations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."conversations" ENABLE ROW LEVEL SECURITY;

--
-- Name: conversations convos_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "convos_insert" ON "public"."conversations" FOR INSERT WITH CHECK (("auth"."uid"() IS NOT NULL));


--
-- Name: conversations convos_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "convos_select" ON "public"."conversations" FOR SELECT USING ("public"."is_conversation_participant"("id", "auth"."uid"()));


--
-- Name: company_products cp_all_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cp_all_delete" ON "public"."company_products" FOR DELETE USING (("auth"."uid"() IS NOT NULL));


--
-- Name: company_products cp_all_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cp_all_insert" ON "public"."company_products" FOR INSERT WITH CHECK (("auth"."uid"() IS NOT NULL));


--
-- Name: company_products cp_all_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cp_all_select" ON "public"."company_products" FOR SELECT USING (true);


--
-- Name: company_products cp_all_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cp_all_update" ON "public"."company_products" FOR UPDATE USING (("auth"."uid"() IS NOT NULL)) WITH CHECK (("auth"."uid"() IS NOT NULL));


--
-- Name: company_pages cp_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cp_delete" ON "public"."company_pages" FOR DELETE USING (("auth"."uid"() = "owner_id"));


--
-- Name: conversation_participants cp_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cp_delete" ON "public"."conversation_participants" FOR DELETE USING (("user_id" = "auth"."uid"()));


--
-- Name: company_pages cp_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cp_insert" ON "public"."company_pages" FOR INSERT WITH CHECK (("auth"."uid"() = "owner_id"));


--
-- Name: conversation_participants cp_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cp_insert" ON "public"."conversation_participants" FOR INSERT WITH CHECK (("user_id" = "auth"."uid"()));


--
-- Name: company_pages cp_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cp_select" ON "public"."company_pages" FOR SELECT USING (true);


--
-- Name: conversation_participants cp_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cp_select" ON "public"."conversation_participants" FOR SELECT USING (("user_id" = "auth"."uid"()));


--
-- Name: company_pages cp_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cp_update" ON "public"."company_pages" FOR UPDATE USING ((("auth"."uid"() = "owner_id") OR (EXISTS ( SELECT 1
   FROM "public"."company_page_admins"
  WHERE (("company_page_admins"."company_id" = "company_pages"."id") AND ("company_page_admins"."user_id" = "auth"."uid"()) AND ("company_page_admins"."role" = 'editor'::"text"))))));


--
-- Name: company_page_admins cpa_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cpa_delete" ON "public"."company_page_admins" FOR DELETE USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."company_pages" "p"
  WHERE (("p"."id" = "company_page_admins"."company_id") AND ("p"."owner_id" = "auth"."uid"())))) OR "public"."is_company_page_admin"("company_id")));


--
-- Name: company_page_admins cpa_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cpa_insert" ON "public"."company_page_admins" FOR INSERT WITH CHECK (((EXISTS ( SELECT 1
   FROM "public"."company_pages" "p"
  WHERE (("p"."id" = "company_page_admins"."company_id") AND ("p"."owner_id" = "auth"."uid"())))) OR "public"."is_company_page_admin"("company_id")));


--
-- Name: company_page_admins cpa_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cpa_select" ON "public"."company_page_admins" FOR SELECT USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."company_pages" "p"
  WHERE (("p"."id" = "company_page_admins"."company_id") AND ("p"."owner_id" = "auth"."uid"())))) OR "public"."is_company_page_admin"("company_id")));


--
-- Name: company_page_admins cpa_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cpa_update" ON "public"."company_page_admins" FOR UPDATE USING (((EXISTS ( SELECT 1
   FROM "public"."company_pages" "p"
  WHERE (("p"."id" = "company_page_admins"."company_id") AND ("p"."owner_id" = "auth"."uid"())))) OR "public"."is_company_page_admin"("company_id")));


--
-- Name: crash_reports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."crash_reports" ENABLE ROW LEVEL SECURITY;

--
-- Name: crash_reports crash_reports_no_direct_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "crash_reports_no_direct_access" ON "public"."crash_reports" TO "authenticated", "anon" USING (false) WITH CHECK (false);


--
-- Name: credit_packages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."credit_packages" ENABLE ROW LEVEL SECURITY;

--
-- Name: credit_purchase_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."credit_purchase_log" ENABLE ROW LEVEL SECURITY;

--
-- Name: enterprise_interest_leads; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."enterprise_interest_leads" ENABLE ROW LEVEL SECURITY;

--
-- Name: event_registrations er_no_direct_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "er_no_direct_access" ON "public"."event_registrations" TO "authenticated", "anon" USING (false) WITH CHECK (false);


--
-- Name: event_attendees; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."event_attendees" ENABLE ROW LEVEL SECURITY;

--
-- Name: event_attendees event_attendees_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "event_attendees_delete" ON "public"."event_attendees" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: event_attendees event_attendees_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "event_attendees_insert" ON "public"."event_attendees" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: event_attendees event_attendees_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "event_attendees_select" ON "public"."event_attendees" FOR SELECT USING (true);


--
-- Name: event_attendees event_attendees_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "event_attendees_update" ON "public"."event_attendees" FOR UPDATE USING (("auth"."uid"() = "user_id"));


--
-- Name: event_registrations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."event_registrations" ENABLE ROW LEVEL SECURITY;

--
-- Name: events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."events" ENABLE ROW LEVEL SECURITY;

--
-- Name: events events_admin_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "events_admin_select" ON "public"."events" FOR SELECT USING (((("is_active" = true) AND (("visibility" = 'publico'::"text") OR ("auth"."uid"() = "user_id"))) OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: feature_flags; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."feature_flags" ENABLE ROW LEVEL SECURITY;

--
-- Name: feature_flags ff_delete_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "ff_delete_admin" ON "public"."feature_flags" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: feature_flags ff_insert_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "ff_insert_admin" ON "public"."feature_flags" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: feature_flags ff_select_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "ff_select_all" ON "public"."feature_flags" FOR SELECT USING (true);


--
-- Name: feature_flags ff_update_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "ff_update_admin" ON "public"."feature_flags" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: follows; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."follows" ENABLE ROW LEVEL SECURITY;

--
-- Name: follows follows_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "follows_delete" ON "public"."follows" FOR DELETE USING (("auth"."uid"() = "follower_id"));


--
-- Name: follows follows_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "follows_insert" ON "public"."follows" FOR INSERT WITH CHECK (("auth"."uid"() = "follower_id"));


--
-- Name: follows follows_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "follows_select" ON "public"."follows" FOR SELECT USING (true);


--
-- Name: follows follows_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "follows_update" ON "public"."follows" FOR UPDATE USING (("auth"."uid"() = "follower_id"));


--
-- Name: group_members gm_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "gm_delete" ON "public"."group_members" FOR DELETE USING (("user_id" = "auth"."uid"()));


--
-- Name: group_members gm_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "gm_insert" ON "public"."group_members" FOR INSERT WITH CHECK (("auth"."uid"() IS NOT NULL));


--
-- Name: group_members gm_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "gm_select" ON "public"."group_members" FOR SELECT USING (true);


--
-- Name: group_members gm_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "gm_update" ON "public"."group_members" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."group_members" "gm2"
  WHERE (("gm2"."group_id" = "group_members"."group_id") AND ("gm2"."user_id" = "auth"."uid"()) AND ("gm2"."role" = 'owner'::"text")))));


--
-- Name: group_message_clears gmc_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "gmc_select" ON "public"."group_message_clears" FOR SELECT USING (("auth"."uid"() = "user_id"));


--
-- Name: group_message_clears gmc_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "gmc_update" ON "public"."group_message_clears" FOR UPDATE USING (("auth"."uid"() = "user_id"));


--
-- Name: group_message_clears gmc_upsert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "gmc_upsert" ON "public"."group_message_clears" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: group_members; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."group_members" ENABLE ROW LEVEL SECURITY;

--
-- Name: group_members group_members_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "group_members_delete" ON "public"."group_members" FOR DELETE USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."groups"
  WHERE (("groups"."id" = "group_members"."group_id") AND ("groups"."owner_id" = "auth"."uid"()))))));


--
-- Name: group_members group_members_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "group_members_insert" ON "public"."group_members" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: group_members group_members_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "group_members_select" ON "public"."group_members" FOR SELECT USING (true);


--
-- Name: group_message_clears; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."group_message_clears" ENABLE ROW LEVEL SECURITY;

--
-- Name: group_mutes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."group_mutes" ENABLE ROW LEVEL SECURITY;

--
-- Name: group_mutes group_mutes: delete own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "group_mutes: delete own" ON "public"."group_mutes" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: group_mutes group_mutes: insert own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "group_mutes: insert own" ON "public"."group_mutes" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: group_mutes group_mutes: select own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "group_mutes: select own" ON "public"."group_mutes" FOR SELECT USING (("auth"."uid"() = "user_id"));


--
-- Name: groups; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."groups" ENABLE ROW LEVEL SECURITY;

--
-- Name: groups groups_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "groups_delete" ON "public"."groups" FOR DELETE USING (("auth"."uid"() = "owner_id"));


--
-- Name: groups groups_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "groups_insert" ON "public"."groups" FOR INSERT WITH CHECK (("auth"."uid"() IS NOT NULL));


--
-- Name: groups groups_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "groups_select" ON "public"."groups" FOR SELECT USING (true);


--
-- Name: groups groups_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "groups_update" ON "public"."groups" FOR UPDATE USING (("auth"."uid"() = "owner_id"));


--
-- Name: knowledge_chunks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."knowledge_chunks" ENABLE ROW LEVEL SECURITY;

--
-- Name: knowledge_docs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."knowledge_docs" ENABLE ROW LEVEL SECURITY;

--
-- Name: likes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."likes" ENABLE ROW LEVEL SECURITY;

--
-- Name: likes likes_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "likes_delete" ON "public"."likes" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: likes likes_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "likes_insert" ON "public"."likes" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: likes likes_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "likes_select" ON "public"."likes" FOR SELECT USING (true);


--
-- Name: market_ai_access_grants; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_ai_access_grants" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_ai_audit_findings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_ai_audit_findings" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_ai_brasil_imports_entity_aliases; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_ai_brasil_imports_entity_aliases" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_ai_brasil_imports_entity_catalog; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_ai_brasil_imports_entity_catalog" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_ai_brasil_imports_geography_catalog; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_ai_brasil_imports_geography_catalog" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_ai_feedback; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_ai_feedback" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_ai_feedback market_ai_feedback_no_access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "market_ai_feedback_no_access" ON "public"."market_ai_feedback" USING (false) WITH CHECK (false);


--
-- Name: market_ai_knowledge_documents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_ai_knowledge_documents" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_ai_messages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_ai_messages" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_ai_missed_searches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_ai_missed_searches" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_ai_sessions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_ai_sessions" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_brasil_imports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_brasil_imports" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_brasil_imports_backup_202606; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_brasil_imports_backup_202606" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_brasil_imports_candidate_202606; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_brasil_imports_candidate_202606" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_brasil_imports_staging_202606; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_brasil_imports_staging_202606" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_brasil_retail; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_brasil_retail" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_comment_likes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_comment_likes" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_global; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_global" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_overview; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_overview" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_permissions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_permissions" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_post_comments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_post_comments" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_post_comments market_post_comments_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "market_post_comments_insert" ON "public"."market_post_comments" FOR INSERT WITH CHECK ((("auth"."uid"() IS NOT NULL) AND ("author_id" = "auth"."uid"())));


--
-- Name: market_post_comments market_post_comments_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "market_post_comments_select" ON "public"."market_post_comments" FOR SELECT USING (true);


--
-- Name: market_post_likes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_post_likes" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_post_likes market_post_likes_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "market_post_likes_delete" ON "public"."market_post_likes" FOR DELETE USING (("user_id" = "auth"."uid"()));


--
-- Name: market_post_likes market_post_likes_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "market_post_likes_insert" ON "public"."market_post_likes" FOR INSERT WITH CHECK ((("auth"."uid"() IS NOT NULL) AND ("user_id" = "auth"."uid"())));


--
-- Name: market_post_likes market_post_likes_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "market_post_likes_select" ON "public"."market_post_likes" FOR SELECT USING (true);


--
-- Name: market_post_poll_votes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_post_poll_votes" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_posts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_posts" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_posts market_posts_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "market_posts_delete" ON "public"."market_posts" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."user_id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: market_posts market_posts_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "market_posts_insert" ON "public"."market_posts" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."user_id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: market_posts market_posts_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "market_posts_select" ON "public"."market_posts" FOR SELECT USING (true);


--
-- Name: market_posts market_posts_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "market_posts_update" ON "public"."market_posts" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."user_id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: market_presentations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."market_presentations" ENABLE ROW LEVEL SECURITY;

--
-- Name: market_comment_likes mcl_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mcl_delete" ON "public"."market_comment_likes" FOR DELETE TO "authenticated" USING (("auth"."uid"() = "user_id"));


--
-- Name: market_comment_likes mcl_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mcl_insert" ON "public"."market_comment_likes" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: market_comment_likes mcl_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mcl_select" ON "public"."market_comment_likes" FOR SELECT TO "authenticated" USING (true);


--
-- Name: message_reactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."message_reactions" ENABLE ROW LEVEL SECURITY;

--
-- Name: messages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."messages" ENABLE ROW LEVEL SECURITY;

--
-- Name: messages messages_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "messages_delete" ON "public"."messages" FOR DELETE USING (("sender_id" = "auth"."uid"()));


--
-- Name: messages messages_delete_group_owner; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "messages_delete_group_owner" ON "public"."messages" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM ("public"."groups" "g"
     JOIN "public"."conversations" "c" ON ((("c"."id" = "g"."id") AND ("c"."is_group" = true))))
  WHERE (("g"."id" = "messages"."conversation_id") AND ("g"."owner_id" = "auth"."uid"())))));


--
-- Name: messages messages_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "messages_delete_own" ON "public"."messages" FOR DELETE USING (("auth"."uid"() = "sender_id"));


--
-- Name: messages messages_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "messages_insert" ON "public"."messages" FOR INSERT WITH CHECK ((("sender_id" = "auth"."uid"()) AND "public"."is_conversation_participant"("conversation_id", "auth"."uid"())));


--
-- Name: messages messages_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "messages_select" ON "public"."messages" FOR SELECT USING ("public"."is_conversation_participant"("conversation_id", "auth"."uid"()));


--
-- Name: messages messages_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "messages_update" ON "public"."messages" FOR UPDATE USING (("auth"."uid"() = "sender_id"));


--
-- Name: market_overview mo_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mo_select" ON "public"."market_overview" FOR SELECT USING (true);


--
-- Name: market_permissions mp_admin_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mp_admin_all" ON "public"."market_permissions" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: market_posts mp_delete_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mp_delete_admin" ON "public"."market_posts" FOR DELETE TO "authenticated" USING ((("auth"."uid"() = "author_id") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: market_posts mp_insert_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mp_insert_admin" ON "public"."market_posts" FOR INSERT TO "authenticated" WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: market_permissions mp_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mp_public_read" ON "public"."market_permissions" FOR SELECT USING (true);


--
-- Name: market_posts mp_select_auth; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mp_select_auth" ON "public"."market_posts" FOR SELECT TO "authenticated" USING (true);


--
-- Name: market_posts mp_update_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mp_update_admin" ON "public"."market_posts" FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: market_post_comments mpc_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mpc_delete" ON "public"."market_post_comments" FOR DELETE TO "authenticated" USING ((("auth"."uid"() = "author_id") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: market_post_comments mpc_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mpc_insert" ON "public"."market_post_comments" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "author_id"));


--
-- Name: market_post_comments mpc_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mpc_select" ON "public"."market_post_comments" FOR SELECT TO "authenticated" USING (true);


--
-- Name: market_post_comments mpc_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mpc_update" ON "public"."market_post_comments" FOR UPDATE TO "authenticated" USING (("auth"."uid"() = "author_id"));


--
-- Name: market_post_likes mpl_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mpl_delete" ON "public"."market_post_likes" FOR DELETE TO "authenticated" USING (("auth"."uid"() = "user_id"));


--
-- Name: market_post_likes mpl_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mpl_insert" ON "public"."market_post_likes" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: market_post_likes mpl_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mpl_select" ON "public"."market_post_likes" FOR SELECT TO "authenticated" USING (true);


--
-- Name: market_post_likes mpl_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "mpl_update" ON "public"."market_post_likes" FOR UPDATE TO "authenticated" USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: messages msg_sender_can_soft_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "msg_sender_can_soft_delete" ON "public"."messages" FOR UPDATE USING (("auth"."uid"() = "sender_id")) WITH CHECK (("auth"."uid"() = "sender_id"));


--
-- Name: notification_broadcasts nb_delete_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "nb_delete_admin" ON "public"."notification_broadcasts" FOR DELETE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: notification_broadcasts nb_insert_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "nb_insert_admin" ON "public"."notification_broadcasts" FOR INSERT TO "authenticated" WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: notification_broadcasts nb_select_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "nb_select_admin" ON "public"."notification_broadcasts" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: notifications notif_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "notif_insert" ON "public"."notifications" FOR INSERT WITH CHECK (("auth"."uid"() IS NOT NULL));


--
-- Name: notifications notif_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "notif_select" ON "public"."notifications" FOR SELECT USING (("auth"."uid"() = "user_id"));


--
-- Name: notifications notif_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "notif_update" ON "public"."notifications" FOR UPDATE USING (("auth"."uid"() = "user_id"));


--
-- Name: notification_broadcasts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."notification_broadcasts" ENABLE ROW LEVEL SECURITY;

--
-- Name: notifications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;

--
-- Name: opportunities; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."opportunities" ENABLE ROW LEVEL SECURITY;

--
-- Name: opportunities opportunities_admin_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "opportunities_admin_select" ON "public"."opportunities" FOR SELECT USING ((("is_active" = true) OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: opportunities opportunities_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "opportunities_update" ON "public"."opportunities" FOR UPDATE USING ((("auth"."uid"() = "created_by") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))))) WITH CHECK ((("auth"."uid"() = "created_by") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: opportunity_applications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."opportunity_applications" ENABLE ROW LEVEL SECURITY;

--
-- Name: opportunity_saves; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."opportunity_saves" ENABLE ROW LEVEL SECURITY;

--
-- Name: opportunity_saves opportunity_saves_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "opportunity_saves_delete" ON "public"."opportunity_saves" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: opportunity_saves opportunity_saves_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "opportunity_saves_insert" ON "public"."opportunity_saves" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: opportunity_saves opportunity_saves_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "opportunity_saves_select" ON "public"."opportunity_saves" FOR SELECT USING (("auth"."uid"() = "user_id"));


--
-- Name: partner_territories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."partner_territories" ENABLE ROW LEVEL SECURITY;

--
-- Name: partner_territories partner_territories_admin_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "partner_territories_admin_all" ON "public"."partner_territories" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: plans; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."plans" ENABLE ROW LEVEL SECURITY;

--
-- Name: plans plans_delete_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "plans_delete_admin" ON "public"."plans" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: plans plans_insert_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "plans_insert_admin" ON "public"."plans" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: plans plans_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "plans_select" ON "public"."plans" FOR SELECT USING (true);


--
-- Name: plans plans_update_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "plans_update_admin" ON "public"."plans" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: push_notification_logs pnl_insert_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "pnl_insert_admin" ON "public"."push_notification_logs" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: push_notification_logs pnl_select_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "pnl_select_admin" ON "public"."push_notification_logs" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: market_post_poll_votes poll_votes_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "poll_votes_delete" ON "public"."market_post_poll_votes" FOR DELETE USING (("user_id" = "auth"."uid"()));


--
-- Name: market_post_poll_votes poll_votes_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "poll_votes_insert" ON "public"."market_post_poll_votes" FOR INSERT WITH CHECK ((("auth"."uid"() IS NOT NULL) AND ("user_id" = "auth"."uid"())));


--
-- Name: market_post_poll_votes poll_votes_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "poll_votes_select" ON "public"."market_post_poll_votes" FOR SELECT USING (true);


--
-- Name: post_hidden; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."post_hidden" ENABLE ROW LEVEL SECURITY;

--
-- Name: post_hidden post_hidden_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "post_hidden_delete_own" ON "public"."post_hidden" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: post_hidden post_hidden_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "post_hidden_insert_own" ON "public"."post_hidden" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: post_hidden post_hidden_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "post_hidden_select_own" ON "public"."post_hidden" FOR SELECT USING (("auth"."uid"() = "user_id"));


--
-- Name: posts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."posts" ENABLE ROW LEVEL SECURITY;

--
-- Name: posts posts_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "posts_delete" ON "public"."posts" FOR DELETE USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: posts posts_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "posts_insert" ON "public"."posts" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: posts posts_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "posts_select" ON "public"."posts" FOR SELECT USING (true);


--
-- Name: posts posts_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "posts_update" ON "public"."posts" FOR UPDATE USING (("auth"."uid"() = "user_id"));


--
-- Name: market_presentations presentations_delete_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "presentations_delete_admin" ON "public"."market_presentations" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: market_presentations presentations_insert_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "presentations_insert_admin" ON "public"."market_presentations" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: market_presentations presentations_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "presentations_select" ON "public"."market_presentations" FOR SELECT USING ((("published" = true) OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: market_presentations presentations_update_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "presentations_update_admin" ON "public"."market_presentations" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: profile_views; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."profile_views" ENABLE ROW LEVEL SECURITY;

--
-- Name: profile_views profile_views_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "profile_views_insert" ON "public"."profile_views" FOR INSERT WITH CHECK (("auth"."uid"() = "viewer_id"));


--
-- Name: profile_views profile_views_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "profile_views_select" ON "public"."profile_views" FOR SELECT USING ((("auth"."uid"() = "profile_id") OR ("auth"."uid"() = "viewer_id")));


--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles profiles_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "profiles_insert" ON "public"."profiles" FOR INSERT WITH CHECK (("auth"."uid"() = "id"));


--
-- Name: profiles profiles_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "profiles_select" ON "public"."profiles" FOR SELECT USING (true);


--
-- Name: profiles profiles_select_authenticated; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "profiles_select_authenticated" ON "public"."profiles" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));


--
-- Name: profiles profiles_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "profiles_update" ON "public"."profiles" FOR UPDATE USING ((("auth"."uid"() = "id") OR (EXISTS ( SELECT 1
   FROM "public"."profiles" "p"
  WHERE (("p"."id" = "auth"."uid"()) AND ("p"."is_admin" = true))))));


--
-- Name: profiles profiles_update_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "profiles_update_own" ON "public"."profiles" FOR UPDATE USING (("auth"."uid"() = "id"));


--
-- Name: push_notification_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."push_notification_logs" ENABLE ROW LEVEL SECURITY;

--
-- Name: push_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."push_tokens" ENABLE ROW LEVEL SECURITY;

--
-- Name: push_tokens push_tokens_admin_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "push_tokens_admin_read" ON "public"."push_tokens" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: push_tokens push_tokens_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "push_tokens_delete" ON "public"."push_tokens" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: push_tokens push_tokens_own_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "push_tokens_own_delete" ON "public"."push_tokens" FOR DELETE TO "authenticated" USING (("auth"."uid"() = "user_id"));


--
-- Name: push_tokens push_tokens_own_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "push_tokens_own_insert" ON "public"."push_tokens" FOR INSERT TO "authenticated" WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: push_tokens push_tokens_own_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "push_tokens_own_select" ON "public"."push_tokens" FOR SELECT TO "authenticated" USING (("auth"."uid"() = "user_id"));


--
-- Name: push_tokens push_tokens_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "push_tokens_select_own" ON "public"."push_tokens" FOR SELECT USING (("auth"."uid"() = "user_id"));


--
-- Name: push_tokens push_tokens_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "push_tokens_update" ON "public"."push_tokens" FOR UPDATE USING (("auth"."uid"() = "user_id"));


--
-- Name: push_tokens push_tokens_upsert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "push_tokens_upsert" ON "public"."push_tokens" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: message_reactions reactions_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "reactions_delete" ON "public"."message_reactions" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: message_reactions reactions_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "reactions_insert" ON "public"."message_reactions" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: message_reactions reactions_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "reactions_select" ON "public"."message_reactions" FOR SELECT USING (true);


--
-- Name: reports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."reports" ENABLE ROW LEVEL SECURITY;

--
-- Name: reports reports_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "reports_insert" ON "public"."reports" FOR INSERT WITH CHECK ((("auth"."uid"() = "reported_by") AND ((("post_id" IS NOT NULL) AND ("reported_user_id" IS NULL)) OR (("post_id" IS NULL) AND ("reported_user_id" IS NOT NULL)))));


--
-- Name: reports reports_select_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "reports_select_admin" ON "public"."reports" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: reports reports_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "reports_select_own" ON "public"."reports" FOR SELECT USING (("auth"."uid"() = "reported_by"));


--
-- Name: reports reports_update_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "reports_update_admin" ON "public"."reports" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: bi_exportadores_financeiro service_role_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "service_role_all" ON "public"."bi_exportadores_financeiro" TO "service_role" USING (true) WITH CHECK (true);


--
-- Name: slides; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."slides" ENABLE ROW LEVEL SECURITY;

--
-- Name: slides slides_delete_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "slides_delete_admin" ON "public"."slides" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: slides slides_insert_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "slides_insert_admin" ON "public"."slides" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: slides slides_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "slides_select" ON "public"."slides" FOR SELECT USING (((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))) OR (EXISTS ( SELECT 1
   FROM "public"."user_unlocked_slides" "uis"
  WHERE (("uis"."slide_id" = "slides"."id") AND ("uis"."user_id" = "auth"."uid"()))))));


--
-- Name: slides slides_update_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "slides_update_admin" ON "public"."slides" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: stories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."stories" ENABLE ROW LEVEL SECURITY;

--
-- Name: stories stories_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "stories_delete" ON "public"."stories" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: stories stories_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "stories_insert" ON "public"."stories" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: stories stories_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "stories_select" ON "public"."stories" FOR SELECT USING (true);


--
-- Name: stories stories_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "stories_update" ON "public"."stories" FOR UPDATE USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))))) WITH CHECK ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: story_likes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."story_likes" ENABLE ROW LEVEL SECURITY;

--
-- Name: story_likes story_likes_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "story_likes_delete" ON "public"."story_likes" FOR DELETE USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: story_likes story_likes_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "story_likes_insert" ON "public"."story_likes" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: story_likes story_likes_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "story_likes_select" ON "public"."story_likes" FOR SELECT USING (true);


--
-- Name: story_views; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."story_views" ENABLE ROW LEVEL SECURITY;

--
-- Name: story_views story_views_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "story_views_insert" ON "public"."story_views" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: story_views story_views_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "story_views_select" ON "public"."story_views" FOR SELECT USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."stories" "s"
  WHERE (("s"."id" = "story_views"."story_id") AND ("s"."user_id" = "auth"."uid"()))))));


--
-- Name: story_views story_views_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "story_views_update" ON "public"."story_views" FOR UPDATE USING (("auth"."uid"() = "user_id"));


--
-- Name: support_messages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."support_messages" ENABLE ROW LEVEL SECURITY;

--
-- Name: user_badges; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."user_badges" ENABLE ROW LEVEL SECURITY;

--
-- Name: user_blocks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."user_blocks" ENABLE ROW LEVEL SECURITY;

--
-- Name: user_blocks user_blocks_delete_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "user_blocks_delete_own" ON "public"."user_blocks" FOR DELETE USING (("auth"."uid"() = "blocker_id"));


--
-- Name: user_blocks user_blocks_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "user_blocks_insert_own" ON "public"."user_blocks" FOR INSERT WITH CHECK (("auth"."uid"() = "blocker_id"));


--
-- Name: user_blocks user_blocks_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "user_blocks_select_own" ON "public"."user_blocks" FOR SELECT USING (("auth"."uid"() = "blocker_id"));


--
-- Name: user_unlocked_slides; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."user_unlocked_slides" ENABLE ROW LEVEL SECURITY;

--
-- Name: user_unlocked_slides user_unlocked_slides_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "user_unlocked_slides_select" ON "public"."user_unlocked_slides" FOR SELECT USING (("auth"."uid"() = "user_id"));


--
-- Name: user_badges users_read_own_badges; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "users_read_own_badges" ON "public"."user_badges" FOR SELECT USING (("auth"."uid"() = "user_id"));


--
-- Name: wine_cellar wc_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "wc_delete" ON "public"."wine_cellar" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: wine_cellar wc_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "wc_insert" ON "public"."wine_cellar" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));


--
-- Name: wine_cellar wc_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "wc_select_own" ON "public"."wine_cellar" FOR SELECT USING (("auth"."uid"() = "user_id"));


--
-- Name: wine_cellar wc_select_public; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "wc_select_public" ON "public"."wine_cellar" FOR SELECT USING (("is_private" = false));


--
-- Name: wine_cellar wc_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "wc_update" ON "public"."wine_cellar" FOR UPDATE USING (("auth"."uid"() = "user_id"));


--
-- Name: web_push_subscriptions web_push_own_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "web_push_own_delete" ON "public"."web_push_subscriptions" FOR DELETE USING (("auth"."uid"() = "user_id"));


--
-- Name: web_push_subscriptions web_push_own_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "web_push_own_select" ON "public"."web_push_subscriptions" FOR SELECT USING (("auth"."uid"() = "user_id"));


--
-- Name: web_push_subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."web_push_subscriptions" ENABLE ROW LEVEL SECURITY;

--
-- Name: wine_cellar; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."wine_cellar" ENABLE ROW LEVEL SECURITY;

--
-- Name: wine_imports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."wine_imports" ENABLE ROW LEVEL SECURITY;

--
-- Name: wine_price_list; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."wine_price_list" ENABLE ROW LEVEL SECURITY;

--
-- Name: wine_price_list wine_price_list_admin_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "wine_price_list_admin_write" ON "public"."wine_price_list" USING (("auth"."role"() = 'service_role'::"text"));


--
-- Name: wine_price_list wine_price_list_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "wine_price_list_read" ON "public"."wine_price_list" FOR SELECT USING (("auth"."uid"() IS NOT NULL));


--
-- Name: wine_reviews; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."wine_reviews" ENABLE ROW LEVEL SECURITY;

--
-- Name: wine_reviews wine_reviews_auth_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "wine_reviews_auth_insert" ON "public"."wine_reviews" FOR INSERT WITH CHECK ((("auth"."uid"() IS NOT NULL) AND ("reviewer_id" = "auth"."uid"()) AND ("is_official" = false)));


--
-- Name: wine_reviews wine_reviews_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "wine_reviews_delete" ON "public"."wine_reviews" FOR DELETE USING ((("reviewer_id" = "auth"."uid"()) OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: wine_reviews wine_reviews_public_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "wine_reviews_public_select" ON "public"."wine_reviews" FOR SELECT USING (true);


--
-- Name: wine_reviews wine_reviews_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "wine_reviews_update" ON "public"."wine_reviews" FOR UPDATE USING ((("reviewer_id" = "auth"."uid"()) OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true))))));


--
-- Name: wines; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE "public"."wines" ENABLE ROW LEVEL SECURITY;

--
-- Name: wines wines_admin_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "wines_admin_insert" ON "public"."wines" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: wines wines_admin_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "wines_admin_update" ON "public"."wines" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."is_admin" = true)))));


--
-- Name: wines wines_public_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "wines_public_select" ON "public"."wines" FOR SELECT USING (true);


--
-- Name: SCHEMA "public"; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";


--
-- Name: FUNCTION "_market_ai_fold_text"("p_value" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."_market_ai_fold_text"("p_value" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_market_ai_fold_text"("p_value" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."_market_ai_fold_text"("p_value" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_market_ai_fold_text"("p_value" "text") TO "service_role";


--
-- Name: FUNCTION "_mes_num"("mes_text" "text"); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION "public"."_mes_num"("mes_text" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."_mes_num"("mes_text" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_mes_num"("mes_text" "text") TO "service_role";


--
-- Name: FUNCTION "_mg_country_name"("v" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."_mg_country_name"("v" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_mg_country_name"("v" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."_mg_country_name"("v" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_mg_country_name"("v" "text") TO "service_role";


--
-- Name: FUNCTION "_mg_global_cx9l"("fob_text" "text", "cx_text" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."_mg_global_cx9l"("fob_text" "text", "cx_text" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_mg_global_cx9l"("fob_text" "text", "cx_text" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."_mg_global_cx9l"("fob_text" "text", "cx_text" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_mg_global_cx9l"("fob_text" "text", "cx_text" "text") TO "service_role";


--
-- Name: FUNCTION "_mg_int"("v" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."_mg_int"("v" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_mg_int"("v" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."_mg_int"("v" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_mg_int"("v" "text") TO "service_role";


--
-- Name: FUNCTION "_mg_mes"("v" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."_mg_mes"("v" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_mg_mes"("v" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."_mg_mes"("v" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_mg_mes"("v" "text") TO "service_role";


--
-- Name: FUNCTION "_mg_num"("v" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."_mg_num"("v" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_mg_num"("v" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."_mg_num"("v" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_mg_num"("v" "text") TO "service_role";


--
-- Name: FUNCTION "_mkt_filtered_generic"("p_table" "text", "p_dim_map" "jsonb", "p_fob_col" "text", "p_vol_col" "text", "p_ano_col" "text", "p_mes_col" "text", "p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."_mkt_filtered_generic"("p_table" "text", "p_dim_map" "jsonb", "p_fob_col" "text", "p_vol_col" "text", "p_ano_col" "text", "p_mes_col" "text", "p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_mkt_filtered_generic"("p_table" "text", "p_dim_map" "jsonb", "p_fob_col" "text", "p_vol_col" "text", "p_ano_col" "text", "p_mes_col" "text", "p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."_mkt_filtered_generic"("p_table" "text", "p_dim_map" "jsonb", "p_fob_col" "text", "p_vol_col" "text", "p_ano_col" "text", "p_mes_col" "text", "p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_mkt_filtered_generic"("p_table" "text", "p_dim_map" "jsonb", "p_fob_col" "text", "p_vol_col" "text", "p_ano_col" "text", "p_mes_col" "text", "p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb") TO "service_role";


--
-- Name: FUNCTION "_mkt_mes"("v" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."_mkt_mes"("v" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_mkt_mes"("v" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."_mkt_mes"("v" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_mkt_mes"("v" "text") TO "service_role";


--
-- Name: FUNCTION "_mkt_num"("v" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."_mkt_num"("v" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_mkt_num"("v" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."_mkt_num"("v" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_mkt_num"("v" "text") TO "service_role";


--
-- Name: FUNCTION "_norm_pais_origem"("s" "text"); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION "public"."_norm_pais_origem"("s" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."_norm_pais_origem"("s" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_norm_pais_origem"("s" "text") TO "service_role";


--
-- Name: FUNCTION "_norm_seg"("s" "text"); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION "public"."_norm_seg"("s" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."_norm_seg"("s" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_norm_seg"("s" "text") TO "service_role";


--
-- Name: FUNCTION "_parse_num"("v" "text"); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION "public"."_parse_num"("v" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."_parse_num"("v" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_parse_num"("v" "text") TO "service_role";


--
-- Name: FUNCTION "_retail_num"("v" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."_retail_num"("v" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_retail_num"("v" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."_retail_num"("v" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_retail_num"("v" "text") TO "service_role";


--
-- Name: FUNCTION "_trg_decrement_post_comments"(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION "public"."_trg_decrement_post_comments"() TO "anon";
GRANT ALL ON FUNCTION "public"."_trg_decrement_post_comments"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."_trg_decrement_post_comments"() TO "service_role";


--
-- Name: FUNCTION "_trg_increment_post_comments"(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION "public"."_trg_increment_post_comments"() TO "anon";
GRANT ALL ON FUNCTION "public"."_trg_increment_post_comments"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."_trg_increment_post_comments"() TO "service_role";


--
-- Name: FUNCTION "add_group_owner_as_member"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."add_group_owner_as_member"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."add_group_owner_as_member"() TO "service_role";


--
-- Name: FUNCTION "append_market_ai_validation_receipt"("p_session_id" "uuid", "p_user_id" "uuid", "p_receipt" "jsonb"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."append_market_ai_validation_receipt"("p_session_id" "uuid", "p_user_id" "uuid", "p_receipt" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."append_market_ai_validation_receipt"("p_session_id" "uuid", "p_user_id" "uuid", "p_receipt" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."append_market_ai_validation_receipt"("p_session_id" "uuid", "p_user_id" "uuid", "p_receipt" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."append_market_ai_validation_receipt"("p_session_id" "uuid", "p_user_id" "uuid", "p_receipt" "jsonb") TO "service_role";


--
-- Name: FUNCTION "auto_add_group_owner"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."auto_add_group_owner"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."auto_add_group_owner"() TO "service_role";


--
-- Name: FUNCTION "bump_market_ai_session_updated_at"(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION "public"."bump_market_ai_session_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."bump_market_ai_session_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."bump_market_ai_session_updated_at"() TO "service_role";


--
-- Name: FUNCTION "consume_ai_search_credit"("p_user_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."consume_ai_search_credit"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."consume_ai_search_credit"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."consume_ai_search_credit"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."consume_ai_search_credit"("p_user_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "consume_ia_credit"("p_user_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."consume_ia_credit"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."consume_ia_credit"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."consume_ia_credit"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."consume_ia_credit"("p_user_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "create_notification"("p_user_id" "uuid", "p_actor_id" "uuid", "p_type" "text", "p_post_id" "uuid", "p_message" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."create_notification"("p_user_id" "uuid", "p_actor_id" "uuid", "p_type" "text", "p_post_id" "uuid", "p_message" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_notification"("p_user_id" "uuid", "p_actor_id" "uuid", "p_type" "text", "p_post_id" "uuid", "p_message" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_notification"("p_user_id" "uuid", "p_actor_id" "uuid", "p_type" "text", "p_post_id" "uuid", "p_message" "text") TO "service_role";


--
-- Name: FUNCTION "decrement_market_comment_likes"("p_comment_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."decrement_market_comment_likes"("p_comment_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."decrement_market_comment_likes"("p_comment_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."decrement_market_comment_likes"("p_comment_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "decrement_post_comments"("p_post_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."decrement_post_comments"("p_post_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."decrement_post_comments"("p_post_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."decrement_post_comments"("p_post_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "decrement_post_likes"("p_post_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."decrement_post_likes"("p_post_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."decrement_post_likes"("p_post_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."decrement_post_likes"("p_post_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "get_conversation_messages"("p_conversation_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."get_conversation_messages"("p_conversation_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_conversation_messages"("p_conversation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_conversation_messages"("p_conversation_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "get_conversation_other_participant"("p_conversation_id" "uuid", "p_current_user_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."get_conversation_other_participant"("p_conversation_id" "uuid", "p_current_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_conversation_other_participant"("p_conversation_id" "uuid", "p_current_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_conversation_other_participant"("p_conversation_id" "uuid", "p_current_user_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "get_digest_recipients"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."get_digest_recipients"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_digest_recipients"() TO "service_role";


--
-- Name: FUNCTION "get_direct_conversation"("p_user1" "uuid", "p_user2" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."get_direct_conversation"("p_user1" "uuid", "p_user2" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_direct_conversation"("p_user1" "uuid", "p_user2" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_direct_conversation"("p_user1" "uuid", "p_user2" "uuid") TO "service_role";


--
-- Name: FUNCTION "get_direct_conversation"("p_user1" "uuid", "p_user2" "uuid", "p_company_page_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."get_direct_conversation"("p_user1" "uuid", "p_user2" "uuid", "p_company_page_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_direct_conversation"("p_user1" "uuid", "p_user2" "uuid", "p_company_page_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_direct_conversation"("p_user1" "uuid", "p_user2" "uuid", "p_company_page_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "get_group_member_count"("p_group_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."get_group_member_count"("p_group_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_group_member_count"("p_group_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_group_member_count"("p_group_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "get_my_conversations_participants"("p_user_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."get_my_conversations_participants"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_my_conversations_participants"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_my_conversations_participants"("p_user_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "get_opportunity_applicants"("p_opportunity_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."get_opportunity_applicants"("p_opportunity_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_opportunity_applicants"("p_opportunity_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_opportunity_applicants"("p_opportunity_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "get_post_author"("p_post_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."get_post_author"("p_post_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_post_author"("p_post_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_post_author"("p_post_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "get_welcome_pending"("p_limit" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."get_welcome_pending"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_welcome_pending"("p_limit" integer) TO "service_role";


--
-- Name: FUNCTION "grant_one_time_ia_credits"("p_user_id" "uuid", "p_qty" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."grant_one_time_ia_credits"("p_user_id" "uuid", "p_qty" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."grant_one_time_ia_credits"("p_user_id" "uuid", "p_qty" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."grant_one_time_ia_credits"("p_user_id" "uuid", "p_qty" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."grant_one_time_ia_credits"("p_user_id" "uuid", "p_qty" integer) TO "service_role";


--
-- Name: FUNCTION "grant_one_time_search_credits"("p_user_id" "uuid", "p_qty" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."grant_one_time_search_credits"("p_user_id" "uuid", "p_qty" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."grant_one_time_search_credits"("p_user_id" "uuid", "p_qty" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."grant_one_time_search_credits"("p_user_id" "uuid", "p_qty" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."grant_one_time_search_credits"("p_user_id" "uuid", "p_qty" integer) TO "service_role";


--
-- Name: FUNCTION "grant_referral_ia_credits"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."grant_referral_ia_credits"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."grant_referral_ia_credits"() TO "anon";
GRANT ALL ON FUNCTION "public"."grant_referral_ia_credits"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."grant_referral_ia_credits"() TO "service_role";


--
-- Name: FUNCTION "handle_new_user"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";


--
-- Name: FUNCTION "increment_article_views"("p_article_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."increment_article_views"("p_article_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."increment_article_views"("p_article_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."increment_article_views"("p_article_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."increment_article_views"("p_article_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "increment_market_comment_likes"("p_comment_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."increment_market_comment_likes"("p_comment_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."increment_market_comment_likes"("p_comment_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."increment_market_comment_likes"("p_comment_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "increment_opportunity_views"("p_opportunity_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."increment_opportunity_views"("p_opportunity_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."increment_opportunity_views"("p_opportunity_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."increment_opportunity_views"("p_opportunity_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "increment_post_comments"("p_post_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."increment_post_comments"("p_post_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."increment_post_comments"("p_post_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."increment_post_comments"("p_post_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "increment_post_likes"("p_post_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."increment_post_likes"("p_post_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."increment_post_likes"("p_post_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."increment_post_likes"("p_post_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "increment_view_count"("post_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."increment_view_count"("post_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."increment_view_count"("post_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."increment_view_count"("post_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "is_company_page_admin"("p_company_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."is_company_page_admin"("p_company_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_company_page_admin"("p_company_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_company_page_admin"("p_company_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."is_company_page_admin"("p_company_id" "uuid") TO "anon";


--
-- Name: FUNCTION "is_conversation_participant"("p_conversation_id" "uuid", "p_user_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."is_conversation_participant"("p_conversation_id" "uuid", "p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_conversation_participant"("p_conversation_id" "uuid", "p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_conversation_participant"("p_conversation_id" "uuid", "p_user_id" "uuid") TO "service_role";


--
-- Name: TABLE "profiles"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."profiles" TO "anon";
GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";


--
-- Name: FUNCTION "is_plan_active"("p" "public"."profiles"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."is_plan_active"("p" "public"."profiles") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_plan_active"("p" "public"."profiles") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_plan_active"("p" "public"."profiles") TO "service_role";


--
-- Name: FUNCTION "market_ai_aggregates_exp_argentina"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_aggregates_exp_argentina"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_exp_argentina"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_exp_argentina"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_exp_argentina"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_aggregates_exp_brasil"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_aggregates_exp_brasil"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_exp_brasil"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_exp_brasil"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_exp_brasil"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_aggregates_exp_chile"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_aggregates_exp_chile"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_exp_chile"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_exp_chile"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_exp_chile"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_aggregates_exp_uruguai"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_aggregates_exp_uruguai"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_exp_uruguai"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_exp_uruguai"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_exp_uruguai"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_aggregates_imp_colombia"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_aggregates_imp_colombia"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_colombia"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_colombia"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_colombia"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_aggregates_imp_equador"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_aggregates_imp_equador"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_equador"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_equador"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_equador"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_aggregates_imp_mexico"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_aggregates_imp_mexico"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_mexico"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_mexico"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_mexico"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_aggregates_imp_panama"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_aggregates_imp_panama"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_panama"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_panama"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_panama"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_aggregates_imp_peru"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_aggregates_imp_peru"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_peru"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_peru"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_peru"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_aggregates_imp_repdominicana"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_aggregates_imp_repdominicana"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_repdominicana"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_repdominicana"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_aggregates_imp_repdominicana"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_distinct_tipos"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_distinct_tipos"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos"() TO "service_role";


--
-- Name: FUNCTION "market_ai_distinct_tipos_exp_argentina"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_argentina"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_argentina"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_argentina"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_argentina"() TO "service_role";


--
-- Name: FUNCTION "market_ai_distinct_tipos_exp_brasil"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_brasil"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_brasil"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_brasil"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_brasil"() TO "service_role";


--
-- Name: FUNCTION "market_ai_distinct_tipos_exp_chile"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_chile"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_chile"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_chile"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_chile"() TO "service_role";


--
-- Name: FUNCTION "market_ai_distinct_tipos_exp_uruguai"(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_uruguai"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_uruguai"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_exp_uruguai"() TO "service_role";


--
-- Name: FUNCTION "market_ai_distinct_tipos_imp_colombia"(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_colombia"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_colombia"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_colombia"() TO "service_role";


--
-- Name: FUNCTION "market_ai_distinct_tipos_imp_equador"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_equador"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_equador"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_equador"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_equador"() TO "service_role";


--
-- Name: FUNCTION "market_ai_distinct_tipos_imp_mexico"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_mexico"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_mexico"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_mexico"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_mexico"() TO "service_role";


--
-- Name: FUNCTION "market_ai_distinct_tipos_imp_panama"(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_panama"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_panama"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_panama"() TO "service_role";


--
-- Name: FUNCTION "market_ai_distinct_tipos_imp_peru"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_peru"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_peru"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_peru"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_peru"() TO "service_role";


--
-- Name: FUNCTION "market_ai_distinct_tipos_imp_repdominicana"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_repdominicana"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_repdominicana"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_repdominicana"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_distinct_tipos_imp_repdominicana"() TO "service_role";


--
-- Name: FUNCTION "market_ai_exact_trade_price_range"("p_base" "text", "p_dimension" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_exact_trade_price_range"("p_base" "text", "p_dimension" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_exact_trade_price_range"("p_base" "text", "p_dimension" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_exact_trade_price_range"("p_base" "text", "p_dimension" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_exact_trade_price_range"("p_base" "text", "p_dimension" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_exact_trade_totals"("p_base" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_filters" "jsonb", "p_produtos" "text"[], "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_exact_trade_totals"("p_base" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_filters" "jsonb", "p_produtos" "text"[], "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_exact_trade_totals"("p_base" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_filters" "jsonb", "p_produtos" "text"[], "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_exact_trade_totals"("p_base" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_filters" "jsonb", "p_produtos" "text"[], "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_exact_trade_totals"("p_base" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_filters" "jsonb", "p_produtos" "text"[], "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_filtered_exp_argentina"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_filtered_exp_argentina"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_filtered_exp_argentina"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_exp_argentina"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_exp_argentina"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_filtered_exp_brasil"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_filtered_exp_brasil"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_filtered_exp_brasil"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_exp_brasil"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_exp_brasil"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_filtered_exp_chile"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_filtered_exp_chile"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_filtered_exp_chile"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_exp_chile"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_exp_chile"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_filtered_exp_uruguai"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_filtered_exp_uruguai"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_filtered_exp_uruguai"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_exp_uruguai"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_exp_uruguai"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_filtered_imp_colombia"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_filtered_imp_colombia"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_colombia"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_colombia"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_colombia"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_filtered_imp_equador"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_filtered_imp_equador"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_equador"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_equador"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_equador"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_filtered_imp_mexico"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_filtered_imp_mexico"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_mexico"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_mexico"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_mexico"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_filtered_imp_panama"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_filtered_imp_panama"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_panama"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_panama"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_panama"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_filtered_imp_peru"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_filtered_imp_peru"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_peru"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_peru"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_peru"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_filtered_imp_repdominicana"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_filtered_imp_repdominicana"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_repdominicana"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_repdominicana"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_filtered_imp_repdominicana"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_normalize_brasil_imports_entity"("p_value" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_normalize_brasil_imports_entity"("p_value" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_normalize_brasil_imports_entity"("p_value" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_normalize_brasil_imports_entity"("p_value" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_normalize_brasil_imports_entity"("p_value" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_normalize_brasil_imports_geography"("p_value" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_normalize_brasil_imports_geography"("p_value" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_normalize_brasil_imports_geography"("p_value" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_normalize_brasil_imports_geography"("p_value" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_normalize_brasil_imports_geography"("p_value" "text") TO "service_role";


--
-- Name: FUNCTION "market_ai_pareto_exp_argentina"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_pareto_exp_argentina"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_pareto_exp_argentina"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_exp_argentina"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_exp_argentina"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_ai_pareto_exp_brasil"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_pareto_exp_brasil"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_pareto_exp_brasil"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_exp_brasil"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_exp_brasil"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_ai_pareto_exp_chile"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_pareto_exp_chile"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_pareto_exp_chile"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_exp_chile"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_exp_chile"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_ai_pareto_exp_uruguai"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_pareto_exp_uruguai"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_pareto_exp_uruguai"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_exp_uruguai"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_exp_uruguai"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_ai_pareto_imp_colombia"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_pareto_imp_colombia"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_colombia"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_colombia"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_colombia"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_ai_pareto_imp_equador"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_pareto_imp_equador"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_equador"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_equador"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_equador"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_ai_pareto_imp_mexico"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_pareto_imp_mexico"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_mexico"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_mexico"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_mexico"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_ai_pareto_imp_panama"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_pareto_imp_panama"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_panama"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_panama"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_panama"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_ai_pareto_imp_peru"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_pareto_imp_peru"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_peru"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_peru"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_peru"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_ai_pareto_imp_repdominicana"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_pareto_imp_repdominicana"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_repdominicana"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_repdominicana"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_imp_repdominicana"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text", "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_ai_pareto_wine_imports"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_country_val" "text", "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_pareto_wine_imports"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_country_val" "text", "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_pareto_wine_imports"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_country_val" "text", "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_wine_imports"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_country_val" "text", "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_pareto_wine_imports"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_country_val" "text", "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_ai_refresh_brasil_imports_entity_catalog_trigger"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_refresh_brasil_imports_entity_catalog_trigger"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_refresh_brasil_imports_entity_catalog_trigger"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_refresh_brasil_imports_entity_catalog_trigger"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_refresh_brasil_imports_entity_catalog_trigger"() TO "service_role";


--
-- Name: FUNCTION "market_ai_refresh_brasil_imports_geography_catalog_trigger"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_ai_refresh_brasil_imports_geography_catalog_trigger"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_ai_refresh_brasil_imports_geography_catalog_trigger"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_ai_refresh_brasil_imports_geography_catalog_trigger"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_ai_refresh_brasil_imports_geography_catalog_trigger"() TO "service_role";


--
-- Name: FUNCTION "market_brasil_imports_aggregates"("p_ano_corte" integer, "p_ano_fim" integer, "p_produtos" "text"[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_brasil_imports_aggregates"("p_ano_corte" integer, "p_ano_fim" integer, "p_produtos" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_brasil_imports_aggregates"("p_ano_corte" integer, "p_ano_fim" integer, "p_produtos" "text"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_aggregates"("p_ano_corte" integer, "p_ano_fim" integer, "p_produtos" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_aggregates"("p_ano_corte" integer, "p_ano_fim" integer, "p_produtos" "text"[]) TO "service_role";


--
-- Name: FUNCTION "market_brasil_imports_avg_price"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_country_val" "text", "p_top_n" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_brasil_imports_avg_price"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_country_val" "text", "p_top_n" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_brasil_imports_avg_price"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_country_val" "text", "p_top_n" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_avg_price"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_country_val" "text", "p_top_n" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_avg_price"("p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_country_val" "text", "p_top_n" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer) TO "service_role";


--
-- Name: FUNCTION "market_brasil_imports_cross"("p_filter_dim" "text", "p_filter_val" "text", "p_target_dim" "text", "p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_brasil_imports_cross"("p_filter_dim" "text", "p_filter_val" "text", "p_target_dim" "text", "p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_brasil_imports_cross"("p_filter_dim" "text", "p_filter_val" "text", "p_target_dim" "text", "p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_cross"("p_filter_dim" "text", "p_filter_val" "text", "p_target_dim" "text", "p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_cross"("p_filter_dim" "text", "p_filter_val" "text", "p_target_dim" "text", "p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_brasil_imports_distinct_tipos"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_brasil_imports_distinct_tipos"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_brasil_imports_distinct_tipos"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_distinct_tipos"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_distinct_tipos"() TO "service_role";


--
-- Name: FUNCTION "market_brasil_imports_entity_rank"("p_dim" "text", "p_val" "text", "p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_brasil_imports_entity_rank"("p_dim" "text", "p_val" "text", "p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_brasil_imports_entity_rank"("p_dim" "text", "p_val" "text", "p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_entity_rank"("p_dim" "text", "p_val" "text", "p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_entity_rank"("p_dim" "text", "p_val" "text", "p_dir_value" "text", "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer) TO "service_role";


--
-- Name: FUNCTION "market_brasil_imports_filtered"("p_dimension" "text", "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_produtos" "text"[], "p_filter1_dim" "text", "p_filter1_val" "text", "p_filter2_dim" "text", "p_filter2_val" "text", "p_filter3_dim" "text", "p_filter3_val" "text", "p_filter4_dim" "text", "p_filter4_val" "text", "p_filter5_dim" "text", "p_filter5_val" "text", "p_filter6_dim" "text", "p_filter6_val" "text", "p_filter7_dim" "text", "p_filter7_val" "text", "p_filter8_dim" "text", "p_filter8_val" "text", "p_filter9_dim" "text", "p_filter9_val" "text", "p_filter10_dim" "text", "p_filter10_val" "text", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_brasil_imports_filtered"("p_dimension" "text", "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_produtos" "text"[], "p_filter1_dim" "text", "p_filter1_val" "text", "p_filter2_dim" "text", "p_filter2_val" "text", "p_filter3_dim" "text", "p_filter3_val" "text", "p_filter4_dim" "text", "p_filter4_val" "text", "p_filter5_dim" "text", "p_filter5_val" "text", "p_filter6_dim" "text", "p_filter6_val" "text", "p_filter7_dim" "text", "p_filter7_val" "text", "p_filter8_dim" "text", "p_filter8_val" "text", "p_filter9_dim" "text", "p_filter9_val" "text", "p_filter10_dim" "text", "p_filter10_val" "text", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_brasil_imports_filtered"("p_dimension" "text", "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_produtos" "text"[], "p_filter1_dim" "text", "p_filter1_val" "text", "p_filter2_dim" "text", "p_filter2_val" "text", "p_filter3_dim" "text", "p_filter3_val" "text", "p_filter4_dim" "text", "p_filter4_val" "text", "p_filter5_dim" "text", "p_filter5_val" "text", "p_filter6_dim" "text", "p_filter6_val" "text", "p_filter7_dim" "text", "p_filter7_val" "text", "p_filter8_dim" "text", "p_filter8_val" "text", "p_filter9_dim" "text", "p_filter9_val" "text", "p_filter10_dim" "text", "p_filter10_val" "text", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric) TO "anon";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_filtered"("p_dimension" "text", "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_produtos" "text"[], "p_filter1_dim" "text", "p_filter1_val" "text", "p_filter2_dim" "text", "p_filter2_val" "text", "p_filter3_dim" "text", "p_filter3_val" "text", "p_filter4_dim" "text", "p_filter4_val" "text", "p_filter5_dim" "text", "p_filter5_val" "text", "p_filter6_dim" "text", "p_filter6_val" "text", "p_filter7_dim" "text", "p_filter7_val" "text", "p_filter8_dim" "text", "p_filter8_val" "text", "p_filter9_dim" "text", "p_filter9_val" "text", "p_filter10_dim" "text", "p_filter10_val" "text", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_filtered"("p_dimension" "text", "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_produtos" "text"[], "p_filter1_dim" "text", "p_filter1_val" "text", "p_filter2_dim" "text", "p_filter2_val" "text", "p_filter3_dim" "text", "p_filter3_val" "text", "p_filter4_dim" "text", "p_filter4_val" "text", "p_filter5_dim" "text", "p_filter5_val" "text", "p_filter6_dim" "text", "p_filter6_val" "text", "p_filter7_dim" "text", "p_filter7_val" "text", "p_filter8_dim" "text", "p_filter8_val" "text", "p_filter9_dim" "text", "p_filter9_val" "text", "p_filter10_dim" "text", "p_filter10_val" "text", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric) TO "service_role";


--
-- Name: FUNCTION "market_brasil_imports_opportunities"("p_dimension" "text", "p_price_pct_above" numeric, "p_share_max" numeric, "p_top_n" integer, "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_brasil_imports_opportunities"("p_dimension" "text", "p_price_pct_above" numeric, "p_share_max" numeric, "p_top_n" integer, "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_brasil_imports_opportunities"("p_dimension" "text", "p_price_pct_above" numeric, "p_share_max" numeric, "p_top_n" integer, "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_opportunities"("p_dimension" "text", "p_price_pct_above" numeric, "p_share_max" numeric, "p_top_n" integer, "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_opportunities"("p_dimension" "text", "p_price_pct_above" numeric, "p_share_max" numeric, "p_top_n" integer, "p_produtos" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_max" integer, "p_mes_min" integer, "p_country_val" "text") TO "service_role";


--
-- Name: FUNCTION "market_brasil_imports_pareto"("p_ano_corte" integer, "p_ano_fim" integer, "p_produtos" "text"[], "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_brasil_imports_pareto"("p_ano_corte" integer, "p_ano_fim" integer, "p_produtos" "text"[], "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_brasil_imports_pareto"("p_ano_corte" integer, "p_ano_fim" integer, "p_produtos" "text"[], "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_pareto"("p_ano_corte" integer, "p_ano_fim" integer, "p_produtos" "text"[], "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_pareto"("p_ano_corte" integer, "p_ano_fim" integer, "p_produtos" "text"[], "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_brasil_imports_seasonality"("p_dimension" "text", "p_entities" "text"[], "p_top_n" integer, "p_produtos" "text"[], "p_country_val" "text", "p_min_years" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_brasil_imports_seasonality"("p_dimension" "text", "p_entities" "text"[], "p_top_n" integer, "p_produtos" "text"[], "p_country_val" "text", "p_min_years" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_brasil_imports_seasonality"("p_dimension" "text", "p_entities" "text"[], "p_top_n" integer, "p_produtos" "text"[], "p_country_val" "text", "p_min_years" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_seasonality"("p_dimension" "text", "p_entities" "text"[], "p_top_n" integer, "p_produtos" "text"[], "p_country_val" "text", "p_min_years" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_seasonality"("p_dimension" "text", "p_entities" "text"[], "p_top_n" integer, "p_produtos" "text"[], "p_country_val" "text", "p_min_years" integer) TO "service_role";


--
-- Name: FUNCTION "market_brasil_imports_series"("p_dimension" "text", "p_entities" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_dir_value" "text", "p_produtos" "text"[], "p_top_n" integer, "p_filter1_dim" "text", "p_filter1_val" "text", "p_country_val" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_brasil_imports_series"("p_dimension" "text", "p_entities" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_dir_value" "text", "p_produtos" "text"[], "p_top_n" integer, "p_filter1_dim" "text", "p_filter1_val" "text", "p_country_val" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_brasil_imports_series"("p_dimension" "text", "p_entities" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_dir_value" "text", "p_produtos" "text"[], "p_top_n" integer, "p_filter1_dim" "text", "p_filter1_val" "text", "p_country_val" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_series"("p_dimension" "text", "p_entities" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_dir_value" "text", "p_produtos" "text"[], "p_top_n" integer, "p_filter1_dim" "text", "p_filter1_val" "text", "p_country_val" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_series"("p_dimension" "text", "p_entities" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_dir_value" "text", "p_produtos" "text"[], "p_top_n" integer, "p_filter1_dim" "text", "p_filter1_val" "text", "p_country_val" "text") TO "service_role";


--
-- Name: FUNCTION "market_brasil_imports_trending"("p_dimension" "text", "p_ano_base" integer, "p_ano_cmp" integer, "p_mes_min" integer, "p_mes_max" integer, "p_produtos" "text"[], "p_top_n" integer, "p_country_val" "text", "p_filter1_dim" "text", "p_filter1_val" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_brasil_imports_trending"("p_dimension" "text", "p_ano_base" integer, "p_ano_cmp" integer, "p_mes_min" integer, "p_mes_max" integer, "p_produtos" "text"[], "p_top_n" integer, "p_country_val" "text", "p_filter1_dim" "text", "p_filter1_val" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_brasil_imports_trending"("p_dimension" "text", "p_ano_base" integer, "p_ano_cmp" integer, "p_mes_min" integer, "p_mes_max" integer, "p_produtos" "text"[], "p_top_n" integer, "p_country_val" "text", "p_filter1_dim" "text", "p_filter1_val" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_trending"("p_dimension" "text", "p_ano_base" integer, "p_ano_cmp" integer, "p_mes_min" integer, "p_mes_max" integer, "p_produtos" "text"[], "p_top_n" integer, "p_country_val" "text", "p_filter1_dim" "text", "p_filter1_val" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_brasil_imports_trending"("p_dimension" "text", "p_ano_base" integer, "p_ano_cmp" integer, "p_mes_min" integer, "p_mes_max" integer, "p_produtos" "text"[], "p_top_n" integer, "p_country_val" "text", "p_filter1_dim" "text", "p_filter1_val" "text") TO "service_role";


--
-- Name: FUNCTION "market_brasil_total_fob"("p_ano_corte" integer, "p_ano_fim" integer); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION "public"."market_brasil_total_fob"("p_ano_corte" integer, "p_ano_fim" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_brasil_total_fob"("p_ano_corte" integer, "p_ano_fim" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_brasil_total_fob"("p_ano_corte" integer, "p_ano_fim" integer) TO "service_role";


--
-- Name: FUNCTION "market_global_anos"("p_pais_base" "text", "p_direcao" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_global_anos"("p_pais_base" "text", "p_direcao" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_global_anos"("p_pais_base" "text", "p_direcao" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_global_anos"("p_pais_base" "text", "p_direcao" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_global_anos"("p_pais_base" "text", "p_direcao" "text") TO "service_role";


--
-- Name: FUNCTION "market_global_entity_rank"("p_pais_base" "text", "p_direcao" "text", "p_dim" "text", "p_val" "text", "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_global_entity_rank"("p_pais_base" "text", "p_direcao" "text", "p_dim" "text", "p_val" "text", "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_global_entity_rank"("p_pais_base" "text", "p_direcao" "text", "p_dim" "text", "p_val" "text", "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_global_entity_rank"("p_pais_base" "text", "p_direcao" "text", "p_dim" "text", "p_val" "text", "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_global_entity_rank"("p_pais_base" "text", "p_direcao" "text", "p_dim" "text", "p_val" "text", "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer) TO "service_role";


--
-- Name: FUNCTION "market_global_exact_trade_price_range"("p_base" "text", "p_dimension" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_global_exact_trade_price_range"("p_base" "text", "p_dimension" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_global_exact_trade_price_range"("p_base" "text", "p_dimension" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_global_exact_trade_price_range"("p_base" "text", "p_dimension" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_global_exact_trade_price_range"("p_base" "text", "p_dimension" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer, "p_rank_by" "text", "p_filters" "jsonb", "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") TO "service_role";


--
-- Name: FUNCTION "market_global_exact_trade_totals"("p_base" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_filters" "jsonb", "p_produtos" "text"[], "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_global_exact_trade_totals"("p_base" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_filters" "jsonb", "p_produtos" "text"[], "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_global_exact_trade_totals"("p_base" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_filters" "jsonb", "p_produtos" "text"[], "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_global_exact_trade_totals"("p_base" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_filters" "jsonb", "p_produtos" "text"[], "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_global_exact_trade_totals"("p_base" "text", "p_ano_inicio" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_filters" "jsonb", "p_produtos" "text"[], "p_preco_min_usd" numeric, "p_preco_max_usd" numeric, "p_direcao" "text") TO "service_role";


--
-- Name: FUNCTION "market_global_filtered"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text", "p_ano_fim" integer, "p_direcao" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_global_filtered"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text", "p_ano_fim" integer, "p_direcao" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_global_filtered"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text", "p_ano_fim" integer, "p_direcao" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_global_filtered"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text", "p_ano_fim" integer, "p_direcao" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_global_filtered"("p_dimension" "text", "p_ano" integer, "p_mes" integer, "p_mes_fim" integer, "p_top_n" integer, "p_rank_by" "text", "p_filter_dim_1" "text", "p_filter_val_1" "text", "p_filter_dim_2" "text", "p_filter_val_2" "text", "p_filter_dim_3" "text", "p_filter_val_3" "text", "p_filter_dim_4" "text", "p_filter_val_4" "text", "p_filter_dim_5" "text", "p_filter_val_5" "text", "p_filter_dim_6" "text", "p_filter_val_6" "text", "p_ano_fim" integer, "p_direcao" "text") TO "service_role";


--
-- Name: FUNCTION "market_global_last_period"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_global_last_period"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_global_last_period"() TO "anon";
GRANT ALL ON FUNCTION "public"."market_global_last_period"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_global_last_period"() TO "service_role";


--
-- Name: FUNCTION "market_global_pareto"("p_direcao" "text", "p_ano" integer, "p_pais_base" "text", "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_global_pareto"("p_direcao" "text", "p_ano" integer, "p_pais_base" "text", "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_global_pareto"("p_direcao" "text", "p_ano" integer, "p_pais_base" "text", "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_global_pareto"("p_direcao" "text", "p_ano" integer, "p_pais_base" "text", "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_global_pareto"("p_direcao" "text", "p_ano" integer, "p_pais_base" "text", "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_global_pareto"("p_pais_base" "text", "p_direcao" "text", "p_dimension" "text", "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_global_pareto"("p_pais_base" "text", "p_direcao" "text", "p_dimension" "text", "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_global_pareto"("p_pais_base" "text", "p_direcao" "text", "p_dimension" "text", "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_global_pareto"("p_pais_base" "text", "p_direcao" "text", "p_dimension" "text", "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_global_pareto"("p_pais_base" "text", "p_direcao" "text", "p_dimension" "text", "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer, "p_mes_min" integer, "p_mes_max" integer, "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_global_time_series"("p_direcao" "text", "p_entities" "text"[], "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_global_time_series"("p_direcao" "text", "p_entities" "text"[], "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_global_time_series"("p_direcao" "text", "p_entities" "text"[], "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_global_time_series"("p_direcao" "text", "p_entities" "text"[], "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_global_time_series"("p_direcao" "text", "p_entities" "text"[], "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "market_global_time_series"("p_pais_base" "text", "p_direcao" "text", "p_dimension" "text", "p_top_n" integer, "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_global_time_series"("p_pais_base" "text", "p_direcao" "text", "p_dimension" "text", "p_top_n" integer, "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_global_time_series"("p_pais_base" "text", "p_direcao" "text", "p_dimension" "text", "p_top_n" integer, "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_global_time_series"("p_pais_base" "text", "p_direcao" "text", "p_dimension" "text", "p_top_n" integer, "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_global_time_series"("p_pais_base" "text", "p_direcao" "text", "p_dimension" "text", "p_top_n" integer, "p_hts_codes" "text"[], "p_ano_corte" integer, "p_ano_fim" integer) TO "service_role";


--
-- Name: FUNCTION "market_global_world_monthly"("p_direcao" "text", "p_ano_corte" integer, "p_ano_fim" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_global_world_monthly"("p_direcao" "text", "p_ano_corte" integer, "p_ano_fim" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_global_world_monthly"("p_direcao" "text", "p_ano_corte" integer, "p_ano_fim" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_global_world_monthly"("p_direcao" "text", "p_ano_corte" integer, "p_ano_fim" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_global_world_monthly"("p_direcao" "text", "p_ano_corte" integer, "p_ano_fim" integer) TO "service_role";


--
-- Name: FUNCTION "market_global_world_ranking"("p_dimension" "text", "p_direcao" "text", "p_ano_corte" integer, "p_ano_fim" integer, "p_top_n" integer, "p_filter_dim" "text", "p_filter_val" "text", "p_rank_by" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_global_world_ranking"("p_dimension" "text", "p_direcao" "text", "p_ano_corte" integer, "p_ano_fim" integer, "p_top_n" integer, "p_filter_dim" "text", "p_filter_val" "text", "p_rank_by" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_global_world_ranking"("p_dimension" "text", "p_direcao" "text", "p_ano_corte" integer, "p_ano_fim" integer, "p_top_n" integer, "p_filter_dim" "text", "p_filter_val" "text", "p_rank_by" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."market_global_world_ranking"("p_dimension" "text", "p_direcao" "text", "p_ano_corte" integer, "p_ano_fim" integer, "p_top_n" integer, "p_filter_dim" "text", "p_filter_val" "text", "p_rank_by" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_global_world_ranking"("p_dimension" "text", "p_direcao" "text", "p_ano_corte" integer, "p_ano_fim" integer, "p_top_n" integer, "p_filter_dim" "text", "p_filter_val" "text", "p_rank_by" "text") TO "service_role";


--
-- Name: FUNCTION "market_global_world_time_series"("p_dimension" "text", "p_direcao" "text", "p_top_n" integer, "p_ano_corte" integer, "p_ano_fim" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_global_world_time_series"("p_dimension" "text", "p_direcao" "text", "p_top_n" integer, "p_ano_corte" integer, "p_ano_fim" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_global_world_time_series"("p_dimension" "text", "p_direcao" "text", "p_top_n" integer, "p_ano_corte" integer, "p_ano_fim" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_global_world_time_series"("p_dimension" "text", "p_direcao" "text", "p_top_n" integer, "p_ano_corte" integer, "p_ano_fim" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_global_world_time_series"("p_dimension" "text", "p_direcao" "text", "p_top_n" integer, "p_ano_corte" integer, "p_ano_fim" integer) TO "service_role";


--
-- Name: FUNCTION "market_retail_stats"("p_group_by" "text", "p_categoria" "text", "p_pais_origem" "text", "p_nac_imp" "text", "p_tipo" "text", "p_fabricante" "text", "p_tam_garrafa" numeric, "p_fino_mesa" "text", "p_preco_min" numeric, "p_preco_max" numeric, "p_top_n" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."market_retail_stats"("p_group_by" "text", "p_categoria" "text", "p_pais_origem" "text", "p_nac_imp" "text", "p_tipo" "text", "p_fabricante" "text", "p_tam_garrafa" numeric, "p_fino_mesa" "text", "p_preco_min" numeric, "p_preco_max" numeric, "p_top_n" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."market_retail_stats"("p_group_by" "text", "p_categoria" "text", "p_pais_origem" "text", "p_nac_imp" "text", "p_tipo" "text", "p_fabricante" "text", "p_tam_garrafa" numeric, "p_fino_mesa" "text", "p_preco_min" numeric, "p_preco_max" numeric, "p_top_n" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."market_retail_stats"("p_group_by" "text", "p_categoria" "text", "p_pais_origem" "text", "p_nac_imp" "text", "p_tipo" "text", "p_fabricante" "text", "p_tam_garrafa" numeric, "p_fino_mesa" "text", "p_preco_min" numeric, "p_preco_max" numeric, "p_top_n" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."market_retail_stats"("p_group_by" "text", "p_categoria" "text", "p_pais_origem" "text", "p_nac_imp" "text", "p_tipo" "text", "p_fabricante" "text", "p_tam_garrafa" numeric, "p_fino_mesa" "text", "p_preco_min" numeric, "p_preco_max" numeric, "p_top_n" integer) TO "service_role";


--
-- Name: FUNCTION "notify_comment_reply"("p_parent_comment_id" "uuid", "p_actor_id" "uuid", "p_post_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."notify_comment_reply"("p_parent_comment_id" "uuid", "p_actor_id" "uuid", "p_post_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_comment_reply"("p_parent_comment_id" "uuid", "p_actor_id" "uuid", "p_post_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_comment_reply"("p_parent_comment_id" "uuid", "p_actor_id" "uuid", "p_post_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "notify_on_comment"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."notify_on_comment"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_on_comment"() TO "service_role";


--
-- Name: FUNCTION "notify_on_comment_like"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."notify_on_comment_like"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_on_comment_like"() TO "service_role";


--
-- Name: FUNCTION "notify_on_company_follow"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."notify_on_company_follow"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_on_company_follow"() TO "service_role";


--
-- Name: FUNCTION "notify_on_connection"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."notify_on_connection"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_on_connection"() TO "service_role";


--
-- Name: FUNCTION "notify_on_connection_accepted"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."notify_on_connection_accepted"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_on_connection_accepted"() TO "service_role";


--
-- Name: FUNCTION "notify_on_follow"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."notify_on_follow"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_on_follow"() TO "service_role";


--
-- Name: FUNCTION "notify_on_like"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."notify_on_like"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_on_like"() TO "service_role";


--
-- Name: FUNCTION "notify_on_market_comment"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."notify_on_market_comment"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_on_market_comment"() TO "service_role";


--
-- Name: FUNCTION "notify_on_market_like"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."notify_on_market_like"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_on_market_like"() TO "service_role";


--
-- Name: FUNCTION "prevent_profile_privilege_escalation"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."prevent_profile_privilege_escalation"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."prevent_profile_privilege_escalation"() TO "service_role";


--
-- Name: FUNCTION "record_article_view"("p_article_id" "uuid", "p_viewer_id" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."record_article_view"("p_article_id" "uuid", "p_viewer_id" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_article_view"("p_article_id" "uuid", "p_viewer_id" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."record_article_view"("p_article_id" "uuid", "p_viewer_id" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_article_view"("p_article_id" "uuid", "p_viewer_id" "text") TO "service_role";


--
-- Name: FUNCTION "refresh_market_ai_brasil_imports_entity_catalog"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."refresh_market_ai_brasil_imports_entity_catalog"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."refresh_market_ai_brasil_imports_entity_catalog"() TO "anon";
GRANT ALL ON FUNCTION "public"."refresh_market_ai_brasil_imports_entity_catalog"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."refresh_market_ai_brasil_imports_entity_catalog"() TO "service_role";


--
-- Name: FUNCTION "refresh_market_ai_brasil_imports_geography_catalog"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."refresh_market_ai_brasil_imports_geography_catalog"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."refresh_market_ai_brasil_imports_geography_catalog"() TO "anon";
GRANT ALL ON FUNCTION "public"."refresh_market_ai_brasil_imports_geography_catalog"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."refresh_market_ai_brasil_imports_geography_catalog"() TO "service_role";


--
-- Name: FUNCTION "renew_free_ia_credits_for_period"("p_user_id" "uuid", "p_monthly_credits" integer, "p_period_start" timestamp with time zone); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."renew_free_ia_credits_for_period"("p_user_id" "uuid", "p_monthly_credits" integer, "p_period_start" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."renew_free_ia_credits_for_period"("p_user_id" "uuid", "p_monthly_credits" integer, "p_period_start" timestamp with time zone) TO "anon";
GRANT ALL ON FUNCTION "public"."renew_free_ia_credits_for_period"("p_user_id" "uuid", "p_monthly_credits" integer, "p_period_start" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."renew_free_ia_credits_for_period"("p_user_id" "uuid", "p_monthly_credits" integer, "p_period_start" timestamp with time zone) TO "service_role";


--
-- Name: FUNCTION "search_knowledge_chunks"("query_embedding" "public"."vector", "match_count" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."search_knowledge_chunks"("query_embedding" "public"."vector", "match_count" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."search_knowledge_chunks"("query_embedding" "public"."vector", "match_count" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."search_knowledge_chunks"("query_embedding" "public"."vector", "match_count" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_knowledge_chunks"("query_embedding" "public"."vector", "match_count" integer) TO "service_role";


--
-- Name: FUNCTION "search_knowledge_chunks_semantic"("query_embedding" "public"."vector", "match_count" integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."search_knowledge_chunks_semantic"("query_embedding" "public"."vector", "match_count" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."search_knowledge_chunks_semantic"("query_embedding" "public"."vector", "match_count" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."search_knowledge_chunks_semantic"("query_embedding" "public"."vector", "match_count" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_knowledge_chunks_semantic"("query_embedding" "public"."vector", "match_count" integer) TO "service_role";


--
-- Name: FUNCTION "set_admin_role_updated_at"(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION "public"."set_admin_role_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_admin_role_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_admin_role_updated_at"() TO "service_role";


--
-- Name: FUNCTION "set_enterprise_interest_lead_updated_at"(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION "public"."set_enterprise_interest_lead_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_enterprise_interest_lead_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_enterprise_interest_lead_updated_at"() TO "service_role";


--
-- Name: FUNCTION "set_wine_cellar_updated_at"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."set_wine_cellar_updated_at"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_wine_cellar_updated_at"() TO "service_role";


--
-- Name: FUNCTION "sync_group_members_count"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."sync_group_members_count"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sync_group_members_count"() TO "anon";
GRANT ALL ON FUNCTION "public"."sync_group_members_count"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."sync_group_members_count"() TO "service_role";


--
-- Name: FUNCTION "sync_paid_plan_ai_credits"("p_user_id" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."sync_paid_plan_ai_credits"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sync_paid_plan_ai_credits"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."sync_paid_plan_ai_credits"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sync_paid_plan_ai_credits"("p_user_id" "uuid") TO "service_role";


--
-- Name: FUNCTION "transfer_company_ownership"("p_page_id" "uuid", "p_new_owner" "uuid", "p_old_owner" "uuid"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."transfer_company_ownership"("p_page_id" "uuid", "p_new_owner" "uuid", "p_old_owner" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."transfer_company_ownership"("p_page_id" "uuid", "p_new_owner" "uuid", "p_old_owner" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."transfer_company_ownership"("p_page_id" "uuid", "p_new_owner" "uuid", "p_old_owner" "uuid") TO "service_role";


--
-- Name: TABLE "admin_roles"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."admin_roles" TO "anon";
GRANT ALL ON TABLE "public"."admin_roles" TO "authenticated";
GRANT ALL ON TABLE "public"."admin_roles" TO "service_role";


--
-- Name: FUNCTION "update_admin_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_permissions" "text"[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."update_admin_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_permissions" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_admin_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_permissions" "text"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."update_admin_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_permissions" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_admin_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_permissions" "text"[]) TO "service_role";


--
-- Name: FUNCTION "update_comment_likes_count"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."update_comment_likes_count"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_comment_likes_count"() TO "service_role";


--
-- Name: FUNCTION "update_comments_count"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."update_comments_count"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_comments_count"() TO "service_role";


--
-- Name: FUNCTION "update_connections_count"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."update_connections_count"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_connections_count"() TO "service_role";


--
-- Name: FUNCTION "update_event_attendees_count"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."update_event_attendees_count"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_event_attendees_count"() TO "service_role";


--
-- Name: FUNCTION "update_follow_counts"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."update_follow_counts"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_follow_counts"() TO "service_role";


--
-- Name: FUNCTION "update_likes_count"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."update_likes_count"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_likes_count"() TO "service_role";


--
-- Name: FUNCTION "update_opportunity_applications_count"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."update_opportunity_applications_count"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_opportunity_applications_count"() TO "service_role";


--
-- Name: FUNCTION "update_opportunity_interests_count"(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."update_opportunity_interests_count"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_opportunity_interests_count"() TO "service_role";


--
-- Name: FUNCTION "wine_community_ratings"("p_ean" "text"); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION "public"."wine_community_ratings"("p_ean" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."wine_community_ratings"("p_ean" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."wine_community_ratings"("p_ean" "text") TO "service_role";


--
-- Name: TABLE "EXP_ARGENTINA"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."EXP_ARGENTINA" TO "anon";
GRANT ALL ON TABLE "public"."EXP_ARGENTINA" TO "authenticated";
GRANT ALL ON TABLE "public"."EXP_ARGENTINA" TO "service_role";


--
-- Name: TABLE "EXP_BRASIL"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."EXP_BRASIL" TO "anon";
GRANT ALL ON TABLE "public"."EXP_BRASIL" TO "authenticated";
GRANT ALL ON TABLE "public"."EXP_BRASIL" TO "service_role";


--
-- Name: TABLE "EXP_CHILE"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."EXP_CHILE" TO "anon";
GRANT ALL ON TABLE "public"."EXP_CHILE" TO "authenticated";
GRANT ALL ON TABLE "public"."EXP_CHILE" TO "service_role";


--
-- Name: TABLE "EXP_URUGUAI"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."EXP_URUGUAI" TO "anon";
GRANT ALL ON TABLE "public"."EXP_URUGUAI" TO "authenticated";
GRANT ALL ON TABLE "public"."EXP_URUGUAI" TO "service_role";


--
-- Name: TABLE "IMP_COLOMBIA"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."IMP_COLOMBIA" TO "anon";
GRANT ALL ON TABLE "public"."IMP_COLOMBIA" TO "authenticated";
GRANT ALL ON TABLE "public"."IMP_COLOMBIA" TO "service_role";


--
-- Name: TABLE "IMP_EQUADOR"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."IMP_EQUADOR" TO "anon";
GRANT ALL ON TABLE "public"."IMP_EQUADOR" TO "authenticated";
GRANT ALL ON TABLE "public"."IMP_EQUADOR" TO "service_role";


--
-- Name: TABLE "IMP_MEXICO"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."IMP_MEXICO" TO "anon";
GRANT ALL ON TABLE "public"."IMP_MEXICO" TO "authenticated";
GRANT ALL ON TABLE "public"."IMP_MEXICO" TO "service_role";


--
-- Name: TABLE "IMP_PANAMA"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."IMP_PANAMA" TO "anon";
GRANT ALL ON TABLE "public"."IMP_PANAMA" TO "authenticated";
GRANT ALL ON TABLE "public"."IMP_PANAMA" TO "service_role";


--
-- Name: TABLE "IMP_PERU"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."IMP_PERU" TO "anon";
GRANT ALL ON TABLE "public"."IMP_PERU" TO "authenticated";
GRANT ALL ON TABLE "public"."IMP_PERU" TO "service_role";


--
-- Name: TABLE "IMP_REPDOMINICANA"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."IMP_REPDOMINICANA" TO "anon";
GRANT ALL ON TABLE "public"."IMP_REPDOMINICANA" TO "authenticated";
GRANT ALL ON TABLE "public"."IMP_REPDOMINICANA" TO "service_role";


--
-- Name: TABLE "admin_invite_links"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."admin_invite_links" TO "anon";
GRANT ALL ON TABLE "public"."admin_invite_links" TO "authenticated";
GRANT ALL ON TABLE "public"."admin_invite_links" TO "service_role";


--
-- Name: TABLE "admin_role_permissions"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."admin_role_permissions" TO "anon";
GRANT ALL ON TABLE "public"."admin_role_permissions" TO "authenticated";
GRANT ALL ON TABLE "public"."admin_role_permissions" TO "service_role";


--
-- Name: TABLE "admin_user_roles"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."admin_user_roles" TO "anon";
GRANT ALL ON TABLE "public"."admin_user_roles" TO "authenticated";
GRANT ALL ON TABLE "public"."admin_user_roles" TO "service_role";


--
-- Name: TABLE "ai_credit_usage_log"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."ai_credit_usage_log" TO "anon";
GRANT ALL ON TABLE "public"."ai_credit_usage_log" TO "authenticated";
GRANT ALL ON TABLE "public"."ai_credit_usage_log" TO "service_role";


--
-- Name: TABLE "ai_ia_credits"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."ai_ia_credits" TO "anon";
GRANT ALL ON TABLE "public"."ai_ia_credits" TO "authenticated";
GRANT ALL ON TABLE "public"."ai_ia_credits" TO "service_role";


--
-- Name: TABLE "ai_search_credits"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."ai_search_credits" TO "anon";
GRANT ALL ON TABLE "public"."ai_search_credits" TO "authenticated";
GRANT ALL ON TABLE "public"."ai_search_credits" TO "service_role";


--
-- Name: TABLE "article_views"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."article_views" TO "anon";
GRANT ALL ON TABLE "public"."article_views" TO "authenticated";
GRANT ALL ON TABLE "public"."article_views" TO "service_role";


--
-- Name: TABLE "articles"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."articles" TO "anon";
GRANT ALL ON TABLE "public"."articles" TO "authenticated";
GRANT ALL ON TABLE "public"."articles" TO "service_role";


--
-- Name: TABLE "bi_exportadores"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."bi_exportadores" TO "anon";
GRANT ALL ON TABLE "public"."bi_exportadores" TO "authenticated";
GRANT ALL ON TABLE "public"."bi_exportadores" TO "service_role";


--
-- Name: TABLE "bi_exportadores_financeiro"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."bi_exportadores_financeiro" TO "anon";
GRANT ALL ON TABLE "public"."bi_exportadores_financeiro" TO "authenticated";
GRANT ALL ON TABLE "public"."bi_exportadores_financeiro" TO "service_role";


--
-- Name: TABLE "bi_importadores"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."bi_importadores" TO "anon";
GRANT ALL ON TABLE "public"."bi_importadores" TO "authenticated";
GRANT ALL ON TABLE "public"."bi_importadores" TO "service_role";


--
-- Name: TABLE "bi_produtores"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."bi_produtores" TO "anon";
GRANT ALL ON TABLE "public"."bi_produtores" TO "authenticated";
GRANT ALL ON TABLE "public"."bi_produtores" TO "service_role";


--
-- Name: TABLE "bi_reveal_credits"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."bi_reveal_credits" TO "anon";
GRANT ALL ON TABLE "public"."bi_reveal_credits" TO "authenticated";
GRANT ALL ON TABLE "public"."bi_reveal_credits" TO "service_role";


--
-- Name: TABLE "bi_reveal_log"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."bi_reveal_log" TO "anon";
GRANT ALL ON TABLE "public"."bi_reveal_log" TO "authenticated";
GRANT ALL ON TABLE "public"."bi_reveal_log" TO "service_role";


--
-- Name: TABLE "bookmarks"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."bookmarks" TO "anon";
GRANT ALL ON TABLE "public"."bookmarks" TO "authenticated";
GRANT ALL ON TABLE "public"."bookmarks" TO "service_role";


--
-- Name: TABLE "bug_reports"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."bug_reports" TO "anon";
GRANT ALL ON TABLE "public"."bug_reports" TO "authenticated";
GRANT ALL ON TABLE "public"."bug_reports" TO "service_role";


--
-- Name: TABLE "campaign_visits"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."campaign_visits" TO "anon";
GRANT ALL ON TABLE "public"."campaign_visits" TO "authenticated";
GRANT ALL ON TABLE "public"."campaign_visits" TO "service_role";


--
-- Name: TABLE "certification_requests"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."certification_requests" TO "anon";
GRANT ALL ON TABLE "public"."certification_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."certification_requests" TO "service_role";


--
-- Name: TABLE "comment_likes"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."comment_likes" TO "anon";
GRANT ALL ON TABLE "public"."comment_likes" TO "authenticated";
GRANT ALL ON TABLE "public"."comment_likes" TO "service_role";


--
-- Name: TABLE "comments"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."comments" TO "anon";
GRANT ALL ON TABLE "public"."comments" TO "authenticated";
GRANT ALL ON TABLE "public"."comments" TO "service_role";


--
-- Name: TABLE "company_follows"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."company_follows" TO "anon";
GRANT ALL ON TABLE "public"."company_follows" TO "authenticated";
GRANT ALL ON TABLE "public"."company_follows" TO "service_role";


--
-- Name: TABLE "company_page_admins"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."company_page_admins" TO "anon";
GRANT ALL ON TABLE "public"."company_page_admins" TO "authenticated";
GRANT ALL ON TABLE "public"."company_page_admins" TO "service_role";


--
-- Name: TABLE "company_pages"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."company_pages" TO "anon";
GRANT ALL ON TABLE "public"."company_pages" TO "authenticated";
GRANT ALL ON TABLE "public"."company_pages" TO "service_role";


--
-- Name: TABLE "company_products"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."company_products" TO "anon";
GRANT ALL ON TABLE "public"."company_products" TO "authenticated";
GRANT ALL ON TABLE "public"."company_products" TO "service_role";


--
-- Name: TABLE "connections"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."connections" TO "anon";
GRANT ALL ON TABLE "public"."connections" TO "authenticated";
GRANT ALL ON TABLE "public"."connections" TO "service_role";


--
-- Name: TABLE "conversation_participants"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."conversation_participants" TO "anon";
GRANT ALL ON TABLE "public"."conversation_participants" TO "authenticated";
GRANT ALL ON TABLE "public"."conversation_participants" TO "service_role";


--
-- Name: TABLE "conversations"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."conversations" TO "anon";
GRANT ALL ON TABLE "public"."conversations" TO "authenticated";
GRANT ALL ON TABLE "public"."conversations" TO "service_role";


--
-- Name: TABLE "crash_reports"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."crash_reports" TO "anon";
GRANT ALL ON TABLE "public"."crash_reports" TO "authenticated";
GRANT ALL ON TABLE "public"."crash_reports" TO "service_role";


--
-- Name: TABLE "credit_packages"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."credit_packages" TO "anon";
GRANT ALL ON TABLE "public"."credit_packages" TO "authenticated";
GRANT ALL ON TABLE "public"."credit_packages" TO "service_role";


--
-- Name: TABLE "credit_purchase_log"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."credit_purchase_log" TO "anon";
GRANT ALL ON TABLE "public"."credit_purchase_log" TO "authenticated";
GRANT ALL ON TABLE "public"."credit_purchase_log" TO "service_role";


--
-- Name: SEQUENCE "credit_purchase_log_id_seq"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE "public"."credit_purchase_log_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."credit_purchase_log_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."credit_purchase_log_id_seq" TO "service_role";


--
-- Name: TABLE "enterprise_interest_leads"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."enterprise_interest_leads" TO "service_role";


--
-- Name: TABLE "event_attendees"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."event_attendees" TO "anon";
GRANT ALL ON TABLE "public"."event_attendees" TO "authenticated";
GRANT ALL ON TABLE "public"."event_attendees" TO "service_role";


--
-- Name: TABLE "event_registrations"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."event_registrations" TO "anon";
GRANT ALL ON TABLE "public"."event_registrations" TO "authenticated";
GRANT ALL ON TABLE "public"."event_registrations" TO "service_role";


--
-- Name: SEQUENCE "event_registrations_id_seq"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE "public"."event_registrations_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."event_registrations_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."event_registrations_id_seq" TO "service_role";


--
-- Name: TABLE "events"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."events" TO "anon";
GRANT ALL ON TABLE "public"."events" TO "authenticated";
GRANT ALL ON TABLE "public"."events" TO "service_role";


--
-- Name: TABLE "feature_flags"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."feature_flags" TO "anon";
GRANT ALL ON TABLE "public"."feature_flags" TO "authenticated";
GRANT ALL ON TABLE "public"."feature_flags" TO "service_role";


--
-- Name: TABLE "follows"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."follows" TO "anon";
GRANT ALL ON TABLE "public"."follows" TO "authenticated";
GRANT ALL ON TABLE "public"."follows" TO "service_role";


--
-- Name: TABLE "group_members"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."group_members" TO "anon";
GRANT ALL ON TABLE "public"."group_members" TO "authenticated";
GRANT ALL ON TABLE "public"."group_members" TO "service_role";


--
-- Name: TABLE "group_message_clears"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."group_message_clears" TO "anon";
GRANT ALL ON TABLE "public"."group_message_clears" TO "authenticated";
GRANT ALL ON TABLE "public"."group_message_clears" TO "service_role";


--
-- Name: TABLE "group_mutes"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."group_mutes" TO "anon";
GRANT ALL ON TABLE "public"."group_mutes" TO "authenticated";
GRANT ALL ON TABLE "public"."group_mutes" TO "service_role";


--
-- Name: TABLE "groups"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."groups" TO "anon";
GRANT ALL ON TABLE "public"."groups" TO "authenticated";
GRANT ALL ON TABLE "public"."groups" TO "service_role";


--
-- Name: TABLE "knowledge_chunks"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."knowledge_chunks" TO "anon";
GRANT ALL ON TABLE "public"."knowledge_chunks" TO "authenticated";
GRANT ALL ON TABLE "public"."knowledge_chunks" TO "service_role";


--
-- Name: TABLE "knowledge_docs"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."knowledge_docs" TO "anon";
GRANT ALL ON TABLE "public"."knowledge_docs" TO "authenticated";
GRANT ALL ON TABLE "public"."knowledge_docs" TO "service_role";


--
-- Name: TABLE "likes"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."likes" TO "anon";
GRANT ALL ON TABLE "public"."likes" TO "authenticated";
GRANT ALL ON TABLE "public"."likes" TO "service_role";


--
-- Name: TABLE "market_ai_access_grants"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_ai_access_grants" TO "service_role";


--
-- Name: TABLE "market_ai_audit_findings"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_ai_audit_findings" TO "service_role";


--
-- Name: TABLE "market_ai_brasil_imports_entity_aliases"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_ai_brasil_imports_entity_aliases" TO "anon";
GRANT ALL ON TABLE "public"."market_ai_brasil_imports_entity_aliases" TO "authenticated";
GRANT ALL ON TABLE "public"."market_ai_brasil_imports_entity_aliases" TO "service_role";


--
-- Name: TABLE "market_ai_brasil_imports_entity_catalog"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_ai_brasil_imports_entity_catalog" TO "anon";
GRANT ALL ON TABLE "public"."market_ai_brasil_imports_entity_catalog" TO "authenticated";
GRANT ALL ON TABLE "public"."market_ai_brasil_imports_entity_catalog" TO "service_role";


--
-- Name: TABLE "market_ai_brasil_imports_geography_catalog"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_ai_brasil_imports_geography_catalog" TO "anon";
GRANT ALL ON TABLE "public"."market_ai_brasil_imports_geography_catalog" TO "authenticated";
GRANT ALL ON TABLE "public"."market_ai_brasil_imports_geography_catalog" TO "service_role";


--
-- Name: TABLE "market_ai_feedback"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_ai_feedback" TO "anon";
GRANT ALL ON TABLE "public"."market_ai_feedback" TO "authenticated";
GRANT ALL ON TABLE "public"."market_ai_feedback" TO "service_role";


--
-- Name: TABLE "market_ai_knowledge_documents"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_ai_knowledge_documents" TO "service_role";


--
-- Name: TABLE "market_ai_messages"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_ai_messages" TO "anon";
GRANT ALL ON TABLE "public"."market_ai_messages" TO "authenticated";
GRANT ALL ON TABLE "public"."market_ai_messages" TO "service_role";


--
-- Name: TABLE "market_ai_missed_searches"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_ai_missed_searches" TO "anon";
GRANT ALL ON TABLE "public"."market_ai_missed_searches" TO "authenticated";
GRANT ALL ON TABLE "public"."market_ai_missed_searches" TO "service_role";


--
-- Name: TABLE "market_ai_sessions"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_ai_sessions" TO "anon";
GRANT ALL ON TABLE "public"."market_ai_sessions" TO "authenticated";
GRANT ALL ON TABLE "public"."market_ai_sessions" TO "service_role";


--
-- Name: TABLE "market_brasil_imports"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_brasil_imports" TO "anon";
GRANT ALL ON TABLE "public"."market_brasil_imports" TO "authenticated";
GRANT ALL ON TABLE "public"."market_brasil_imports" TO "service_role";


--
-- Name: TABLE "market_brasil_imports_backup_202606"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_brasil_imports_backup_202606" TO "anon";
GRANT ALL ON TABLE "public"."market_brasil_imports_backup_202606" TO "authenticated";
GRANT ALL ON TABLE "public"."market_brasil_imports_backup_202606" TO "service_role";


--
-- Name: TABLE "market_brasil_imports_candidate_202606"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_brasil_imports_candidate_202606" TO "anon";
GRANT ALL ON TABLE "public"."market_brasil_imports_candidate_202606" TO "authenticated";
GRANT ALL ON TABLE "public"."market_brasil_imports_candidate_202606" TO "service_role";


--
-- Name: TABLE "market_brasil_imports_staging_202606"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_brasil_imports_staging_202606" TO "anon";
GRANT ALL ON TABLE "public"."market_brasil_imports_staging_202606" TO "authenticated";
GRANT ALL ON TABLE "public"."market_brasil_imports_staging_202606" TO "service_role";


--
-- Name: TABLE "market_brasil_retail"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_brasil_retail" TO "anon";
GRANT ALL ON TABLE "public"."market_brasil_retail" TO "authenticated";
GRANT ALL ON TABLE "public"."market_brasil_retail" TO "service_role";


--
-- Name: TABLE "market_comment_likes"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_comment_likes" TO "anon";
GRANT ALL ON TABLE "public"."market_comment_likes" TO "authenticated";
GRANT ALL ON TABLE "public"."market_comment_likes" TO "service_role";


--
-- Name: TABLE "market_global"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_global" TO "anon";
GRANT ALL ON TABLE "public"."market_global" TO "authenticated";
GRANT ALL ON TABLE "public"."market_global" TO "service_role";


--
-- Name: TABLE "market_overview"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_overview" TO "anon";
GRANT ALL ON TABLE "public"."market_overview" TO "authenticated";
GRANT ALL ON TABLE "public"."market_overview" TO "service_role";


--
-- Name: TABLE "market_permissions"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_permissions" TO "anon";
GRANT ALL ON TABLE "public"."market_permissions" TO "authenticated";
GRANT ALL ON TABLE "public"."market_permissions" TO "service_role";


--
-- Name: TABLE "market_post_comments"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_post_comments" TO "anon";
GRANT ALL ON TABLE "public"."market_post_comments" TO "authenticated";
GRANT ALL ON TABLE "public"."market_post_comments" TO "service_role";


--
-- Name: TABLE "market_post_likes"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_post_likes" TO "anon";
GRANT ALL ON TABLE "public"."market_post_likes" TO "authenticated";
GRANT ALL ON TABLE "public"."market_post_likes" TO "service_role";


--
-- Name: TABLE "market_post_poll_votes"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_post_poll_votes" TO "anon";
GRANT ALL ON TABLE "public"."market_post_poll_votes" TO "authenticated";
GRANT ALL ON TABLE "public"."market_post_poll_votes" TO "service_role";


--
-- Name: TABLE "market_posts"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_posts" TO "anon";
GRANT ALL ON TABLE "public"."market_posts" TO "authenticated";
GRANT ALL ON TABLE "public"."market_posts" TO "service_role";


--
-- Name: TABLE "market_presentations"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."market_presentations" TO "anon";
GRANT ALL ON TABLE "public"."market_presentations" TO "authenticated";
GRANT ALL ON TABLE "public"."market_presentations" TO "service_role";


--
-- Name: TABLE "message_reactions"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."message_reactions" TO "anon";
GRANT ALL ON TABLE "public"."message_reactions" TO "authenticated";
GRANT ALL ON TABLE "public"."message_reactions" TO "service_role";


--
-- Name: TABLE "messages"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."messages" TO "anon";
GRANT ALL ON TABLE "public"."messages" TO "authenticated";
GRANT ALL ON TABLE "public"."messages" TO "service_role";


--
-- Name: TABLE "notification_broadcasts"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."notification_broadcasts" TO "anon";
GRANT ALL ON TABLE "public"."notification_broadcasts" TO "authenticated";
GRANT ALL ON TABLE "public"."notification_broadcasts" TO "service_role";


--
-- Name: TABLE "notifications"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."notifications" TO "anon";
GRANT ALL ON TABLE "public"."notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."notifications" TO "service_role";


--
-- Name: TABLE "opportunities"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."opportunities" TO "anon";
GRANT ALL ON TABLE "public"."opportunities" TO "authenticated";
GRANT ALL ON TABLE "public"."opportunities" TO "service_role";


--
-- Name: TABLE "opportunity_applications"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."opportunity_applications" TO "anon";
GRANT ALL ON TABLE "public"."opportunity_applications" TO "authenticated";
GRANT ALL ON TABLE "public"."opportunity_applications" TO "service_role";


--
-- Name: TABLE "opportunity_saves"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."opportunity_saves" TO "anon";
GRANT ALL ON TABLE "public"."opportunity_saves" TO "authenticated";
GRANT ALL ON TABLE "public"."opportunity_saves" TO "service_role";


--
-- Name: TABLE "partner_territories"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."partner_territories" TO "anon";
GRANT ALL ON TABLE "public"."partner_territories" TO "authenticated";
GRANT ALL ON TABLE "public"."partner_territories" TO "service_role";


--
-- Name: TABLE "plans"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."plans" TO "anon";
GRANT ALL ON TABLE "public"."plans" TO "authenticated";
GRANT ALL ON TABLE "public"."plans" TO "service_role";


--
-- Name: TABLE "post_hidden"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."post_hidden" TO "anon";
GRANT ALL ON TABLE "public"."post_hidden" TO "authenticated";
GRANT ALL ON TABLE "public"."post_hidden" TO "service_role";


--
-- Name: TABLE "posts"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."posts" TO "anon";
GRANT ALL ON TABLE "public"."posts" TO "authenticated";
GRANT ALL ON TABLE "public"."posts" TO "service_role";


--
-- Name: TABLE "profile_views"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."profile_views" TO "anon";
GRANT ALL ON TABLE "public"."profile_views" TO "authenticated";
GRANT ALL ON TABLE "public"."profile_views" TO "service_role";


--
-- Name: TABLE "push_notification_logs"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."push_notification_logs" TO "anon";
GRANT ALL ON TABLE "public"."push_notification_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."push_notification_logs" TO "service_role";


--
-- Name: TABLE "push_tokens"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."push_tokens" TO "anon";
GRANT ALL ON TABLE "public"."push_tokens" TO "authenticated";
GRANT ALL ON TABLE "public"."push_tokens" TO "service_role";


--
-- Name: TABLE "reports"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."reports" TO "anon";
GRANT ALL ON TABLE "public"."reports" TO "authenticated";
GRANT ALL ON TABLE "public"."reports" TO "service_role";


--
-- Name: TABLE "slides"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."slides" TO "anon";
GRANT ALL ON TABLE "public"."slides" TO "authenticated";
GRANT ALL ON TABLE "public"."slides" TO "service_role";


--
-- Name: TABLE "stories"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."stories" TO "anon";
GRANT ALL ON TABLE "public"."stories" TO "authenticated";
GRANT ALL ON TABLE "public"."stories" TO "service_role";


--
-- Name: TABLE "story_likes"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."story_likes" TO "anon";
GRANT ALL ON TABLE "public"."story_likes" TO "authenticated";
GRANT ALL ON TABLE "public"."story_likes" TO "service_role";


--
-- Name: TABLE "story_views"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."story_views" TO "anon";
GRANT ALL ON TABLE "public"."story_views" TO "authenticated";
GRANT ALL ON TABLE "public"."story_views" TO "service_role";


--
-- Name: TABLE "support_messages"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."support_messages" TO "anon";
GRANT ALL ON TABLE "public"."support_messages" TO "authenticated";
GRANT ALL ON TABLE "public"."support_messages" TO "service_role";


--
-- Name: TABLE "user_badges"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."user_badges" TO "anon";
GRANT ALL ON TABLE "public"."user_badges" TO "authenticated";
GRANT ALL ON TABLE "public"."user_badges" TO "service_role";


--
-- Name: TABLE "user_blocks"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."user_blocks" TO "anon";
GRANT ALL ON TABLE "public"."user_blocks" TO "authenticated";
GRANT ALL ON TABLE "public"."user_blocks" TO "service_role";


--
-- Name: TABLE "user_unlocked_slides"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."user_unlocked_slides" TO "anon";
GRANT ALL ON TABLE "public"."user_unlocked_slides" TO "authenticated";
GRANT ALL ON TABLE "public"."user_unlocked_slides" TO "service_role";


--
-- Name: TABLE "web_push_subscriptions"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."web_push_subscriptions" TO "anon";
GRANT ALL ON TABLE "public"."web_push_subscriptions" TO "authenticated";
GRANT ALL ON TABLE "public"."web_push_subscriptions" TO "service_role";


--
-- Name: TABLE "wine_cellar"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."wine_cellar" TO "anon";
GRANT ALL ON TABLE "public"."wine_cellar" TO "authenticated";
GRANT ALL ON TABLE "public"."wine_cellar" TO "service_role";


--
-- Name: TABLE "wine_imports"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."wine_imports" TO "anon";
GRANT ALL ON TABLE "public"."wine_imports" TO "authenticated";
GRANT ALL ON TABLE "public"."wine_imports" TO "service_role";


--
-- Name: SEQUENCE "wine_imports_id_seq"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE "public"."wine_imports_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."wine_imports_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."wine_imports_id_seq" TO "service_role";


--
-- Name: TABLE "wine_price_list"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."wine_price_list" TO "anon";
GRANT ALL ON TABLE "public"."wine_price_list" TO "authenticated";
GRANT ALL ON TABLE "public"."wine_price_list" TO "service_role";


--
-- Name: TABLE "wine_reviews"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."wine_reviews" TO "anon";
GRANT ALL ON TABLE "public"."wine_reviews" TO "authenticated";
GRANT ALL ON TABLE "public"."wine_reviews" TO "service_role";


--
-- Name: TABLE "wines"; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE "public"."wines" TO "anon";
GRANT ALL ON TABLE "public"."wines" TO "authenticated";
GRANT ALL ON TABLE "public"."wines" TO "service_role";


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE "supabase_admin" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "supabase_admin" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "supabase_admin" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "supabase_admin" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE "supabase_admin" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "supabase_admin" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "supabase_admin" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "supabase_admin" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE "supabase_admin" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "supabase_admin" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "supabase_admin" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "supabase_admin" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";


--
-- PostgreSQL database dump complete
--

