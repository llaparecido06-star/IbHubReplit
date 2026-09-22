---
name: Brasil 360 visual ingestion
description: Durable safety and provenance rules for extracting charts and tables from IdealBI PDF reports.
---

PDF ingestion combines page-aware text chunks with bounded visual transcriptions of likely chart/table pages. Source hashes must be bound to every authentic page where identical content appears, and answers must cite exactly one matching page for page-derived evidence.

**Why:** A synchronous in-process PDF render can outlive the request budget, repeated content can share a hash across pages, and text-heavy reports can consume all chunk capacity before visual evidence is indexed.

**How to apply:** Render selected pages in a terminable worker with an absolute resolved module URL, enforce overall and per-provider deadlines, reserve both character and chunk capacity for visual evidence, isolate document content from model instructions, and reprocess existing PDFs after extractor changes.