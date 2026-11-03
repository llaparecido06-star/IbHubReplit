---
name: Omie na operação
description: Ferramenta de gestão de clientes utilizada pela empresa e intenção de integração com o ibhub.
---

A empresa utiliza o Omie como ferramenta de gestão de clientes. O usuário
quer integrá-lo à operação do ibhub, não adotar outro fornecedor em seu lugar.

**Why:** O usuário identificou explicitamente o Omie como a ferramenta já
utilizada para essa finalidade e pediu a integração de toda a operação.

**How to apply:** Prefira integrar os cadastros existentes, verificando a empresa
vinculada antes de sincronizar. Não interprete a conexão da API como autorização
para duplicar cobranças dos provedores, emitir documentos fiscais, importar toda
a base histórica ou alterar registros financeiros sem definir essas regras.

As consultas da API Omie também usam POST. A proteção de uma fase somente
leitura deve permitir métodos de consulta/listagem explicitamente aprovados,
não confiar apenas no verbo HTTP ou aceitar um método arbitrário do cliente.

**Why:** Consultas e gravações usam o mesmo formato de chamada. Credenciais
ficam no corpo da requisição, e respostas cadastrais podem incluir campos
sensíveis desnecessários para a integração.

**How to apply:** Faça chamadas apenas no servidor, não registre corpos brutos,
retorne somente campos necessários e preserve a empresa recebedora de cada
pagamento. Não lance automaticamente receitas da conta Stripe antiga no
Omie de outra pessoa jurídica.

O usuário escolheu incluir novas vendas e histórico revisado.

**Why:** A integração precisa contemplar a operação anterior, mas essa escolha
não autoriza uma importação indiscriminada nem uma segunda cobrança.

**How to apply:** Prepare uma prévia antes de gravar, diferencie correspondência
comprovada de candidato manual e mantenha a origem empresarial do pagamento.
E-mail ou nome isolado não provam identidade fiscal nem duplicidade de venda.
Nas análises históricas, prefira o retrato fiscal do pagamento ao cadastro atual
mutável do cliente. Saldo líquido registrado no Stripe não comprova depósito
na conta bancária.
