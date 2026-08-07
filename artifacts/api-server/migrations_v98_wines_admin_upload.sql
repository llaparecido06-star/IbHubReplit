-- ============================================================
-- v98 — Marcar vinhos enviados via admin como "is_admin_upload"
-- Execute no SQL Editor do Supabase.
-- ============================================================

-- 1. Adicionar coluna
ALTER TABLE wines
  ADD COLUMN IF NOT EXISTS is_admin_upload BOOLEAN NOT NULL DEFAULT false;

-- 2. Marcar todos os vinhos existentes como admin-upload
--    (todos foram cadastrados via painel admin ou import oficial)
UPDATE wines SET is_admin_upload = true;

-- 3. Índice para filtragem rápida (opcional mas útil)
CREATE INDEX IF NOT EXISTS wines_is_admin_upload_idx ON wines (is_admin_upload);
