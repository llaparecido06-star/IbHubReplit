# IA de Mercado — Documentação por Base

Um documento por base de dados, cobrindo: identidade da tabela, colunas físicas e conversão para números, RPCs, dimensões, ferramentas da IA, o que a base responde (e o que não responde), regras de resposta específicas e armadilhas conhecidas.

| Documento | Base | Direção |
|---|---|---|
| [brasil-importacao.md](brasil-importacao.md) | `market_brasil_imports` | Importação Brasil |
| [exp-brasil.md](exp-brasil.md) | `EXP_BRASIL` | Exportação Brasil |
| [exp-argentina.md](exp-argentina.md) | `EXP_ARGENTINA` | Exportação Argentina |
| [exp-chile.md](exp-chile.md) | `EXP_CHILE` | Exportação Chile |
| [exp-uruguai.md](exp-uruguai.md) | `EXP_URUGUAI` | Exportação Uruguai |
| [imp-colombia.md](imp-colombia.md) | `IMP_COLOMBIA` | Importação Colômbia |
| [imp-equador.md](imp-equador.md) | `IMP_EQUADOR` | Importação Equador |
| [imp-mexico.md](imp-mexico.md) | `IMP_MEXICO` | Importação México |
| [imp-panama.md](imp-panama.md) | `IMP_PANAMA` | Importação Panamá |
| [imp-peru.md](imp-peru.md) | `IMP_PERU` | Importação Peru |
| [imp-repdominicana.md](imp-repdominicana.md) | `IMP_REPDOMINICANA` | Importação Rep. Dominicana |
| [wine-imports.md](wine-imports.md) | `wine_imports` | Catálogo multi-país |
| [global.md](global.md) | `market_global` | Global (imp/exp) |
| [retail.md](retail.md) | `market_brasil_retail` | Varejo PDV Brasil |

> **Idioma:** todas as bases respondem **em português por padrão**. A IA só muda de idioma quando a mensagem atual do usuário estiver claramente em outro idioma (es/en/fr/it). Não há mais "espanhol por padrão" para bases hispânicas.
>
> **Nomes de país e mês:** o servidor normaliza automaticamente o nome do país para o idioma da tabela (inglês em Argentina/Chile/México/Peru; português nas demais). As colunas de mês guardam códigos de letra ("A - JAN".."L-DEZ"), decodificados pelas RPCs.

**Documentos gerais relacionados:**
- [../ia-de-mercado-logica-de-resposta.md](../ia-de-mercado-logica-de-resposta.md) — lógica de resposta completa (prompts, regras, ajustes)
- [../ia-de-mercado-bases.md](../ia-de-mercado-bases.md) — mapa comparativo de todas as bases
- [../ia-de-mercado-supabase-tables.md](../ia-de-mercado-supabase-tables.md) — schema real das tabelas
- [../ia-de-mercado-admin.md](../ia-de-mercado-admin.md) — documento para o admin
- [../ia-de-mercado-pacotes-avulsos.md](../ia-de-mercado-pacotes-avulsos.md) — pacotes avulsos de créditos
- [../ia-de-mercado-operacao-de-dados.md](../ia-de-mercado-operacao-de-dados.md) — ciclo de vida das cargas de dados
- [../ia-de-mercado-migrations.md](../ia-de-mercado-migrations.md) — migrations e deploy do banco
- [../ia-de-mercado-consumo-de-creditos.md](../ia-de-mercado-consumo-de-creditos.md) — tabela oficial de gasto de créditos
- [../ia-de-mercado-qa-regressao.md](../ia-de-mercado-qa-regressao.md) — roteiro de QA/regressão
- [../ia-de-mercado-observabilidade.md](../ia-de-mercado-observabilidade.md) — diagnóstico, custos e métricas
- [../ia-de-mercado-seguranca-rpcs.md](../ia-de-mercado-seguranca-rpcs.md) — modelo de acesso, RPCs e RLS
