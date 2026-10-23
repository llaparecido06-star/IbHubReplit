---
name: Segurança XML sem migração de SDK
description: Limite de escopo para corrigir parsers XML compartilhados entre servidor e ferramentas móveis.
---

Uma correção de segurança de XML não autoriza migrar o SDK do Expo nem substituir a cadeia de build nativa. Quando o pai compatível ainda exige um parser vulnerável, prefira uma resolução transitiva corrigida com compatibilidade comprovada.

**Why:** O leitor DOCX do servidor e versões legadas das ferramentas Expo/EAS compartilham a biblioteca XML, mas atualizar suas dependências principais indiscriminadamente pode reabrir problemas de builds nativos já estabilizados.

**How to apply:** Valide extração DOCX e round-trip de plist com os consumidores realmente instalados, incluindo as versões legadas. Preserve o SDK e as configurações nativas; reavalie a resolução transitiva quando os consumidores passarem a exigir versões seguras por conta própria.
