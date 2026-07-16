-- ibhub — Migração v84: Enforce is_public na RLS de profiles e posts
-- Execute no SQL Editor do Supabase (dashboard.supabase.com → SQL Editor).
--
-- Objetivo: Honrar a configuração de privacidade is_public do usuário nas
-- políticas de Row Level Security, impedindo que perfis e publicações de
-- usuários que optaram por ocultar sua presença sejam lidos anonimamente
-- (seja via aplicativo ou consultas diretas ao Supabase).

-- ─── profiles ───────────────────────────────────────────────────────────────
-- Remove a política permissiva existente e substitui por uma que respeita is_public.
drop policy if exists "profiles_select" on public.profiles;

create policy "profiles_select" on public.profiles
  for select using (
    -- perfil público: visível a todos
    is_public = true
    -- próprio usuário sempre vê seu perfil (independente de is_public)
    or auth.uid() = id
    -- admins sempre visualizam todos os perfis
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.is_admin = true
    )
  );

-- ─── posts ───────────────────────────────────────────────────────────────────
-- Posts só são visíveis se o autor tiver perfil público, ou se o leitor for
-- o próprio autor ou um admin.
drop policy if exists "posts_select" on public.posts;

create policy "posts_select" on public.posts
  for select using (
    exists (
      select 1 from public.profiles p
      where p.id = posts.user_id
        and (
          p.is_public = true
          or auth.uid() = p.id
          or exists (
            select 1 from public.profiles admin_p
            where admin_p.id = auth.uid() and admin_p.is_admin = true
          )
        )
    )
  );
