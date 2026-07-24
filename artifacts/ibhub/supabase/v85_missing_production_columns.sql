-- ═══════════════════════════════════════════════════════════════════════════
-- Migration v85 — Adiciona colunas ausentes no banco de produção
-- Execute no Supabase Dashboard → SQL Editor
-- Seguro para rodar mais de uma vez (usa IF NOT EXISTS / COALESCE).
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. conversations.avatar_url ───────────────────────────────────────────
-- Usada pelo endpoint GET /api/messages/conversations para exibir o ícone
-- de grupos e conversas com identidade de página de empresa.
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS avatar_url text;

-- ── 2. posts.parent_id ────────────────────────────────────────────────────
-- Usada pelas páginas de busca (web + mobile) para filtrar apenas posts
-- raiz (.is("parent_id", null)), excluindo respostas e reposts.
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS parent_id uuid
    REFERENCES public.posts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_posts_parent_id
  ON public.posts (parent_id)
  WHERE parent_id IS NOT NULL;

-- ── 3. groups.members_count ───────────────────────────────────────────────
-- Usada pelas páginas de busca para exibir "N membros" no card do grupo.
-- Backfill conta as linhas de group_members com role IN ('member','owner','moderator').
ALTER TABLE public.groups
  ADD COLUMN IF NOT EXISTS members_count integer NOT NULL DEFAULT 0;

-- Backfill do valor atual para grupos já existentes
UPDATE public.groups g
SET members_count = (
  SELECT COUNT(*)
  FROM public.group_members gm
  WHERE gm.group_id = g.id
    AND gm.role IN ('member', 'owner', 'moderator', 'admin')
)
WHERE members_count = 0;

-- Trigger para manter members_count atualizado automaticamente
CREATE OR REPLACE FUNCTION public.sync_group_members_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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

DROP TRIGGER IF EXISTS trg_sync_group_members_count ON public.group_members;
CREATE TRIGGER trg_sync_group_members_count
  AFTER INSERT OR UPDATE OF role OR DELETE
  ON public.group_members
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_group_members_count();

-- ── 4. Permissões de sync_group_members_count (nova trigger function) ────────
-- Funções trigger não devem ser executáveis via REST por anon/authenticated.
-- CREATE OR REPLACE reseta para PUBLIC, então revogamos explicitamente.
REVOKE EXECUTE ON FUNCTION public.sync_group_members_count() FROM PUBLIC;
