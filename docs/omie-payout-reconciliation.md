# Conciliação de repasses Stripe novos no Omie

## Limites de segurança

Esta etapa **concilia vínculos financeiros já comprovados**. Não cria receita,
taxa, baixa, transferência, depósito bancário, cobrança ou nota. A importação de
vendas continua usando o fluxo financeiro existente. Não altera a conta Stripe
antiga, assinaturas, planos, créditos ou automação de vendas.

O líquido de uma venda é saldo virtual Stripe. O valor de um payout é a saída
da carteira. O crédito efetivo exige também a evidência do banco. Nenhum desses
valores representa, sozinho, o saldo total das contas.

Não se cria uma segunda transferência para "conciliar" um crédito OFX que já
consta no banco. Na falta do par correto, a equipe deve primeiro resolver o
lançamento e a associação ao extrato no Omie. A integração não converte nem
exclui lançamentos existentes para forçar uma correspondência.

## Uso administrativo

No financeiro, na seção Omie, use **Repasses Stripe → banco no Omie**:

1. Informe o ID `po_…` da conta Stripe nova e o código da conta corrente bancária
   real no Omie. Carteiras virtuais, Caixinha e contas inativas não são aceitas.
2. Confira composição, vendas brutas, taxas, ajustes, líquido virtual, saída
   Stripe e crédito bancário. A origem é sempre consultada no servidor;
   valores e métodos financeiros não são aceitos do navegador.
3. Para comprovar o banco, precisa existir um único grupo Omie com exatamente
   um débito `TRAP` na carteira Stripe e um crédito `TRAR` no banco escolhido.
   A observação deve conter o ID exato do payout (não substring de outro ID).
   Alternativamente o débito pode ter a referência determinística
   `OP` + primeiros 18 caracteres SHA-256 de `contaStripe:payoutId`, totalizando
   20 caracteres alfanuméricos. O crédito exige identificação e data válida de
   conciliação do extrato. Os valores, a natureza e as contas devem conferir.
4. Confirme nominalmente a titularidade e a correspondência entre o destino
   Stripe `ba_…`, a conta bancária Omie e o extrato. O código do banco selecionado
   não é inferido de nome ou de valor semelhante.
5. Registre justificativa de pelo menos 20 caracteres e digite
   `CONCILIAR REPASSE`. Apenas o responsável original, ainda com
   `finance.read` e `finance.manage`, pode confirmar ou recuperar.

Leitores com apenas `finance.read` podem consultar, mas não preparar, recuperar
ou aprovar. A API e a transação SQL verificam as permissões atuais. Leituras
idênticas Omie podem ser reutilizadas em memória por até **65 segundos**,
inclusive falhas, respeitando a janela de consultas redundantes do provedor.
Trocar credenciais altera a chave do cache. Não há cache de escritas.
Uma prévia expira em **10 minutos**. Releia as evidências se expirar.

## Duas pontas e vínculos reutilizados

- Stripe: autenticação da conta nova pelo endpoint da própria chave; identidade
  fiscal Omie compatível com a confirmação empresarial ou documento explícito
  do provedor. Divergência explícita nunca é ignorada.
- Somente payouts automáticos, pagos, BRL e com composição final podem ser
  conciliados. Paginação incompleta, moeda diferente, retorno, cancelamento ou
  composição incerta exigem revisão.
- O movimento de saldo do próprio payout precisa confirmar débito integral,
  sem taxa adicional desconhecida, vinculado ao mesmo ID.
- Toda venda agrupada precisa da reserva existente em `omie_finance_payments`,
  do lote concluído da mesma empresa/carteira e dos checkpoints de título,
  recebimento e taxa. A integração consulta novamente esses registros no Omie.
- O total dos líquidos virtuais deve ser exatamente o payout. Taxas são
  exibidas separadamente e não são lançadas de novo.
- Reembolsos, reservas, taxas de payout e outros ajustes são discriminados, mas
  bloqueiam a conciliação. Não há lançamento contábil automático de ajustes.
- Banco: o par de transferência completo e conciliado com o extrato prova o
  crédito; valor/data parecidos ou crédito `OFXR` isolado são insuficientes.

## Repetição, recuperação e auditoria

`omie_payout_cases` tem identidade única por conta Stripe, empresa Omie e payout.
O identificador da solicitação protege o reenvio de prévias. Fingerprints usam
JSON canônico, preservando equivalência após a persistência JSONB.

A aprovação confere novamente as fontes e compara todo o snapshot congelado.
A vinculação e a aprovação acontecem na mesma transação SQL, com bloqueio da
linha. `omie_payout_links` reserva exclusivamente grupo, débito, crédito e
identificador do extrato na mesma empresa/conta. Repetir ou concorrer não duplica
o vínculo. Não há job financeiro externo nem chamada de escrita a repetir.

Falhas de leitura/salvamento, evidências alteradas e conflitos ficam em revisão
ou retornam indisponibilidade explícita, nunca sucesso presumido. Em um caso já
existente, a falha registra revisão. Se nem esse checkpoint puder ser salvo, a
API retorna indisponibilidade e a interface orienta atualizar o estado. Quando
a primeira leitura não consegue confirmar sequer a empresa Omie, nenhum caso
fiscal fictício é criado; o erro permanece explícito para o operador.

Use **Atualizar estado** após resposta perdida. Reenvie a mesma prévia se o
resultado for desconhecido. Use **Reler evidências / recuperar revisão** para
obter uma nova leitura. Reservas anteriores nunca são apagadas: uma devolução
posterior mantém o vínculo original e exige revisão, sem estorno automático.

## Instalação e validação

A migração aditiva `supabase/migrations/v219_omie_payout_reconciliation.sql`
deve ser instalada no Supabase externo **após** as migrações financeiras
anteriores. Ela não importa histórico nem ativa automação. Tabelas têm RLS,
sem acesso direto de clientes e sem escrita direta pelo service role;
somente a função restrita pode alterar a conciliação.

Não foi executada contra banco ou provedores reais. A validação é
exclusivamente sintética:

```sh
pnpm run typecheck:libs
pnpm --filter @workspace/api-server run typecheck
pnpm --filter @workspace/web run typecheck
pnpm --filter @workspace/api-server exec vitest run \
  src/tests/omiePayouts.test.ts \
  src/tests/omiePayoutHttp.test.ts \
  src/tests/omieHistoricalSql.test.ts \
  src/tests/omieFinanceGateway.test.ts
```

O teste SQL inicia PostgreSQL local descartável, com usuários e dados fictícios,
e valida a transação real, permissões, concorrência e exclusividade do vínculo.
Não utiliza variáveis de conexão externas nem chaves de Stripe/Omie.
