---
name: Evidência de repasses Stripe
description: Separação entre conciliação bancária e criação de novos lançamentos financeiros no Omie.
---

Conciliação de payout deve vincular a saída Stripe e o crédito bancário
comprovado, sem criar uma segunda entrada para um crédito já registrado no Omie.
Crédito isolado, líquido de venda, data ou valor semelhante não comprovam as
duas pontas. Ajustes e devoluções permanecem em revisão, sem estorno automático.

**Why:** O usuário exigiu separar carteira virtual, taxas, ajustes e banco,
preservando a conta antiga e os benefícios dos clientes. O banco pode já ter
o crédito importado: inserir transferência para "conciliar" duplicaria o saldo.

**How to apply:** Reutilize os vínculos por pagamento; exija composição final
do repasse e par bancário completo associado ao extrato. Se o par não existir,
resolva a evidência no Omie antes de vincular. Nunca apague reservas por resposta
perdida ou devolução posterior. Novas formas de prova bancária devem ser
independentes de receita e exigir revisão nominal.
