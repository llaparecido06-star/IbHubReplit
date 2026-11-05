# Adequação Android: Google Play

## Estado e limites

Esta atualização não certifica conformidade do pacote já publicado. Não altera
assinaturas, planos, créditos, contratos Stripe ou configuração de cobrança dos
provedores. Exige uma nova distribuição Android para afetar a versão da loja.

O aplicativo Android existe no RevenueCat, mas a consulta somente leitura
retornou `play_service_account_credentials_configured: false`. Uma chave pública
`goog_` sozinha não comprova configuração ou elegibilidade para vender.
Não foram criados produtos, pagamentos ou clientes nesta verificação.

## Decisão comercial confirmada

O responsável escolheu **Android apenas para consumo** em 05/11/2026.
Não habilitar compras nativas nem checkout externo nesse app sem uma nova
decisão explícita. Web e iOS mantêm seus respectivos fluxos de venda.

## Comportamento seguro no Android apenas para consumo

- Planos e ambas as entradas de pacotes de IA mostram indisponibilidade de novas
  compras no Android. Handlers também impedem checkout externo, inclusive quando
  a tela é aberta por deep link. O site continua com suas compras normais.
- A ausência de configuração de produção não seleciona Test Store. Nas superfícies
  que permitem compra, desenvolvimento/Expo Go continuam isolados na Test Store.
- O SDK não realiza consultas quando não foi configurado. Falha de configuração
  não deve bloquear inicialização nem autorizar compra anônima.
- Os benefícios existentes continuam sendo determinados pelo servidor.
- O portal Stripe não é aberto pelo Android, pois uma mudança da configuração
  do portal poderia oferecer contratação externa. A gestão e o portal existentes
  no site não foram alterados. O app mostra a informação de que a assinatura
  não pode ser gerenciada no aplicativo.
- O SDK de compras não é inicializado no Android; o consumo permanece baseado
  nos benefícios verificados pelo servidor.

## Localização

Android solicita somente `ACCESS_COARSE_LOCATION` por ação do usuário.
Precisa e background estão bloqueadas também contra injeção por bibliotecas.
A publicação usa cidade/região, não endereço/distrito, e mantém entrada manual
quando o usuário nega a permissão. Não houve alteração da localização iOS.
Conferir o manifesto final depois do build; `app.json` não é o manifesto
do pacote atualmente distribuído.

## Se houver uma decisão futura de habilitar Google Play Billing

1. Configurar e validar credenciais Google Play no aplicativo Android correto
   do RevenueCat, pelo painel seguro do provedor. Nunca usar chave APNs, Apple
   de compras ou credencial de outro aplicativo.
2. Validar produtos/base plans da Play Store, preços, disponibilidade regional,
   packages, offerings e entitlements reais. Não reutilizar catálogo Test Store
   como se fosse Google Play nem copiar valores antigos de scripts de seed.
3. Conferir no backend autenticação, identidade do usuário, reconhecimento de
   produtos Android/base plans, verificação no provedor e concessões idempotentes,
   incluindo ciclos, pacotes, renovação, reembolso, disputa e compras pendentes.
4. Implementar a UI Android com preço e termos retornados pela loja, gestão de
   assinatura por sua origem e proteção contra vínculo duplicado com Stripe.
5. Testar em faixa interna com usuários de teste autorizados. Não usar contas
   reais para validar cobranças, créditos ou cancelamentos.
6. Só então retirar a indisponibilidade e distribuir uma nova versão.

## Pendências do Play Console e requisitos futuros

- Conferir declaração de comerciante até 01/02/2027.
- Rever Dados de segurança, permissões do manifesto e países de distribuição,
  inclusive eventual obrigação japonesa até 01/12/2026.
- Validar Android Vitals/memória e otimização DEX a partir de fevereiro/2027.
  Não habilitar R8/shrink de forma cega em um app React Native sem testar o build.
- Planejar Restore Credentials para abril/2027. Não solucionar com backup
  irrestrito de tokens; `allowBackup` continua inalterado.
- Conferir regras de localização para 27/01/2027 e mudanças de API alvo.
- O chat IA de Mercado não implica uso da API Android AppFunctions.

Fontes:
- https://support.google.com/googleplay/android-developer/table/12921780
- https://support.google.com/googleplay/android-developer/answer/10281818
- https://support.google.com/googleplay/android-developer/answer/12570971
- https://support.google.com/googleplay/android-developer/answer/16909972
- https://support.google.com/googleplay/android-developer/answer/17492799
