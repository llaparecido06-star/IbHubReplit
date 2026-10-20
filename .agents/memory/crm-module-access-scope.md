---
name: Escopo dos acessos no CRM
description: Separação entre IA de Mercado, Mercado/Ideal.BI e Apresentações e relação com planos e créditos.
---
O usuário pediu para enxugar o CRM a um ajuste de créditos da IA de Mercado, acessos independentes para IA de Mercado, Mercado/Ideal.BI e Apresentações e a Zona de Risco, preservando a identificação do usuário. Esclareceu depois que alterar o plano e conceder/remover cortesias também devem permanecer disponíveis; simplificar não significa retirar esses controles.

As liberações individuais são adicionais: removê-las restaura as regras do plano e as regras gerais, sem retirar direitos pagos nem alterar saldos. Não tratar “sem liberação individual” como “sem acesso efetivo”.

**Why:** o usuário confirmou que IA de Mercado e Mercado/Ideal.BI devem ser controles separados de Apresentações e corrigiu a retirada da edição de plano/cortesia. Uma liberação manual não substitui uma assinatura e não concede créditos automaticamente.

**How to apply:** preservar a independência dos três controles no CRM, na API e nos clientes. Nenhum acesso deve ser apresentado como compra, renovação ou reposição de créditos; bloquear diretamente uma assinatura exige uma decisão de produto separada.

A trilha administrativa deve acompanhar concessões e remoções dos três módulos de forma atômica. Repetições bem-sucedidas também são auditadas, mas explicitamente sem mudança de estado. Não reconstruir autoria ou datas de operações antigas sem evidência.

**Why:** o usuário pediu preservar a evidência que se perdia ao remover liberações e consultar o histórico apenas por acesso nominal autorizado. Um log separado da transação pode registrar sucesso sem acesso ou mudar acesso sem deixar evidência.

**How to apply:** novas formas de administrar essas liberações devem manter a mesma garantia transacional e as permissões do CRM e do módulo na consulta. Não colocar nomes, e-mails ou credenciais na trilha nem publicá-la em relatórios.
