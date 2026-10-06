---
name: Política de créditos gratuitos e renovação
description: Gratuitos sem cota recorrente, preservação de extras e regras de concorrência.
---

Contas gratuitas não recebem cota mensal de nenhuma carteira: IA de Mercado/buscas compartilhadas nem revelação de dados. Preserve os extras válidos existentes, incluindo sua validade; não apague esses saldos nem faça estornos como parte dessa mudança. A antiga cota gratuita de cinco créditos não é mais autorizada.

**Why:** o responsável pediu créditos recorrentes apenas para planos pagos e confirmou explicitamente todas as carteiras, com a exceção dos extras existentes.

**How to apply:** novos cadastros, renovações, configurações administrativas e downgrades não podem restaurar cotas gratuitas. Não altere os saldos pagos nem transforme os extras preservados em uma nova cota mensal.

Qualquer rollover de cota deve ocorrer por atualização condicional atômica no banco, verificando se o período armazenado é anterior ao mês de São Paulo, e o servidor deve reler o saldo persistido antes de consumir um crédito.

**Why:** duas requisições que leem o período anterior e depois escrevem uma renovação podem intercalar consumo e sobrescrever o saldo mais novo, fazendo um crédito gasto reaparecer.

**How to apply:** ao alterar a renovação ou o consumo da piscina de créditos da IA de Mercado, mantenha a renovação protegida por uma condição no próprio `UPDATE`/RPC e cubra fluxos concorrentes contra um banco real.

Uma renovação somente no endpoint de consulta/consumo é “lazy”: no primeiro dia do mês, apenas usuários que abrirem a funcionalidade terão o período atualizado. Se o produto promete renovação simultânea para todos, precisa existir também um sweep mensal idempotente; o endpoint continua como reparo sob demanda.

**Why:** sem sweep, a base mostra uma mistura de períodos antigos e atuais, parecendo que alguns usuários receberam créditos e outros não.

**How to apply:** o sweep deve usar a mesma RPC condicional atômica do caminho sob demanda, nunca uma atualização irrestrita que possa restaurar créditos já consumidos.

Após aplicar migrações de créditos no Supabase, o PostgREST pode ficar temporariamente com schema cache antigo: a API pode responder que uma coluna/RPC não existe mesmo quando o SQL já foi aplicado. Uma nova checagem após o refresh do cache deve preceder qualquer diagnóstico de migração ausente.

**Why:** a verificação REST inicialmente não encontrou `one_time_credits` nem a RPC, mas ambos passaram a existir sem nova alteração de banco.

**How to apply:** diferencie cache stale (404/42703 no REST, seguido de sucesso após refresh) de migração ausente; não reexecute DDL nem altere saldos por causa do primeiro erro.