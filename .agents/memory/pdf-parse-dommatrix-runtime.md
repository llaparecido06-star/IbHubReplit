---
name: PDF parsing runtime dependency
description: Preventing API startup crashes when extracting PDFs with pdf-parse in the bundled Node server.
---

When using `pdf-parse` 2.x in the API server, declare `@napi-rs/canvas` as a direct API dependency and copy `pdf.worker.mjs` beside the bundled server entrypoint during build.

**Why:** The parser loads PDF.js during server startup. In the pnpm monorepo, PDF.js cannot resolve the optional canvas package unless it is a direct dependency, so `DOMMatrix` is absent and the whole API crashes before serving requests. Its worker is dynamically resolved relative to the bundle and is not copied by esbuild, causing PDF extraction to fail with a missing fake-worker module in production.

**How to apply:** Keep the canvas package with the API whenever its PDF extraction module is imported, and copy the package worker to the output directory after bundling. After upgrading either package, run an actual PDF text extraction against the built worker and restart the API workflow rather than relying only on typecheck.