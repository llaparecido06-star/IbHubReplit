---
name: TLS direto no Supabase
description: Autoridade certificadora oficial para operações PostgreSQL diretas com identidade verificada.
---

Operações PostgreSQL diretas devem verificar o certificado e a identidade do servidor. A cadeia do Supabase pode não estar no conjunto padrão de certificados confiáveis do Node; isso não autoriza usar `rejectUnauthorized: false`.

**Why:** Uma conexão ao banco do aplicativo falhou com `SELF_SIGNED_CERT_IN_CHAIN`, tanto com a lista padrão de CAs quanto com um PEM previamente enviado ao projeto. A conexão funcionou com verificação completa usando a CA pública indicada pelo próprio código do painel oficial do Supabase. A existência de um arquivo de certificado no workspace não prova que ele pertence ao banco.

**How to apply:** Obtenha a CA pelo painel oficial, ou confirme a URL pública no código oficial do Supabase antes de baixá-la por HTTPS. O painel publica a CA de produção em https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt . Use-a com verificação habilitada; retire parâmetros de SSL da connection string que sobrescrevam essa configuração. Antes de uma escrita, confirme que a referência de projeto do destino corresponde à URL Supabase usada pelo aplicativo. Nunca imprima credenciais nem extraia uma CA de uma conexão não autenticada para confiar nela depois.