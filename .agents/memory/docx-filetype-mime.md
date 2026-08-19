---
name: DOCX file-type detection
description: Validating uploaded DOCX bytes before text extraction in the Market AI document workflow.
---

When validating a DOCX with `file-type`, require the DOCX Office MIME (`application/vnd.openxmlformats-officedocument.wordprocessingml.document`), not the generic ZIP MIME.

**Why:** DOCX is ZIP-based, but `file-type` recognizes valid Office containers with their specific MIME. Accepting only `application/zip` rejects valid DOCX files; accepting generic ZIPs would let unrelated archives reach the Word parser.

**How to apply:** Compare the storage record’s declared MIME with the detected MIME before extraction. Keep the validation helper unit-tested for a valid DOCX MIME and a rejected generic ZIP.