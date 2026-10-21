# Titular + convidado — implantação e operação

## Regras

- Empresas e compartilhamentos empresariais antigos permanecem intactos.
- O novo benefício individual pertence ao Enterprise (`executivo`): uma pessoa
  convidada, com conta própria e os benefícios-base do catálogo vigente.
- A abertura do programa é **manual** no CRM. O primeiro horário de abertura
  é preservado ao pausar/reabrir, nunca retroagido.
- Só novas compras individuais verificadas depois desse horário preparam
  automaticamente uma vaga vazia. Renovar uma assinatura anterior não cria o benefício.
- Cortesia Enterprise precisa de autorização nominal explícita no CRM e só
  funciona enquanto a cortesia do titular for válida.
- Não se herdam administração, permissões particulares, mensagens, pesquisas,
  senhas ou histórico privado. Um convidado não pode patrocinar outro.
- Uma vaga própria ainda vazia pode permanecer reservada enquanto seu titular
  é convidado de outra pessoa, mas não pode ser usada para formar uma cadeia.
- O compartilhamento não cria nem redistribui cotas. IA e revelações usam as
  carteiras do titular; carteiras pessoais continuam separadas e selecionáveis.
- A carteira individual compartilhada é identificada por `kind=individual_guest`.
  O ID do vínculo usa o protocolo existente `X-Company-Wallet-Id`, não um ID de
  proprietário escolhido pelo cliente. Compartilhamentos empresariais antigos
  não passam a compartilhar revelações como consequência dessa mudança.
- Nenhum contrato Corporativo novo é ativado por esta entrega.

## Convite

O titular informa o **nome de usuário existente**, não senha ou credencial.
O convite fica na área da conta/assinatura do destinatário por sete dias.
**Esta entrega não envia e-mail nem push de convite.**
O destinatário aceita ou recusa autenticado na própria conta. O titular pode
cancelar o convite ou retirar o convidado; o convidado pode sair. A vaga retorna
ao titular sem conceder novos créditos nem apagar saldos ou históricos.
Convites vencidos não podem ser aceitos; o titular pode cancelar e convidar de novo.

## Verificação e consistência

- Stripe recorrente: assinatura de produção ativa, cliente do perfil, uma
  unidade e preço do catálogo Enterprise mensal/anual recorrente.
- Stripe anual avulso: sessão paga de produção, metadados de usuário/plano,
  preço anual avulso do catálogo, pagamento confirmado e charge sem reembolso
  ou disputa. Paginação e tempo total são limitados; evidência incompleta falha.
- Apple: verificador RevenueCat existente, entitlement `business` mapeado ao
  plano `executivo`, produto e assinatura App Store de produção, datas originais
  e validade/grace verificadas. Sandbox nunca libera acesso.
- Provedor indisponível é HTTP 503, não evidência de perda do plano.
- O servidor revalida o titular antes de usar o vínculo; o banco checa vínculo,
  estado, participante, plano, validade, programa e prova recente dentro do débito.
- IA reutiliza os RPCs pagos e seu commit transacional de mensagens/uso/recibo.
  Identidade do ator e proprietário da carteira permanecem separadas.
- Revelações no programa aberto têm sincronização e débito com lock: dois
  consumidores não sobrescrevem o saldo um do outro. Extras válidos e o ciclo
  do titular são preservados; repetir uma revelação já liberada não cobra novamente.
- Idempotency-Key UUID e versão são obrigatórios em mutações. Repetir a mesma
  operação devolve o resultado anterior; mudar seu conteúdo com a mesma chave
  é conflito. A interface conserva a chave após falha técnica.
- Operações administrativas exigem `admin.crm_companies` **e** `finance.manage`
  (ou superadministrador). Eventos permanecem no histórico interno protegido
  da fundação; nenhum relatório público é gerado.

## Contrato HTTP

Todas as rotas abaixo exigem autenticação e retornam `Cache-Control: no-store`.
Mutações exigem `Idempotency-Key` UUID. Dados extras no corpo são rejeitados.

| Rota após `/api` | Corpo / retorno |
| --- | --- |
| `GET /individual-guest/status` | `program_enabled`, `owned`, `incoming`, `shared`, `features`; só vínculos do próprio usuário |
| `POST /individual-guest/:id/invite` | `expected_version`, `guest_username` |
| `POST /individual-guest/:id/accept` | `expected_version`; apenas destinatário |
| `POST /individual-guest/:id/decline` | `expected_version`; apenas destinatário |
| `POST /individual-guest/:id/revoke` | `expected_version`; apenas titular |
| `POST /individual-guest/:id/leave` | `expected_version`; apenas convidado ativo |
| `GET /admin/individual-guest/program` | Estado da abertura, com as duas permissões nominais |
| `POST /admin/individual-guest/program` | `enabled`; com as duas permissões nominais |
| `POST /admin/individual-guest/authorize` | `owner_user_id`, `eligibility_source` (`new_individual` / `courtesy_explicit`), `source_reference`; com as duas permissões nominais |

Plano, fornecedor, prova e proprietário da carteira nunca são aceitos do cliente.
Mutações de vínculo retornam `id`, `state`, `version`, `replayed`; estado do programa
retorna `enabled`, `opened_at`. `400`: contrato inválido; `401`: sem sessão;
`403`: sem autorização/elegibilidade; `404`: vínculo inexistente; `409`: versão ou
chave conflitante; `503`: indisponibilidade. Falha de disponibilidade não troca
a carteira, não inicia cobrança e permite repetir a mesma operação.

## Instalação

Migração: `supabase/migrations/v202_individual_guest_lifecycle.sql`, depois de v201.
O instalador usa somente o Supabase externo configurado na aplicação,
valida o destino e TLS com a CA oficial, preserva byte a byte a autorização antiga
em função privada com o mesmo proprietário antes de estendê-la e instala numa
transação. Não é executado no build/startup.

```sh
node scripts/src/testIndividualGuestSql.mjs
pnpm --filter @workspace/api-server exec vitest run src/__tests__/individualGuestHttp.test.ts
node scripts/src/installIndividualGuest.mjs --apply
```

A instalação mantém o programa **desativado**, sem abertura retroativa, contas
alteradas, convites, contratos ativados, compras ou créditos novos.
Depois da publicação da web/API, abrir o CRM de usuários com as permissões
necessárias e confirmar a abertura manual do programa. Cortesias requerem
autorização por usuário e referência interna, nunca credenciais.
Desativar o programa suspende o acesso compartilhado, não cancela assinaturas
nem remove dinheiro/créditos. Nova versão/atualização do app é necessária para
os controles nativos aparecerem.

## Verificação isolada

O teste SQL sobe PostgreSQL temporário apenas em socket Unix, com pessoas e
provedores fictícios, e remove tudo ao final. Confere idempotência, elegibilidade,
recusa/saída/revogação, troca preservando saldo, prazo do convite, ausência de
novos créditos, isolamento de RPC e corrida de consumo titular/convidado.
Os testes HTTP usam mocks de banco/provedor e cobrem contrato, permissões,
fonte de elegibilidade, falhas de disponibilidade e recuperação sem compra.
Nunca usar contas reais para simular convites, compras ou débitos.
