---
name: Market AI knowledge schema
description: Actual Supabase column names for the pre-existing Ideal 360 knowledge tables.
---

The pre-existing `knowledge_docs` table stores document title/body as `name` and `content_text`; it does not have generic `title` or `content` fields. It also accepts the later-added `source_document_id`. Related `knowledge_chunks` uses `doc_id`, `chunk_index`, `content`, and `embedding`.

**Why:** The document-management migration only links an existing knowledge table; it does not define its original content columns. Assuming generic field names causes a runtime PostgREST schema-cache error after an otherwise successful upload and embedding pass.

**How to apply:** Before changing Ideal 360 indexing, query the configured Supabase OpenAPI catalog or inspect the existing table definition. Use the physical names above for document inserts and retain the current chunk fields.