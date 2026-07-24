-- ═══════════════════════════════════════════════════════════════════════════
-- Migration v87 — Fix trigger handle_new_user (username único + signup 500)
-- Execute no Supabase Dashboard → SQL Editor
-- Seguro para rodar mais de uma vez (CREATE OR REPLACE).
-- ═══════════════════════════════════════════════════════════════════════════
--
-- Problema: quando dois usuários geram o mesmo username base
-- (ex: "João Silva" e "João Silveira" → ambos produzem "joaosilva"),
-- o INSERT falha com violação de profiles_username_key.
-- Como o trigger roda dentro da transação de auth.users,
-- a transação inteira aborta → /auth/v1/signup retorna 500.
--
-- Solução: loop que adiciona sufixo numérico crescente até encontrar
-- um username disponível. Limita a base a 30 chars para não explodir o campo.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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

-- Garante que o trigger existe (não é substituído, apenas o DROP IF EXISTS
-- antes garante idempotência)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Verificação: mostra a definição atual do trigger
SELECT trigger_name, event_manipulation, action_timing
FROM information_schema.triggers
WHERE trigger_name = 'on_auth_user_created';
