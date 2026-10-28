# Representantes do lançamento

## Configuração autorizada

| Representante | Identificador existente ou criado | Código promocional | Link de venda |
| --- | --- | --- | --- |
| Jean | jeanstelmach | JEAN50 | /lancamento?ref=jeanstelmach |
| Bruno | bruno | BRUNO50 | /lancamento?ref=bruno |
| ProWine | prowine | PROWINE50 | /lancamento?ref=prowine |
| Karine | karinekds | KARINE50 | /lancamento?ref=karinekds |
| ABSRS | absrs | ABSRS50 | /lancamento?ref=absrs |

Os códigos foram provisionados somente na conta Stripe nova, no mesmo cupom
restrito aos cinco produtos mensais da oferta. São 50% na primeira mensalidade,
renovações com valor normal, novas assinaturas e prazo até 06/11/2026, 23h59 BRT.
Não se aplicam aos anuais nem aos pacotes de créditos. Os preços, a promoção geral,
assinaturas e saldos existentes não foram modificados.

## Atribuição e contabilidade

- O servidor valida o representante ativo; dados enviados pelo cliente não
  autorizam benefícios nem identificam por si só um pagamento.
- Código explícito prevalece sobre link. O responsável original pela inscrição
  permanece separado do responsável pelo fechamento.
- Sem indicação na URL, a inscrição com o e-mail autenticado pode recuperar a
  origem. Cookies são auxiliares, não prova de identidade.
- A escolha sobrevive ao login. O campo de cupom é preenchido automaticamente
  pelo link; uma edição
  manual só é reutilizada para o mesmo representante, nunca para outro link.
- A indicação em armazenamento local expira em
  30 dias e pode ser substituída por outro link explícito. A atribuição já gravada
  no pagamento é imutável e as renovações preservam o fechamento inicial.
- Somente `invoice.paid` assinado, confirmado por leitura no provedor e vinculado
  ao cliente correto, registra dinheiro. Checkout aberto, cadastro e assinatura
  sem pagamento não são fechamento.
- O primeiro pagamento registra o fechamento. Renovações são separadas; um
  reajuste/prorrateio não é contado como renovação ou nova contratação.
- A chave conta/fatura deduplica. Reembolsos confirmados no provedor são
  monotônicos por cobrança e podem chegar antes da fatura. Reduzem o líquido,
  sem apagar o fechamento histórico. Os valores não descontam taxas Stripe.
- Contabilidade restrita a assinaturas em BRL na conta nova; não inclui conta
  antiga, RevenueCat ou créditos avulsos. Nenhuma rotina financeira foi executada
  para cadastrar representantes.

## Disponibilidade e limites

O provisionamento aplicou a migração aditiva v211 no Supabase externo da aplicação,
verificou RLS/ACLs, reutilizou quatro representantes, criou ABSRS e confirmou os
cinco códigos. O webhook existente foi preservado e passou a incluir
`charge.refunded`; `invoice.paid` já estava habilitado. Não houve rotação de segredo.

**Republicar é necessário** para ativar o código de checkout, a contabilidade dos
eventos e a exibição no CRM. O relatório começa na implantação, sem atribuir ou
reconstruir vendas anteriores. Não havia fatura paga disponível na conta nova na
verificação, portanto ainda não há prova de entrega de evento financeiro real.
Os testes não fizeram compras, criaram contas ou alteraram benefícios.

Visitas, inscrições e conversão existentes medem a landing de cadastro. O novo
link de vendas não é adicionado silenciosamente àquele denominador. Não se divide
o total de fechamentos por inscritos: compras por cupom podem não ter inscrição,
e o código pode atribuir o fechamento a alguém diferente da origem.

O CRM mostra fechamentos mensais/anuais, recebimentos iniciais, renovações,
estornos e líquido, sob `admin.event_registrations`. Não apresenta comissão
automática, total de cancelamentos por representante nem uma nova taxa de
conversão de vendas; exigem métricas e regras próprias.

## Verificação

47 testes API passaram (oferta, duas contas e atribuição), além de sete testes
puros de intenção/indicação. Typechecks e compilações API/web passaram.
O teste do navegador confirmou, anonimamente, código e link preservados até o
login e legibilidade desktop/mobile, bloqueando todas as operações financeiras.
A interface administrativa autenticada não foi verificada no navegador.

Script recuperável: `node scripts/src/provisionLaunchRepresentatives.mjs --apply`.
Não executa clientes, cobranças, assinaturas, e-mails, comissões ou créditos.
