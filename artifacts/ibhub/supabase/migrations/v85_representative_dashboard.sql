-- ibhub — Migração v85: Painel de Representantes e Embaixadores
-- Execute no Supabase Dashboard → SQL Editor.
--
-- Esta migração garante que a tabela user_badges suporta os papéis
-- 'representante' e 'embaixador' com uma constraint de unicidade
-- por (user_id, badge_key) para que o upsert no endpoint
-- POST /api/admin/roles funcione corretamente.

-- ─── 1. Garantir que user_badges tem constraint de unicidade ─────────────────
-- O endpoint POST /api/admin/roles usa upsert com onConflict: "user_id,badge_key"
-- Cria o índice único caso ainda não exista.
CREATE UNIQUE INDEX IF NOT EXISTS user_badges_user_id_badge_key_unique
  ON public.user_badges (user_id, badge_key);

-- ─── 2. Garantir que os badge_definitions existem ────────────────────────────
-- Insere as definições caso ainda não existam (idempotente).
INSERT INTO public.badge_definitions (key, label, description, icon, sort_order, is_active)
SELECT key, label, description, icon, sort_order, true
FROM (VALUES
  ('representante', 'Representante', 'Representante oficial da plataforma', '🎖️', 10, true),
  ('embaixador',    'Embaixador',    'Embaixador da Rede do Vinho',          '🌍', 20, true)
) AS v(key, label, description, icon, sort_order, is_active)
WHERE NOT EXISTS (
  SELECT 1 FROM public.badge_definitions WHERE key = v.key
)
ON CONFLICT DO NOTHING;
