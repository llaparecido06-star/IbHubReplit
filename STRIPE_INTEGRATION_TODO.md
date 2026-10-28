# Stripe Checkout — configuração e pendências

## Estado desta entrega

Adaptação do Checkout Studio aos quatro fluxos já existentes. **Não é a migração para a nova conta Stripe.**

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

## Troca de conta — ainda pendente

- A chave nova está separada em `STRIPE_NEW_SECRET_KEY`; não a copiar para arquivos, chat ou variáveis de frontend.
- Os dez preços enviados pelo usuário foram conferidos na nova conta. Ainda não foram aplicados ao catálogo da aplicação.
- A oferta da conta nova está preparada para os cinco produtos mensais, com 50% na primeira mensalidade e término em 06/11/2026 às 23h59 de Brasília.
- Preparar identificação da conta por cliente/assinatura, tratamento independente dos webhooks e gestão dos assinantes antigos antes de direcionar novas vendas para a conta nova.
- Conferir também pacotes de créditos, preços anuais sem recorrência eventualmente existentes e portal de assinaturas. Os cinco preços anuais enviados são recorrentes, não preços de pagamento único.
- Publicar somente após essas validações e confirmação da configuração do ambiente publicado. Esta entrega não publica o projeto.

## Verificação segura

Os testes HTTP usam fixtures e mocks, sem banco ou contas reais e sem criar sessões Stripe reais. Cobrem os quatro fluxos, separação de desconto/código promocional, metadata, aceite condicionado e falhas do provedor.

Uma validação futura com o provedor deve ocorrer em ambiente de teste isolado, com chaves, preços e clientes do mesmo ambiente. Cartões de teste não devem ser usados no checkout de produção. Não realizar compras reais como parte dos testes.

Documentação: <https://docs.stripe.com/api/checkout/sessions/create> e <https://docs.stripe.com/payments/checkout/name-collection>.
