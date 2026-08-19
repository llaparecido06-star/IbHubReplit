---
name: PDF parsing runtime dependency
description: Preventing API startup crashes when extracting PDFs with pdf-parse in the bundled Node server.
---

When using `pdf-parse` 2.x in the API server, declare `@napi-rs/canvas` as a direct API dependency.

**Why:** The parser loads PDF.js during server startup. In the pnpm monorepo, PDF.js cannot resolve the optional canvas package unless it is a direct dependency, so `DOMMatrix` is absent and the whole API crashes before serving requests.

**How to apply:** Keep the canvas package with the API whenever its PDF extraction module is imported. After upgrading either package, restart the API workflow and check startup logs rather than relying only on typecheck.