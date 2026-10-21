# Corporativo — fase 2: estrutura administrativa isolada

## Escopo entregue

Base de preparação, não lançamento do produto. Contratos e vínculos são rascunhos.
Não há ativação, convite enviado, aceite, cobrança, crédito concedido, renovação,
redistribuição ou alteração da autorização da IA/Mercado/Apresentações nesta fase.
O CRM visual é uma etapa posterior; as operações abaixo são sua API protegida.

**Estado da entrega em 21/10/2026:** estrutura instalada no Supabase externo,
com as seis tabelas novas vazias, ACLs/RLS verificadas e nenhum contrato ou
crédito criado. A API atualizada está rodando no ambiente de desenvolvimento;
as novas rotas só entram na versão pública após publicação. Nenhum benefício
fica ativo por essa instalação.

### Contratos e revisões

- Um dos quatro planos canônicos por contrato, com condições comerciais próprias.
- Empresa, contato financeiro, quantidade, preço unitário, desconto, periodicidade,
  início, fim e condições adicionais. Valores desta primeira estrutura são em BRL.
- Desconto em pontos-base: 1000 representa 10%. Preço em centavos inteiros.
- Total = quantidade × preço unitário × (10000 − desconto) ÷ 10000,
  arredondado para centavo, metade para cima. Não usa ponto flutuante financeiro.
- Cada alteração gera uma revisão imutável, inclusive atribuição/remoção.
- Snapshot de plano com benefícios, cotas de IA/revelação e estratégia de entrega.
  Revisar preço ou quantidade não recarrega silenciosamente o catálogo.
- Mudança de tipo de plano requer liberar os beneficiários do rascunho primeiro.
  Redução não pode remover licença ocupada. Não há endpoint de ativação.

### Licenças e carteiras

- Licenças numeradas até a quantidade contratada; podem ficar vagas.
- Atribuição reserva um usuário existente; não concede acesso nem notifica.
- Índice único impede múltiplas licenças Corporativas para o mesmo usuário,
  inclusive em rascunhos. Reserva deve ser liberada explicitamente para mover.
- Cada licença tem duas carteiras novas: IA e revelação, com cota de referência,
  saldo **zero** e sem ciclo até implementação da ativação autorizada.
- Cota não é saldo. O desconto não muda a cota.
- Carteiras pessoais, extras, Stripe, RevenueCat e compartilhamento legado
  não são atualizados. Nenhum contrato antigo é inferido ou importado.
- Não há função de débito ou redistribuição nessas carteiras nesta fase.
  Essas operações precisam de integração transacional ao executar pesquisas,
  não de débitos antecipados em uma rota administrativa.

### Preparação de convidado

- Registro explícito de intenção de nova contratação individual ou cortesia
  autorizada, com referência interna e snapshot Enterprise.
- Titular e convidado não podem ser a mesma pessoa; apenas uma preparação
  vigente por titular e por convidado.
- Registro permanece `draft`, com `eligibility_verified=false`. Declaração do
  administrador não equivale a compra ou comprovação de nova oferta.
- Nenhum plano é herdado nesta fase e nenhum convite é enviado.
- Antes de liberar, a fase seguinte deve verificar elegibilidade, fonte,
  vigência, pagamento/cortesia e liberação manual; implementar aceite,
  revisão/revogação e impedir cadeia de convites.
- O compartilhamento aprovado é de **IA e revelações**, sem duplicar cota.

## API administrativa

Contrato OpenAPI: `docs/api/corporate-foundation.openapi.yaml`.
Prefixo completo: `/api/admin/corporate-foundation`.

| Método / caminho relativo | Operação |
|---|---|
| GET `/contracts?before=<uuid>` | Até 25 identificadores, cursor por UUID |
| GET `/contracts/:id` | Revisão atual, licenças, carteiras e últimos 50 eventos |
| POST `/contracts` | Criar rascunho |
| POST `/contracts/:id/revise` | Revisar condições completas |
| POST `/contracts/:id/assign` | Reservar licença para beneficiário existente |
| POST `/contracts/:id/release` | Liberar reserva de licença do rascunho |
| POST `/guest-drafts` | Preparar intenção de vínculo de convidado |
| GET `/guest-drafts/:id` | Consultar preparação de convidado |

Autenticação normal da aplicação. GET exige `admin.crm_companies` **e**
`finance.read`; POST exige `admin.crm_companies` **e** `finance.manage`.
Super-admin mantém o acesso irrestrito existente. Nenhum usuário recebe uma
nova permissão automaticamente. UI futura deverá usar as mesmas verificações
em menu, rota e controles. Não há nova tela ou item de menu nesta fase.

Mutação exige `Idempotency-Key` UUID. Repetir a mesma operação com a mesma chave
retorna o resultado original; trocar ator, operação ou corpo retorna conflito.
Revisão, atribuição e remoção exigem `expected_version`. Ler novamente após
conflito e gerar nova solicitação deliberada, nunca retry automático com outra chave.
Timeout não prova rollback: consultar/repetir com a mesma chave para recuperar.

Operação + revisão + evento são uma única transação. Falha no histórico desfaz
toda a operação. Contrato é bloqueado durante a mutação e a reserva global por
usuário tem proteção no banco, não apenas em memória da API.

Histórico expõe autor UUID, ação, horário e versão. Não devolve os corpos
internos de replay. Contatos financeiros ficam apenas no endpoint restrito.
Nunca colocar credenciais em condições comerciais ou referências internas.

## Banco e instalação

Migração nova: `supabase/migrations/v201_corporate_access_foundation.sql`.
Objetos novos:

- `corporate_contracts`
- `corporate_contract_revisions`
- `corporate_seats`
- `corporate_wallets`
- `individual_guest_agreements`
- `access_foundation_events`

RLS em todas as tabelas, nenhum acesso para anon/authenticated. Service role
tem SELECT, mas não INSERT/UPDATE/DELETE diretos. Escritas passam exclusivamente
por RPCs SECURITY DEFINER, com search_path fixo, ACLs explícitas e nova validação
das duas permissões de escrita do ator autenticado.

`assert_access_foundation_admin` e `access_foundation_plan_snapshot` são helpers
privados, sem EXECUTE direto para service_role ou clientes.

Instalação explícita no Supabase externo, antes de publicar API:

```sh
node scripts/src/installCorporateFoundation.mjs --apply
```

O instalador confere o destino com a URL da aplicação, valida TLS com a CA oficial,
aplica a migração em transação e verifica isolamento e ausência de dados novos.
Não há migração automática no boot, no build ou na publicação. A migração não
atualiza tabelas pessoais nem cadastra contratos reais.

## Verificação sem contas reais

```sh
pnpm --filter @workspace/api-server exec vitest run src/__tests__/corporateFoundationHttp.test.ts
bash artifacts/api-server/scripts/verify-corporate-foundation.sh
pnpm --filter @workspace/api-server run typecheck
```

O script SQL cria PostgreSQL descartável em `/tmp`, sem usar connection strings
da aplicação. Verifica transações reais, replay, versões, concorrência,
ACLs, snapshots, preços e preservação de sentinelas pessoais.

Resultado desta entrega: 43 testes HTTP novos passaram; duas suítes existentes
de CRM/acessos também passaram (22 testes), assim como o script PostgreSQL e
a checagem de tipos. API reiniciada com build limpo, `/api/healthz` retornou 200
e as novas rotas recusaram chamadas sem sessão com 401. A captura visual
confirmou apenas a tela pública de login existente, não um CRM autenticado.

## Continuação

1. Desenhar o CRM e o fluxo operacional de nova contratação e aceite.
2. Verificar titularidade/legado antes de qualquer ativação ou convite.
3. Implementar liberação manual, vigência e autorização efetiva dos módulos.
4. Integrar carteiras por origem aos débitos idempotentes existentes, incluindo
   revelações compartilhadas do convidado.
5. Implementar substituições e redistribuições conforme fase 1. Vaga na renovação
   mantém cota reservada; ingresso após redistribuição redivide saldo disponível.
   Antes da movimentação, fechar saldo sem ativos e sobras inteiras.
6. Integrar cobrança/renovação e eventos de provedor, sem reclassificar legados.

Até essas etapas, rascunhos não são contratos liberados nem direitos de acesso.
