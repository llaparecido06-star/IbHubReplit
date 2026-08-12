---
name: API server artifact paths routing
description: The artifact.toml `paths` array controls which URL prefixes Replit routes to the API server vs. the static file handler in production.
---

# API Server Artifact Paths Routing

## The Rule
Every URL prefix that must reach the Express app in production **must be listed in `artifacts/api-server/.replit-artifact/artifact.toml`** under `services[].paths`. Any prefix NOT in that list is served by the meta-sidecar's static file handler (web SPA `index.html` fallback) and never reaches Express.

**Current paths (as of this session):**
```toml
paths = ["/api", "/post", "/artigo"]
```

**Why:** The Replit meta-sidecar reads `artifact.toml` at deploy time to build its routing table. Static artifacts (web SPA) have a wildcard SPA rewrite (`/*` → `/index.html`), so they catch everything not explicitly forwarded to a runnable service.

## How to Apply
- Adding a new Express route that needs to be publicly reachable (share links, webhooks, etc.)? Add its prefix to `paths` in `artifact.toml` AND update via `verifyAndReplaceArtifactToml` (never direct edit).
- Diagnosing "route works in dev but returns default index.html in production": check if the prefix is missing from `paths`.
- The `/post` prefix is how `/post/:id` OG share previews reach Express. Same pattern needed for any new share-link route.

## Diagnostic Signal
Static handler response (wrong): `accept-ranges: bytes`, `last-modified`, no `cache-control`, no CORS headers.
Express response (correct): `access-control-allow-credentials`, `cache-control`, `etag: W/"..."`, Helmet headers.
