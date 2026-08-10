---
name: Artigos (blog) feature
description: Durable decisions for the wine-market Artigos feature (permissions, covers, migration naming)
---
- Migration file numbering in artifacts/api-server is NOT sequential-safe: v91 was reused by wine hub, so Artigos shipped as `migrations_v99_articles.sql`. Always `ls migrations_v*` before naming a new one.
- Articles writes go only through the API server (service role); RLS SELECT policy exposes only published rows — drafts are served by the API, which resolves the profiles.id<->user_id aliasing.
- **Why:** legacy accounts have profile.id != auth.uid; a `author_id = auth.uid()` draft policy would be misleading for them.
- Cover images: server accepts `cover_url` only if it starts with `<SUPABASE_URL>/storage/v1/object/public/article-covers/` (anti-SSRF/tracking). Any new user-supplied image URL field should follow the same rule.
- Non-admin PATCH on an article re-checks current publish entitlements against the article's resulting identity, so revoking `can_post_articles` immediately blocks edits/publishes.
