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

## Verificação sem compras reais

- `pnpm --filter @workspace/ibhub run test:subscriptions`
- `pnpm --filter @workspace/api-server exec vitest run src/__tests__/revenuecatLifecycle.test.ts src/__tests__/revenuecatCreditGate.test.ts src/__tests__/revenuecatClient.test.ts src/__tests__/artifactQueue.test.ts src/__tests__/queueHandlers.test.ts`
- `supabase/tests/revenuecat_subscription_lifecycle.sql`: fixtures sintéticas para executar dentro de transação com `ROLLBACK`, depois da migração. Não usa contas reais.
