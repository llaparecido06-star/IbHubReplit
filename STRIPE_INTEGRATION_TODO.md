# Stripe Checkout — configuração e pendências

## Estado desta entrega

Adaptação do Checkout Studio aos quatro fluxos já existentes e operação com duas contas. **A seleção `checkoutAccount=new` foi confirmada no processo de produção publicado, por evento real não financeiro gerado pela Stripe. Nenhuma assinatura foi migrada e nenhuma compra real foi realizada nos testes.**

Código: [artifacts/api-server/src/routes/stripe.ts](artifacts/api-server/src/routes/stripe.ts).
Testes HTTP com banco e Stripe simulados:
[artifacts/api-server/src/__tests__/launchOfferHttp.test.ts](artifacts/api-server/src/__tests__/launchOfferHttp.test.ts).

## Alinhamento do anual integral com renovação automática

O usuário confirmou pagamento integral do ano, 12 meses de acesso e renovação
automática anual. A implementação nova de `/assinar` precisa ser republicada:

- `GET /api/stripe/sales-catalog` fornece somente os preços públicos efetivos da
  conta selecionada para novas vendas. Não expõe clientes, segredos ou assinaturas.
- Na conta nova, a página usa os cinco preços anuais de intervalo `year`,
  cobra/exibe o valor integral com `/ano` e não oferece o anual único indisponível.
  O total anual não é multiplicado por 12. A modalidade anual sobrevive ao login.
- A projeção não sobrescreve a tabela `plans`, preços legados ou contratos
  existentes. A conta antiga conserva seu catálogo e sua gestão.
- Uma falha ao carregar o catálogo não libera compra com preços antigos em cache.
- Valores Stripe foram preservados: os totais anuais cadastrados estão R$ 0,09
  acima de dez mensalidades; por isso a página diz “cerca de 2 meses de economia”,
  sem prometer uma redução exata que difere do valor cobrado.
- Nenhuma compra, cliente, assinatura, saldo ou preço foi criado/alterado no
  provedor para este alinhamento. Webhooks e descontos mensais foram preservados.
- Verificação: testes HTTP e testes puros de projeção/retorno do login,
  typechecks e builds passaram. O navegador validou os cinco totais anuais,
  retorno do login, tela móvel e erro 503 usando uma fixture do catálogo novo,
  com chamadas de pagamento bloqueadas. Não houve transação real ponta a ponta.
- O ambiente de desenvolvimento foi alinhado aos mesmos quatro parâmetros
  não secretos de seleção/liberação da conta nova de produção. Após reiniciar,
  a API de desenvolvimento retornou `account=new` e os cinco valores anuais.
  Essa configuração não mudou assinaturas antigas nem a seleção de produção.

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
- Depois, foi configurado um destino de webhook ativo em produção para `https://www.ibhub.com.br/api/stripe/webhook`, preservando os 21 eventos selecionados pelo proprietário e acrescentando `customer.subscription.deleted`; os cinco eventos exigidos pelo servidor estão presentes. O segredo de assinatura separado foi salvo em `STRIPE_NEW_WEBHOOK_SECRET`. **Ainda não houve entrega de evento autenticado em produção.** O destino permanece na versão `2026-09-30.endive`, enquanto o SDK do servidor usa `2026-03-25.dahlia`; a API da Stripe não oferece alteração da versão de um destino existente. Testes com assinatura criptográfica real do SDK e snapshot Endive simulado passaram; ainda é preciso comprovar o recebimento de um evento não financeiro produzido pela Stripe.
- A configuração de portal da conta nova está ativa: `STRIPE_NEW_PORTAL_CONFIGURATION_ID` foi definido apenas em produção. Permite atualização de cobrança, histórico de faturas e cancelamento ao fim do período; troca de planos e login público do portal ficam desativados. Não foram alteradas assinaturas.
- A migração aditiva v210 foi aplicada no **Supabase externo da aplicação**, com CA verificada e checagem transacional: dados existentes dos perfis e privilégios das colunas antigas permaneceram iguais; as novas tabelas usam RLS e funções somente para `service_role`. Em produção, `STRIPE_DUAL_ACCOUNT_READY=true` e `STRIPE_NEW_ACCOUNT_VERIFIED` estão preparados, mas `STRIPE_CHECKOUT_ACCOUNT=legacy` mantém as vendas na conta antiga. **O código ainda precisa ser publicado pelo usuário para reconhecer os webhooks novos.**
- Os dez preços recorrentes e a oferta foram reconfirmados em leitura do provedor. O cupom já tinha restrição aos cinco produtos mensais: a expansão de `promotion.coupon` omitia `applies_to`; consulta explícita de `coupon.applies_to` confirmou a restrição. O servidor passou a exigir essa expansão e a recusar um cupom irrestrito sem abrir checkout. Nenhum cupom foi substituído.

### Sequência obrigatória antes da virada

1. Migração aplicada e validada; não reaplicar em outro banco. O checkout continua apontando à conta antiga.
2. **Publicar o código preparado com `STRIPE_CHECKOUT_ACCOUNT=legacy`** pelo painel do Replit; confirmar inicialização da API e preservação das assinaturas antigas. Depois, testar a entrega/autenticação de um evento seguro da Stripe e a compatibilidade do payload da versão diferente, sem compra real. Uma opção segura é assinar temporariamente `billing_portal.configuration.updated`, alterar somente metadados internos do portal, conferir a entrega autenticada e retirar essa assinatura extra. Não usar um evento de cliente ou pagamento real para o diagnóstico. Manter o webhook e segredo antigos.
3. O portal e seu ID não secreto já foram configurados. Validar URL de termos nessa conta antes de habilitar o aceite obrigatório.
4. A identidade da conta, os dez preços, o cupom restrito, assinatura inválida, falha/retry e acesso/portal foram verificados sem compras. O reconhecimento das duas contas já está preparado, com checkout legado explícito.
5. **Somente após comprovar um webhook assinado vindo da Stripe em produção e a implantação do código**, alterar separadamente `STRIPE_CHECKOUT_ACCOUNT=new` para novas vendas, conforme autorizado pelo usuário se tudo estiver correto. Se a entrega ou benefício falhar, manter `legacy` e investigar; não criar pagamentos de teste reais.
6. Acompanhar eventos, liberações, portal e painel financeiro das duas contas antes de tratar eventual migração de assinaturas existentes. Qualquer migração entre empresas requer consulta à Stripe e autorização específica; não assumir portabilidade de cartões.

O webhook, o portal e a migração de esquema estão configurados; o código de reconhecimento das duas contas foi publicado e validado com evento real não financeiro. **A configuração de novas vendas está em `new` e foi confirmada no processo efetivamente publicado às 17:06:38 UTC de 28/10/2026.** Nenhuma compra real foi realizada.

## Verificação segura

### Entrega real verificada em 28/10/2026

- A versão nova passou a atender os dois domínios. A investigação de implantação confirmou que os HTTP 400 anteriores ocorreram antes da conclusão da publicação, não depois dela.
- Às 16:37:39 UTC (13:37:39 BRT), um evento **gerado pela Stripe** de `billing_portal.configuration.updated`, snapshot `2026-09-30.endive`, chegou à API publicada: assinatura reconhecida como conta nova, payload identificado como configuração de portal e HTTP 200 correlacionado pelo mesmo ID de requisição. O provedor confirmou zero entregas pendentes.
- O teste alterou apenas metadados internos do portal. A assinatura temporária desse tipo de evento foi retirada, preservando os 22 eventos originais, e o metadado foi restaurado. Nenhum cliente, compra, assinatura ou saldo foi criado ou alterado.
- Dez preços recorrentes, identidade da conta, portal e cupom restrito aos cinco produtos mensais foram reconfirmados no provedor.
- Após a republicação, às 17:06:38 UTC (14:06:38 BRT), um novo evento de configuração de portal **gerado pela Stripe** foi recebido em produção com `signatureVerified=true`, `account=new` e `checkoutAccount=new`. A resposta HTTP 200 foi correlacionada à mesma requisição; o provedor confirmou zero entregas pendentes. Assinaturas sintéticas nova e antiga receberam HTTP 200; assinatura inválida recebeu HTTP 400. A configuração temporária de diagnóstico foi retirada e o metadado restaurado.
- Os 70 testes de contratos, assinaturas, oferta, falhas, repetição/idempotência e créditos passaram novamente. As duas configurações de portal estão ativas; os dez preços recorrentes e a oferta restrita aos cinco produtos mensais foram reconfirmados. Os cinco pacotes de créditos ativos no Supabase externo possuem preços positivos inteiros e cotas válidas; sua criação de checkout e concessão continuam verificadas apenas por fixtures, não por compra real.
- **Limites desta validação:** não houve pagamento real nem concessão de benefícios a um usuário real. Pagamento anual único continua indisponível na conta nova e é recusado sem criar checkout; os preços anuais novos são recorrentes. O Plan Builder ainda contém os preços antigos para preservação da operação legada; não interpretar isso como seleção da conta antiga para novas vendas.

Os testes HTTP usam fixtures e mocks, sem contas reais e sem criar sessões Stripe reais. Cobrem os quatro fluxos, separação de desconto/código promocional, metadata, aceite condicionado, falhas do provedor e a transição de conta. Antes da instalação autorizada no Supabase externo, a migração SQL foi exercitada em PGlite local isolado (reservas, repetição/falha, leases e permissões de colunas).

Na conferência somente leitura do Supabase externo e da Stripe antiga, as seis assinaturas Stripe registradas tinham clientes correspondentes no provedor e status coincidente. Não foi alterado nenhum cadastro, assinatura ou saldo.

Uma validação futura com o provedor deve ocorrer em ambiente de teste isolado, com chaves, preços e clientes do mesmo ambiente. Cartões de teste não devem ser usados no checkout de produção. Não realizar compras reais como parte dos testes.

Documentação: <https://docs.stripe.com/api/checkout/sessions/create> e <https://docs.stripe.com/payments/checkout/name-collection>.
