# Corporativo: substituição e retirada de beneficiários

## Controles no CRM

Em **Contratos Corporativos**, somente contratos ativos e dentro da vigência
admitem mudança de beneficiários. Consulta exige `admin.crm_companies` +
`finance.read`; ações exigem `admin.crm_companies` + `finance.manage`.

### Substituir por convite

1. Escolher **Substituir** em uma licença ocupada.
2. Conferir a pessoa atual e informar o e-mail do futuro beneficiário.
3. Confirmar o convite. O atual mantém acesso e pode continuar consumindo.
4. O destinatário entra com o e-mail confirmado e aceita.
5. O aceite troca o vínculo e transfere somente o saldo ainda disponível,
   atomicamente. O anterior perde apenas os direitos corporativos desse vínculo.

Cancelar, reenviar ou deixar vencer esse convite não retira o acesso atual.
Remover o beneficiário explicitamente cancela também a substituição pendente.
Convite expirado continua reservando a licença até reenvio/cancelamento explícito.

### Remover sem substituto

Após confirmação, o acesso corporativo termina imediatamente.

- Com outros beneficiários ativos: o saldo da licença removida é dividido
  igualmente e **adicionado** aos saldos dos demais.
- Sem outros beneficiários: o saldo fica reservado na licença, sem ser apagado.
- IA e revelação são calculadas separadamente. Sobras inteiras vão primeiro
  para o menor número de licença. A soma dos saldos não aumenta.
- Planos, assinaturas, carteiras e extras pessoais não são alterados.

### Entrada depois de uma redistribuição

Quando uma licença esvaziada por redistribuição recebe novo beneficiário no mesmo
ciclo, o saldo corporativo disponível dos beneficiários ativos, incluindo o novo,
é reunido e dividido igualmente. Não recuperamos consumo passado nem incluímos
cotas reservadas em outras vagas.

Uma nova cota mensal de licença vaga permanece reservada. Se a entrada ocorrer
no novo ciclo, não repetimos a redistribuição antiga nem reiniciamos cotas.

## Segurança e auditoria

Revisões de contrato, vínculos, movimentos e avisos são gravados juntos. Falha de
qualquer etapa reverte a operação inteira. A mesma chave e o mesmo conteúdo
recuperam um resultado incerto, sem outra movimentação ou outro enfileiramento.

O CRM mostra autor/ação/horário no histórico de contrato e os movimentos por
licença, tipo de crédito e saldo antes/depois. A consulta mostra os últimos 200
movimentos e sinaliza quando há registros anteriores; não é um extrato completo.

Histórico de revelações do antigo beneficiário não concede revelações gratuitas
a uma pessoa diferente. Os registros anteriores continuam preservados.
O usuário anterior não pode debitar a carteira depois da troca.

E-mail e push são enfileirados para os afetados, em seu idioma persistido.
Não contêm condições financeiras e não alteram planos. Endereços são resolvidos
no servidor e exigem e-mail confirmado. A fila usa retry/leases existentes;
enfileiramento não garante entrega, e entrega externa é at-least-once.
O histórico do CRM é a fonte de confirmação administrativa.

O CRM e as carteiras atualizam ao voltar à tela e em intervalos de até cerca de
60 segundos. O servidor aplica a mudança imediatamente; uma carteira selecionada
sem autorização bloqueia consumo, sem usar silenciosamente a pessoal.

## Instalação e verificação

Aplicar explicitamente após a estrutura de ativação:

```
node scripts/src/installCorporateBeneficiaries.mjs --apply
```

O instalador verifica destino/TLS/ACLs, não altera beneficiários ou saldos,
não enfileira mensagens e não substitui os commits financeiros existentes.

Testes isolados, sem contas ou provedores reais:

```
node scripts/src/testCorporateInvitationsSql.mjs --beneficiaries
pnpm --filter @workspace/api-server exec vitest run src/__tests__/corporateBeneficiaryChangesHttp.test.ts src/__tests__/corporateBenefitDelivery.test.ts
```

Publicar API/web e distribuir a atualização nativa para receber as melhorias
de atualização das carteiras no aplicativo.

Alterações comerciais de contratos ativos (plano, quantidade, preço, desconto,
fim de vigência) estão em [alterações comerciais](corporativo-alteracoes-comerciais.md).
Suspensão/retomada/encerramento estão em [ciclo de vida](corporativo-ciclo-de-vida.md). Não há cobrança automática.
