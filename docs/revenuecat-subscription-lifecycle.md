# RevenueCat: compra e sincronização

## Ativação

1. Aplicar `supabase/migrations/v197_revenuecat_subscription_lifecycle.sql` no Supabase existente, antes do novo servidor. A migração não modifica contas nem saldos existentes.
2. Cadastrar `REVENUECAT_WEBHOOK_AUTHORIZATION` em Replit Secrets, disponível para desenvolvimento e publicação. Usar um valor aleatório forte de pelo menos 32 caracteres, preferencialmente com prefixo `Bearer `. Nunca colocar o valor em código, chat ou logs.
3. Publicar a API. Distribuir a atualização do app para apresentar a recuperação de compras sem uma nova tentativa de pagamento.
4. Inspecionar a configuração: `pnpm --filter @workspace/scripts run revenuecat:webhook`.
5. Ativar: `pnpm --filter @workspace/scripts run revenuecat:webhook -- --apply`. O script verifica o endpoint publicado com um evento TEST autenticado antes de criar/atualizar uma integração. Se houver outra integração de produção relevante, interrompe para revisão, sem criar duplicidade.

Endpoint: `https://www.ibhub.com.br/api/revenuecat/webhook`. O projeto e app Apple usados pelo script são os previamente consultados na conexão RevenueCat deste projeto. Se mudarem, revisar explicitamente a configuração antes de executar.

## Garantias e limites

- `202` significa evento salvo na fila persistente; não significa acesso concedido. Ausência de autenticação retorna `401`; impossibilidade de salvar retorna `503`.
- O worker consulta o estado atual do cliente no provedor e só concede assinaturas Apple de produção, com entitlements conhecidos e tradução explícita para o catálogo. Eventos fora de ordem não comandam diretamente o plano.
- Commit do plano, sincronização das carteiras e recibo do evento são uma transação. Extras válidos permanecem preservados. Eventos repetidos não renovam saldos consumidos.
- Lease por usuário, renovação e fencing no commit protegem múltiplas instâncias. Snapshot antigo não substitui um mais recente. Assinaturas Stripe ativas ou em recuperação não são substituídas.
- A fila tenta até 24 vezes, com backoff exponencial de 30 segundos e limite de uma hora. Após esgotamento, fica em `dead` para investigação e reprocessamento operacional. Monitorar `artifact_queue` pelo tipo `revenuecatSubscriptionSync`, `last_error`, `attempts` e logs de falha; não editar planos/saldos manualmente para “reprocessar”.
- O claim por tipos impede workers antigos de consumir os novos jobs durante a publicação gradual. Não retirar essa proteção enquanto houver versões antigas em execução.
- Cliente preserva CustomerInfo imediatamente após aprovação e persiste um marcador de recuperação por conta; não armazena recibos brutos. Nova tentativa enquanto pendente executa apenas sincronização. Restaurar compras não inicia outro pagamento.
- Cancelar a renovação não remove o período já pago; a retirada depende da ausência de entitlement ativo no provedor.
- O fluxo de créditos avulsos não foi substituído pelo ciclo de assinatura.

## Ciclo mensal de créditos Apple

- Os créditos acompanham o aniversário da assinatura Apple, não o dia 1.
- O servidor verifica `purchase_date`, `expires_date` e, quando disponível,
  `original_purchase_date` da assinatura de produção. O prazo estendido de
  carência concede acesso, mas não muda o aniversário dos créditos.
- A RPC `apply_revenuecat_subscription_snapshot_v2` faz o alinhamento sob a
  mesma lease e transação do commit original. Ao trocar o dia, ajusta apenas
  os marcadores de período das três carteiras antes da sincronização central,
  sem repor o consumo nem remover extras válidos. Depois, os ciclos seguintes
  renovam normalmente; replays e snapshots antigos não mudam a âncora.
- Publicar primeiro `v198_revenuecat_credit_billing_cycle.sql` no Supabase
  externo; depois publicar o servidor. A RPC original permanece disponível
  para workers antigos. O servidor novo não faz fallback que ignore o ciclo.
- A manutenção explícita, com autorização para contas reais, pode ser feita por
  `pnpm --filter @workspace/scripts exec tsx src/alignRevenueCatCreditCycles.mjs`.
  Sem `--apply`, apenas verifica. Com `--apply`, instala a função, testa
  fixtures revertidas por savepoint e alinha apenas assinaturas Apple ativas
  verificadas, abortando se os saldos/extras ou qualquer conta Stripe mudar.
  Não colocar esse comando em startup, cron ou build.
- Regressões: `revenuecatBillingCycle.test.ts`, `revenuecatLifecycle.test.ts`
  e `supabase/tests/revenuecat_credit_billing_cycle.sql` (somente rollback).

## Verificação sem compras reais

- `pnpm --filter @workspace/ibhub run test:subscriptions`
- `pnpm --filter @workspace/api-server exec vitest run src/__tests__/revenuecatLifecycle.test.ts src/__tests__/revenuecatCreditGate.test.ts src/__tests__/revenuecatClient.test.ts src/__tests__/artifactQueue.test.ts src/__tests__/queueHandlers.test.ts`
- `supabase/tests/revenuecat_subscription_lifecycle.sql`: fixtures sintéticas para executar dentro de transação com `ROLLBACK`, depois da migração. Não usa contas reais.
