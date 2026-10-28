---
name: Titularidade dos provedores de pagamento
description: Motivo empresarial para revisar a operação de cobrança do ibhub.
---

A revisão dos provedores de pagamento também precisa resolver a titularidade da empresa recebedora, não apenas custos ou meios de pagamento. O usuário confirmou que a empresa correta tem CNPJ diferente e que é necessário criar uma nova conta Stripe; não tratar como mera correção cadastral da conta atual.

**Why:** O usuário informou que a conta Stripe atual está em nome da empresa errada. Separar clientes brasileiros no Asaas e internacionais no Stripe, por si só, não resolve esse motivo da mudança.

**How to apply:** Planejar novas contratações na nova conta e uma transição controlada das assinaturas existentes. Não assumir que a conta Stripe antiga pode permanecer como solução definitiva para clientes internacionais. A migração de assinaturas e dados de pagamento entre empresas depende da validação da Stripe; não prometer transferência automática nem exigir recadastro de cartão de todos sem verificar as opções elegíveis. Preservar planos e créditos do ibhub e evitar cobranças duplicadas.

A troca da empresa recebedora deve separar novas vendas da gestão das recorrências antigas. Uma nova compra de créditos avulsos não migra a assinatura que habilitou essa compra.

**Why:** O usuário autorizou preparar novas contratações na conta correta, preservando assinaturas existentes sem nova cobrança nem migração presumida. O objetivo é corrigir a empresa que recebe as novas vendas, não recriar contratos antigos.

**How to apply:** Tratar corte de novas vendas, implantação do esquema e autenticação dos dois webhooks como etapas distintas. Manter cobrança, portal e gestão de cada assinatura em sua conta de origem até autorização específica de migração. Nunca ativar a nova conta só porque seus preços e sua chave existem: o caminho de liberação dos benefícios também precisa estar configurado e verificado.
