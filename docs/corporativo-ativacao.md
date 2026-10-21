# Corporativo: ativação manual e carteiras individuais

## Operação no CRM

1. Criar ou selecionar um contrato **novo**, revisar plano, quantidade, preço,
   desconto, responsável financeiro e vigência.
2. Convidar beneficiários. O aceite em rascunho confirma somente a reserva.
3. Usar **Ativar contrato**, revisar as condições e confirmar. Exige as permissões
   nominais `admin.crm_companies` e `finance.manage`; consulta exige `finance.read`.
4. Conferir o estado Ativo, os saldos e a ação no histórico. Falha/timeout não
   confirma rollback: recuperar **a mesma solicitação** com o mesmo conteúdo/chave.

Não há cobrança no Stripe/Apple/RevenueCat nem envio de contrato ao provedor.
Publicar a aplicação ou instalar a estrutura do banco não ativa contratos.
Não há migração das empresas antigas.

## Direitos e consumo

- O snapshot do plano já salvo no contrato determina as funcionalidades e cotas.
- Cada licença possui carteiras próprias de IA/buscas e de revelação.
- O aceite depois da ativação usa a cota reservada daquela licença, sem renová-la.
- A conta mostra o vínculo e seus saldos, nunca os dados financeiros do contrato.
- O seletor usa `X-Company-Wallet-Id` com o ID do contrato. O servidor resolve
  exclusivamente a licença do usuário autenticado, nunca um dono enviado pelo cliente.
- Carteira corporativa indisponível, revogada ou vencida **não** autoriza débito
  pessoal alternativo. O usuário precisa escolher outra carteira explicitamente.
- Assinatura pessoal, extras pessoais, benefício de convidado individual e
  empresas legadas permanecem independentes.

## Ciclo e fim da vigência

As cotas do catálogo são mensais, mesmo em contratos faturados anualmente.
O ciclo é ancorado no início do contrato, em UTC, preservando o dia original
após meses mais curtos. O último ciclo termina no fim da vigência.

Ativação dentro de vigência passada inicia apenas o ciclo corrente; não credita
meses anteriores. Consulta/consumo de vínculo válido sincroniza todas as licenças
uma vez por ciclo. Saldo mensal não utilizado não acumula; licença vaga mantém
sua cota para o futuro beneficiário. Créditos pessoais/extras não são tocados.
Não há renovação de contrato nem cobrança automática. Ao vencer, seus benefícios
deixam de valer, sem cancelar ou prejudicar uma assinatura individual.

Trocas de beneficiários e redistribuição são descritas na etapa de
[gestão de beneficiários](corporativo-beneficiarios.md). Revisão comercial e
alteração do fim de vigência estão em
[alterações comerciais](corporativo-alteracoes-comerciais.md).
Suspensão, retomada e encerramento estão em [ciclo de vida](corporativo-ciclo-de-vida.md). Não usar o comando de
edição de rascunho para alterar contratos ativos.

## Segurança financeira

A migração adiciona funções corporativas próprias: copia os validadores financeiros
publicados, adaptando somente a carteira debitada. Não substitui nem altera a função
de débito pessoal/legado. A instalação falha se os pontos de adaptação divergirem.
Mensagens, plano imutável, recibo, identificação do log e débito corporativo são
confirmados juntos; replay não repete o débito. A política por dados entregues é
preservada, inclusive revisão semântica negativa após uma resposta com dados.

Tabelas privadas e funções financeiras internas não ficam acessíveis a anon ou
authenticated. Somente a API autenticada chama as funções públicas de serviço.

## Instalação e verificações

Instalador explícito, transacional, com TLS verificado e confirmação do projeto:

```
node scripts/src/installCorporateActivation.mjs --apply
```

Executar somente de forma autorizada, nunca no build/start. Não ativa dados reais.

Verificações sem usuários ou provedores reais:

```
node scripts/src/testCorporateInvitationsSql.mjs --activation
node --experimental-strip-types scripts/src/testCorporateAccessStores.mjs
pnpm --filter @workspace/api-server exec vitest run src/__tests__/corporateActivationHttp.test.ts
```

Publicar API e web depois do banco. As telas e os seletores nativos exigem
distribuir a atualização do aplicativo antes de orientar beneficiários a usá-los.
