---
name: Continuidade do ibhub
description: Metas aprovadas de perda de dados, recuperação e separação dos backups por fonte.
---

O ibhub adota política equilibrada: Supabase Postgres com RPO máximo de 1 hora; Supabase Storage e Replit App Storage com RPO máximo de 24 horas; RTO máximo de 4 horas para todos.

**Why:** Backups diários do banco podem perder 24 horas e não atendem à meta. Além disso, o backup do Postgres não inclui objetos do Supabase Storage, e o App Storage não oferece restauração automática.

**How to apply:** Exigir PITR no banco, cópia diária independente dos dois storages, retenção documentada, checksums e teste trimestral de restauração em ambiente isolado.