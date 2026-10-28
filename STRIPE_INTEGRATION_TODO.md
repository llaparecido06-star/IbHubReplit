# Stripe Checkout — configuração e pendências

## Estado desta entrega

Adaptação do Checkout Studio aos quatro fluxos já existentes e preparação da operação com duas contas. **A nova conta NÃO está ativada para vendas e nenhuma assinatura foi migrada.**

Código: [artifacts/api-server/src/routes/stripe.ts](artifacts/api-server/src/routes/stripe.ts).
Testes HTTP com banco e Stripe simulados:
[artifacts/api-server/src/__tests__/launchOfferHttp.test.ts](artifacts/api-server/src/__tests__/launchOfferHttp.test.ts).

## Valores a substituir

Não foram introduzidos preços, URLs ou modos fictícios. Os preços continuam vindo do catálogo vigente e os destinos reais continuam usando `WEB_BASE_URL` e a validação existente de URLs.

Não substituir os preços do catálogo nem `STRIPE_SECRET_KEY` pela nova conta isoladamente: clientes, assinaturas, portal, webhooks e gestão da conta antiga precisam continuar consistentes.

## Parâmetros configurados

| Parâmetro | Valor |
|---|---|
| `ui_mode` | `hosted_page`, compatível com o SDK Stripe 22 instalado |
| `billing_address_collection` | `auto` |
| `phone_number_collection.enabled` | `true` |
| `automatic_tax.enabled` | `false`; não altera o tratamento fiscal das vendas |
| `payment_method_collection` | `always`, somente em assinaturas |
| `submit_type` | `auto` |
| `tax_id_collection` | `enabled: true`, `required: if_supported` |
| `name_collection` | Nome individual e empresarial habilitados, conforme o arquivo |
| `saved_payment_method_options.payment_method_save` | `enabled`; oferece escolha de salvar o meio de pagamento |
| `integration_identifier` | `hosted_web_0001` |
| `origin_context` | `web` |
| `allow_promotion_codes` | `true` nos fluxos sem desconto automático |
| `discounts` | No lançamento, somente o desconto validado no servidor; nunca simultâneo a `allow_promotion_codes` |
| `consent_collection.terms_of_service` | `required` somente quando `STRIPE_CHECKOUT_TERMS_READY=true` |

Preservados: autenticação, cliente associado à conta, preços/quantidades reais, metadata de usuário/plano/pacote, metadata da assinatura, validação da oferta, chave de idempotência existente do lançamento, locale e atualização cadastral do cliente. Nenhum webhook, plano, crédito, assinatura ou chave Stripe foi migrado por esta entrega.

## Aceite dos termos — pendência antes de ativar

1. Na conta Stripe que efetivamente cria o checkout, configurar e verificar a URL pública dos termos nas informações públicas da empresa: <https://dashboard.stripe.com/settings/public>.
2. A aplicação possui a rota `/termos-de-uso`. Conferir seu conteúdo e domínio publicado antes de usá-la como URL legal; não usar endereço de desenvolvimento.
3. Confirmar essa configuração antes de definir `STRIPE_CHECKOUT_TERMS_READY=true` no ambiente do servidor. Até lá, o novo aceite obrigatório fica desativado para não bloquear todos os pagamentos por ausência da URL no Stripe.
4. Ao trocar a conta de cobrança, confirmar a URL dos termos na conta nova antes de manter a opção ativa. O flag não configura nem verifica essa URL automaticamente.
5. A exigência de nome empresarial foi mantida como no arquivo; ela pode tornar a contratação individual mais longa e alterar a disponibilidade de botões rápidos. Uma alteração dessa exigência deve ser decidida separadamente.

## Troca controlada de conta — preparada, ainda NÃO ativada

- A chave nova continua separada em `STRIPE_NEW_SECRET_KEY`. **Não substituir `STRIPE_SECRET_KEY` nem o segredo do webhook antigo.** Clientes antigos seguem associados à conta antiga, clientes novos recebem um identificador separado. O plano da assinatura guarda a conta responsável. Portal, gestão financeira, alterações de plano e o benefício de convidado usam a conta da assinatura. **Novos pacotes de créditos seguem a conta de novas vendas**, mesmo quando a assinatura que autoriza a compra continua na conta antiga; eventos de pacotes antigos continuam aceitos pela conta original. Nenhuma assinatura/cartão foi migrado.
- Os cinco preços mensais e cinco anuais recorrentes da nova conta ficam no servidor, separados do catálogo de preços antigos, com conferência do preço real na Stripe antes de abrir cada checkout. Anual único **não tem preço na conta nova** e devolve indisponível; não converter preço anual recorrente em pagamento único. Pacotes permanecem com preço dinâmico do catálogo.
- Eventos de webhook são autenticados com o segredo **da própria conta**, sem confiar em conta, plano ou titular enviados pelo cliente. Com o esquema novo habilitado, uma reserva única protege o checkout e um registro persistente por conta/evento, com lease por usuário, permite repetição após falha sem processar duas vezes. Dados financeiros continuam no Supabase externo da aplicação.
- Na conferência inicial de 28/10/2026, a nova conta tinha **10/10 preços válidos**, um código OFERTA50OFF ativo com 50% por um mês e restrição aos cinco produtos mensais, mas nenhum webhook.
- Depois, foi configurado um destino de webhook ativo em produção para `https://www.ibhub.com.br/api/stripe/webhook`, preservando os 21 eventos selecionados pelo proprietário e acrescentando `customer.subscription.deleted`; os cinco eventos exigidos pelo servidor estão presentes. O segredo de assinatura separado foi salvo em `STRIPE_NEW_WEBHOOK_SECRET`. **Ainda não houve entrega de evento autenticado.** O destino permanece na versão `2026-09-30.endive`, enquanto o SDK do servidor usa `2026-03-25.dahlia`; a API da Stripe não oferece alteração da versão de um destino existente. Verificar compatibilidade com um evento de teste seguro antes do corte.
- A configuração de portal da conta nova está ativa: `STRIPE_NEW_PORTAL_CONFIGURATION_ID` foi definido apenas em produção. Permite atualização de cobrança, histórico de faturas e cancelamento ao fim do período; troca de planos e login público do portal ficam desativados. Não foram alteradas assinaturas.

### Sequência obrigatória antes da virada

1. Aplicar `supabase/migrations/v210_stripe_account_transition.sql` **somente ao Supabase externo correto**, conferindo ACLs e a implantação das funções e colunas. A migração é aditiva e não muda planos/saldos. Não configurar `STRIPE_DUAL_ACCOUNT_READY=true` antes de aplicá-la.
2. O webhook e seu segredo novo já foram cadastrados; **falta testar a entrega/autenticação de um evento seguro da Stripe e a compatibilidade do payload da versão diferente**, sem compra real. Manter o webhook e segredo antigos.
3. O portal e seu ID não secreto já foram configurados. Validar URL de termos nessa conta antes de habilitar o aceite obrigatório.
4. Conferir a chave nova por leitura da identidade da conta e os dez preços + oferta de novo; definir `STRIPE_NEW_ACCOUNT_VERIFIED=acct_1UQTTwQm4E2r8Aup` **somente depois da conferência**. Testar assinatura inválida, falha/retry e acesso/portal com fixtures antes de ativar o tráfego.
5. Quando todas as dependências estiverem implantadas e autorizadas: `STRIPE_DUAL_ACCOUNT_READY=true` (mantendo vendas antigas) e, **separadamente**, `STRIPE_CHECKOUT_ACCOUNT=new` para novas vendas. Sem a migração, os segredos novos, a configuração do portal e a confirmação da conta, a troca falha sem iniciar pagamento.
6. Acompanhar eventos, liberações, portal e painel financeiro das duas contas antes de tratar eventual migração de assinaturas existentes. Qualquer migração entre empresas requer consulta à Stripe e autorização específica; não assumir portabilidade de cartões.

O webhook e o portal foram configurados diretamente no provedor depois da preparação do código. **Não foi aplicada a migração nem ativada a troca de conta**. Esta etapa não publica nem faz compras reais.

## Verificação segura

Os testes HTTP usam fixtures e mocks, sem contas reais e sem criar sessões Stripe reais. Cobrem os quatro fluxos, separação de desconto/código promocional, metadata, aceite condicionado, falhas do provedor e a transição de conta. A migração SQL foi exercitada em PGlite local isolado (reservas, repetição/falha, leases e permissões de colunas), sem aplicação no Supabase real.

Na conferência somente leitura do Supabase externo e da Stripe antiga, as seis assinaturas Stripe registradas tinham clientes correspondentes no provedor e status coincidente. Não foi alterado nenhum cadastro, assinatura ou saldo.

Uma validação futura com o provedor deve ocorrer em ambiente de teste isolado, com chaves, preços e clientes do mesmo ambiente. Cartões de teste não devem ser usados no checkout de produção. Não realizar compras reais como parte dos testes.

Documentação: <https://docs.stripe.com/api/checkout/sessions/create> e <https://docs.stripe.com/payments/checkout/name-collection>.
