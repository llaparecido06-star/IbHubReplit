---
name: Renovação mensal de créditos IA
description: Regra de concorrência para a renovação mensal gratuita da IA de Mercado.
---

O rollover da cota gratuita deve ocorrer por atualização condicional atômica no banco, verificando se o período armazenado é anterior ao mês de São Paulo, e o servidor deve reler o saldo persistido antes de consumir um crédito.

**Why:** duas requisições que leem o período anterior e depois escrevem uma renovação podem intercalar consumo e sobrescrever o saldo mais novo, fazendo um crédito gasto reaparecer.

**How to apply:** ao alterar a renovação ou o consumo da piscina de créditos da IA de Mercado, mantenha a renovação protegida por uma condição no próprio `UPDATE`/RPC e cubra fluxos concorrentes contra um banco real.