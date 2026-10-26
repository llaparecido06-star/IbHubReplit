# Push de mensagens e credenciais iOS

## Evidência e limites

Os logs consultados rejeitaram tickets com `InvalidCredentials` e ausência de
APNs no projeto associado ao token. O projeto configurado no código não basta
para identificar o projeto de tokens antigos. O usuário confirmou que a versão
iOS foi publicada pelo botão Publicar do Replit. Não houve sessão Expo Launch
disponível nesta consulta para vincular aquela instalação a um build; essa ausência
de metadados não invalida a publicação confirmada pelo usuário.

Não inferir plataforma/projeto/versão pelo prefixo do token. A nova inscrição
registra explicitamente `expo_project_id`, `platform`, `app_version` (manifesto)
e `native_build_version` (binário). Registros antigos sem metadados permanecem
desconhecidos; não preencher retrospectivamente por suposição.

Consulta **somente leitura**, em sessão administrativa autorizada do Supabase
externo, sem selecionar tokens, IDs de usuários ou conteúdo:

```sql
select expo_project_id, platform, app_version, native_build_version, count(*) as registros
from public.push_tokens
group by expo_project_id, platform, app_version, native_build_version
order by count(*) desc;
```

Compare o projeto registrado com o projeto do build no fluxo gerenciado e com
o projeto citado no erro original. Diferença de slug sozinha não prova
diferença de projeto; a comparação conclusiva usa o ID do projeto.

## Rollout obrigatório

1. Aplicar `supabase/migrations/v209_message_push_outbox.sql` no **Supabase externo**.
   Não há substituição pelo banco gerenciado Replit. A migração é aditiva e não
   dispara notificações, modifica planos ou renova créditos.
2. Publicar a API com o consumidor atualizado. Os tipos `expoPushUser`,
   `webPushUser` e `expoReceiptCheck` existentes são reutilizados.
3. Distribuir o app atualizado. Clientes antigos podem chamar `/push/send`,
   mas recebem uma resposta explícita de delegação, sem novo disparo.
4. Verificar separadamente cada plataforma e build instalado.

A API não faz fallback para um INSERT sem outbox se a RPC não existir.
Sem a migração, o envio retorna indisponibilidade, em vez de perder o push.
Não iniciar o consumidor atualizado contra a fila real antes da migração.

## Regularização APNs pelo fluxo gerenciado

- Abrir a publicação iOS no Replit e conferir a conta Apple, o aplicativo,
  o projeto Expo e o build. Concluir as ações de autorização/configuração
  solicitadas pelo fluxo gerenciado. Não executar EAS CLI.
- Se o fluxo não oferecer a regularização, consultar os diagnósticos da publicação
  e o suporte do fluxo gerenciado; não substituir o projeto nem apagar tokens
  para tentar resolver credenciais ausentes.
- A chave de assinatura de compras/RevenueCat **não** substitui APNs.
  Não expor nem copiar chaves para logs, relatórios ou código.
- Preservar os bloqueios iOS de `setNotificationHandler` e listeners void.
  Eles previnem um crash nativo e não são a causa de APNs inexistente.

## Envio controlado — somente após configuração e autorização

1. Identificar em canal privado o único iPhone/conta autorizado; confirmar
   versão/build, permissão do sistema, projeto registrado e ambiente.
2. Colocar o aplicativo em segundo plano e enviar **uma única mensagem**
   autorizada. Não usar broadcast nem recuperar toda a dead-letter.
3. Verificar separadamente: transação mensagem/outbox, ticket Expo, comprovante
   Expo/APNs, alerta visível no iPhone e toque abrindo a conversa correta.
4. Repetir a checagem de navegação em partida fria se autorizado. Não registrar
   conteúdo, token, e-mail ou identificadores pessoais no diagnóstico.

Nenhum envio real foi autorizado/executado durante os testes com fixtures.
HTTP 200, ticket aceito e comprovante aceito não provam exibição no aparelho.

## Recuperação, idempotência e privacidade

Mensagem e jobs são uma única transação. `message_id` mantém uma repetição
idêntica sem recriar mensagem/jobs; conteúdo diferente com o mesmo ID retorna
conflito. O usuário não deve reenviar manualmente uma mensagem ambígua sem
primeiro consultar a conversa.

Checkpoints por entrega e impressão SHA-256 do token evitam reenviar tickets
**já conhecidos como aceitos** após falhas parciais ou falha no agendamento do
comprovante. Nenhum token é armazenado nessa tabela; acesso somente service-role.
Não há garantia exatamente uma vez quando o processo cai entre aceitação
externa e persistência do ticket: a Expo não oferece chave idempotente de envio.

Os logs diferenciam ausência de token, envio não confirmado, ticket rejeitado,
credenciais APNs/FCM e comprovante pendente/aceito/rejeitado. Mensagens livres do
provedor são convertidas em categorias fixas, nunca impressas. Não registrar
contexto legado com usuário, IDs de recibo, token/sufixo ou conteúdo.
