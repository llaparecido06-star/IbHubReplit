---
name: Analytics próprio com privacidade
description: Regras de minimização, identidade anônima, fuso e retenção do rastreamento de páginas web e mobile.
---

O analytics de páginas nunca deve persistir caminhos concretos, referrer, query string, UTM, IP ou user-agent. O servidor gera o padrão agregado a partir do caminho e substitui segmentos desconhecidos por `:id`; padrões enviados pelo cliente não são confiáveis.

**Why:** Caminhos concretos podem conter identificadores e o endpoint público pode ser usado para inflar cardinalidade ou adulterar o relatório.

**How to apply:** Novas rotas literais precisam entrar no catálogo seguro do servidor. IDs anônimos giram mensalmente, relatórios usam `America/Sao_Paulo` e eventos são excluídos após 13 meses.