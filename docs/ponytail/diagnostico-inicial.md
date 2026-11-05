# ibhub — primeiro diagnóstico Ponytail

**Data:** 3 de novembro de 2026. **Modalidade:** leitura estática, sem correções.
**Método e atribuição:** [adaptação local](README.md) da referência Ponytail fixa.
**Base de leitura:** checkout local em `0354c3d0`; linhas abaixo correspondem
ao código lido, não a uma certificação do código publicado.

## O que este repositório faz

O ibhub conecta profissionais e empresas do vinho em aplicativos web e mobile,
com conteúdo, conversas, eventos e dados de mercado. Uma API integra Supabase,
pagamentos Stripe/RevenueCat, carteiras de créditos, arquivos e entregas
assíncronas de e-mail e notificações.

**Carga assumida:** vários usuários e possíveis instâncias da API simultâneos,
com novas tentativas de pagamento e falhas transitórias de rede/processo.
Não foram medidos usuários simultâneos, volume de filas ou tráfego.

## Resumo

Foram selecionados **10 achados**, priorizando autorização de conversas,
concessão de créditos e continuidade das tarefas em segundo plano. Nenhuma
correção foi aplicada. “Confirmado por leitura” comprova o comportamento
do código sob o cenário descrito, não que o problema ocorreu em produção.

| Nº | Prioridade | Natureza | Assunto |
| --- | --- | --- | --- |
| 1 | P1 — alta | Segurança / autorização | Inclusão automática em conversa direta alheia |
| 2 | P1 — alta | Integridade financeira | Compra RevenueCat registrada antes de conceder créditos |
| 3 | P1 — alta | Integridade financeira, condicional | Fallback não atômico após erro de concessão |
| 4 | P1 — alta | Disponibilidade | Worker encerra após falha ao buscar tarefas |
| 5 | P2 — média | Privacidade / ciclo de vida | Microfone pode iniciar depois de sair da tela |
| 6 | P2 — média | Risco de compatibilidade, condicional | Fila antiga pode reivindicar tipos desconhecidos |
| 7 | P2 — média | Lacuna de validação | CI não aciona duas suítes já existentes |
| 8 | P2 — média | Trabalho repetido / disponibilidade | JWT validado remotamente mais de uma vez |
| 9 | P3 — baixa | Limpeza candidata | Guard de compra exportado sem chamador encontrado |
| 10 | P3 — baixa | Limpeza candidata | Plugin de áudio fora das configurações examinadas |

## Corrigir primeiro

### 1. A recuperação de participantes não prova que a conversa pertence ao usuário

- **Localização:** `artifacts/api-server/src/routes/messages.ts:75-134,180-184`;
  `supabase/migrations/v209_message_push_outbox.sql:54-60`.
- **O que faz:** `POST /messages/send` verifica a identidade do remetente e
  tenta recuperar uma participação ausente antes de persistir a mensagem.
- **Cenário e evidência:** usuário autenticado informa seu próprio `sender_id`
  e o UUID válido de uma conversa direta de terceiros. Sem participação
  correspondente, o ramo `!found` só rejeita grupos; para conversa direta,
  insere o próprio chamador com `accepted: true` usando service-role.
- **Impacto:** se essa escrita for aceita, cria participação indevida. A
  verificação SQL posterior consulta a mesma tabela recém-modificada e não
  desfaz esse problema; ela não prova pertencimento anterior. Isso pode abrir
  caminho para envio indevido e acesso condicionado à participação.
- **Menor correção sugerida:** recusar com 403 quando não houver participação
  comprovada. Se a recuperação legada for indispensável, exigir prova
  independente de pertencimento antes da escrita; erro de consulta também
  deve impedir a recuperação. Manter a proteção SQL.
- **Confirmação e limites:** falha de autorização demonstrável pelo fluxo
  local, condicionada à aceitação da escrita pelo banco. Não houve tentativa
  de exploração, leitura de conversas ou verificação de triggers publicados.
  Não é o mesmo problema que separar caixas empresariais e pessoais.

### 2. Reinício entre registrar compra e conceder saldo deixa créditos sem entrega

- **Localização:** `artifacts/api-server/src/routes/revenuecat.ts:176-225`;
  `artifacts/api-server/src/lib/creditUtils.ts:705-716`;
  `artifacts/ibhub/lib/revenuecat.tsx:147-168`.
- **O que faz:** verifica uma transação consumível no provedor, registra sua
  identidade para evitar repetição e depois concede créditos.
- **Cenário e evidência:** o processo cai após o `upsert` em
  `credit_purchase_log`, mas antes de `addOneTimeIaCredits`. Na nova tentativa,
  o registro já existe e o endpoint devolve sucesso com `already_processed`
  e zero créditos, sem verificar que a concessão realmente ocorreu.
- **Impacto:** compra válida pode ficar marcada como processada sem saldo.
  O `catch` que apaga o registro não executa em queda do processo; tampouco
  garante recuperação se a própria remoção falhar.
- **Menor correção sugerida:** após verificação externa, confirmar deduplicação
  e concessão na mesma transação SQL, identificada pela transação do provedor.
  A nova tentativa deve recuperar o resultado efetivamente confirmado.
  O fluxo Stripe usa uma RPC transacional e serve de referência de padrão,
  não de função a reutilizar sem conferir contratos de carteira.
- **Confirmação e limites:** janela confirmada por leitura; nenhuma compra,
  concessão ou simulação com dados reais foi executada. A RPC do incremento
  isolado não torna o registro de compra e a concessão uma operação única.

### 3. Um erro na RPC de créditos ativa escrita de saldo sem atomicidade

- **Localização:** `artifacts/api-server/src/lib/creditUtils.ts:705-740`;
  chamador em `artifacts/api-server/src/routes/revenuecat.ts:208-215`.
- **O que faz:** tenta incrementar créditos com uma função do banco; se ela
  retornar erro, usa o saldo previamente lido para gravar um novo valor.
- **Cenário e evidência:** com erro na RPC, duas compras leem saldo 10 e ambas
  adicionam 20 usando `UPDATE credits_remaining = 30`; o resultado deveria ser
  50. O fallback é acionado por qualquer `rpcErr`, não só por função ausente.
  Outro cenário possível é resposta perdida após commit: o código não
  distingue esse caso de falha anterior à concessão.
- **Impacto:** saldo pode perder um incremento concorrente ou ser regravado
  a partir de leitura antiga. Erros transitórios não demonstram que a função
  esteja ausente e não justificam trocar de mecanismo financeiro.
- **Menor correção sugerida:** não fazer atualização financeira
  leitura–cálculo–escrita após erro. Exigir a operação atômica e idempotente do
  achado 2; falhar explicitamente quando ela estiver indisponível.
- **Confirmação e limites:** risco condicional comprovado pelo fallback;
  não se verificou se esse caminho foi ativado no banco publicado.

### 4. Uma falha ao buscar tarefas encerra o worker sem recuperação automática

- **Localização:** `artifacts/api-server/src/lib/artifactQueue.ts:19-21,28-39,74-81,116`;
  `artifacts/api-server/src/index.ts:36-49`;
  `artifacts/api-server/src/routes/health.ts:8-17,38-53`.
- **O que faz:** um worker busca e executa e-mails, push, sincronizações e
  outras tarefas; as rotas HTTP continuam no mesmo processo.
- **Cenário e evidência:** erro de rede/banco em `claimArtifacts` escapa do
  laço antes do tratamento individual de jobs. O `catch` em `index.ts` apenas
  registra o encerramento e não reinicia o worker. Após a recuperação do
  banco, `/readyz` pode voltar a 200 porque testa somente uma consulta.
- **Impacto:** a API parece disponível, mas as tarefas dessa instância param
  até reinício externo. Outras instâncias podem reduzir o impacto, sem
  corrigir a instância afetada.
- **Menor correção sugerida:** tratar falhas transitórias de claim dentro do
  laço, com espera limitada entre tentativas e respeito ao encerramento.
  Expor falha terminal do worker à prontidão se ela puder persistir.
- **Confirmação e limites:** fluxo confirmado por leitura. Os testes de
  `artifactQueue.test.ts` incluem falha de handler, mas os casos lidos não
  exercitam recuperação de erro do claim. Não houve indisponibilidade induzida.

## Deveria corrigir

### 5. A permissão do microfone pode chegar depois da desmontagem da tela

- **Localização:** `artifacts/web/src/components/chat/AudioRecorder.tsx:88-103,112-175`;
  uso em `artifacts/web/src/pages/app/GrupoChatPage.tsx:726-731`.
- **O que faz:** pede acesso ao microfone, cria um `MediaRecorder` e libera
  os recursos quando o componente sai da tela.
- **Cenário e evidência:** pedir permissão, sair da conversa enquanto o prompt
  está aberto e autorizar depois. O cleanup ocorre antes de o stream existir;
  após o `await getUserMedia`, não há teste de montagem/cancelamento antes
  de guardar o stream, iniciar a gravação e criar o intervalo.
- **Impacto:** pode manter microfone e gravação ativos fora da tela, pelo menos
  até outro mecanismo parar os recursos; o limite normal é de duração, não
  uma garantia de cancelamento imediato.
- **Menor correção sugerida:** invalidar a solicitação na desmontagem e,
  ao resolver a permissão, parar imediatamente as tracks se a solicitação
  não estiver mais ativa. Não iniciar recorder nem timer nesse ramo.
- **Confirmação e limites:** corrida demonstrável por leitura, não reproduzida
  em navegador. Não se generaliza esse achado para gravações nativas do Expo.

### 6. Compatibilidade com a fila antiga abandona a seleção de tipos suportados

- **Localização:** `artifacts/api-server/src/lib/artifactQueue.ts:28-39,90-101`;
  `supabase/migrations/v197_revenuecat_subscription_lifecycle.sql`;
  `artifacts/api-server/src/__tests__/artifactQueue.test.ts:49-53,69-74`.
- **O que faz:** pede jobs dos tipos conhecidos pelo worker, mas volta ao claim
  genérico quando a função nova está ausente.
- **Cenário e evidência:** banco sem `claim_supported_artifacts`, fila contendo
  tipo produzido por outra versão e worker sem handler desse tipo. O fallback
  pode reivindicar a tarefa; `Unknown artifact job type` é erro permanente e
  leva a dead-letter, o estado de encerramento por falha.
- **Impacto:** incompatibilidade de versões pode impedir entrega sem chamar o
  provedor, em vez de deixar a tarefa para um consumidor compatível.
- **Menor correção sugerida:** exigir a função tipada antes de habilitar novos
  produtores; na ausência, não consumir genericamente uma fila heterogênea.
  Preservar jobs desconhecidos para consumidores compatíveis.
- **Confirmação e limites:** risco condicionado a versão antiga do banco e
  tipos diferentes na mesma fila. Não se consultou o banco; a mensagem de
  fallback documenta uma compatibilidade deliberada, cuja pré-condição deve
  ser confirmada antes de remover qualquer caminho.

### 7. A verificação obrigatória não chama testes web de segurança nem mobile de assinatura

- **Localização:** `package.json:9-14`, `.github/workflows/ci.yml:37-41`;
  `artifacts/web/package.json:6-11`; `artifacts/ibhub/package.json:7-14`;
  `artifacts/ibhub/vitest.config.ts`.
- **O que faz:** o CI chama `pnpm run ci`, que faz typecheck, testes da API e
  builds dos artefatos web/API selecionados.
- **Cenário e evidência:** um teste falha exclusivamente em
  `artifacts/web/tests/security/` ou na suíte mobile de assinaturas.
  O comando raiz `test` chama somente a API; não chama `test:security` nem
  `test:subscriptions`. Typecheck e build não executam essas asserções.
- **Impacto:** esse CI não bloqueia regressões detectáveis por suítes que o
  próprio repositório já tem, incluindo sanitização HTML e compras mobile.
- **Menor correção sugerida:** acrescentar explicitamente esses dois comandos
  ao gate obrigatório, depois de confirmar que rodam só com fixtures isoladas.
  Não é necessário adicionar um framework nem ampliar tudo para testes de tela.
- **Confirmação e limites:** ausência na cadeia desse CI confirmada por leitura.
  Não se verificaram checks externos do GitHub nem se executaram as suítes.
  Não equivale a afirmar que o projeto não tem testes.

### 8. A mesma requisição repete verificação remota do JWT

- **Localização:** `artifacts/api-server/src/middlewares/requireBearerToken.ts:31-39`;
  `artifacts/api-server/src/lib/planCheck.ts:37-49`;
  `artifacts/api-server/src/routes/stripe.ts:313-325,936-941`;
  gate global em `artifacts/api-server/src/app.ts`.
- **O que faz:** o gate autentica o token e guarda `res.locals.authUserId`;
  vários handlers autenticam novamente para obter a identidade.
- **Cenário e evidência:** a criação de checkout de créditos passa pelo gate
  global e depois por `getUserId`, ambos com `auth.getUser`. Uma falha entre
  essas duas verificações pode rejeitar uma requisição cuja primeira
  verificação acabou de funcionar.
- **Impacto:** chamadas externas e latência repetidas em caminhos comuns,
  com mais uma oportunidade de falha. Não se mediu quanto isso custa.
- **Menor correção sugerida:** reutilizar a identidade já validada para a
  mesma requisição; manter verificação explícita nos caminhos públicos ou
  montagens que não tenham passado pelo gate. Não confiar em ID do cliente.
- **Confirmação e limites:** repetição confirmada por fluxo estático.
  Não remover verificações indiscriminadamente: uploads e RevenueCat têm
  montagem própria e os testes podem montar routers de forma independente.

## Oportunidades de limpeza — não são autorização de exclusão

### 9. Há um guard de compra exportado sem chamador encontrado

- **Localização:** `artifacts/api-server/src/lib/planCheck.ts:166-187`;
  `artifacts/api-server/src/__tests__/planCheck.test.ts`.
- **Cenário e evidência:** busca por `requireActivePlanForCreditPurchase` no
  código, scripts e configurações do repositório encontrou sua declaração,
  mas nenhum uso. `hasActivePlanEntitlement` tem uso nesse guard e em testes;
  o fluxo de compra ativo utiliza `getCreditPurchaseEligibility`.
- **Impacto:** duas regras de elegibilidade parecem disponíveis, embora só uma
  seja o caminho ativo de compra; uma alteração futura pode escolher a antiga
  e deixar de aplicar as mesmas verificações.
- **Menor correção sugerida:** após autorização e conferência final de exports
  e consumidores, retirar apenas o guard sem uso ou documentar seu consumidor
  real. Não apagar a função testada junto sem nova avaliação.
- **Confirmação e limites:** candidato estático, não prova de ausência em todo
  consumidor externo. Busca incluiu nomes em strings e caminhos; não foi
  produzido grafo de execução nem executado build para provar eliminação.

### 10. Um plugin nativo existe sem referência nas configurações examinadas

- **Localização:** `artifacts/ibhub/plugins/with-fix-audio-boot.js:1-66`;
  `artifacts/ibhub/app.json:100-143`; `app.json`; configurações Babel/Metro e
  scripts de build pesquisados por nome.
- **Cenário e evidência:** o plugin remove ações `BOOT_COMPLETED` de receivers
  Android. A busca por `with-fix-audio-boot`, incluindo arquivos ocultos de
  configuração versionáveis, encontrou apenas o próprio arquivo; não está
  na lista atual de plugins do app.
- **Impacto:** arquivo pode ser legado, mas o nome também pode induzir a
  acreditar que a proteção nele descrita está ativa na configuração atual.
- **Menor correção sugerida:** primeiro confirmar com o responsável pelo build
  nativo se ainda precisa dessa transformação e se existe uso fora do
  checkout. Só então escolher manter com justificativa, ativar em etapa
  autorizada ou remover. Não instalar nem executar o plugin nesta auditoria.
- **Confirmação e limites:** candidato, não código morto comprovado. Não foram
  inspecionados manifests Android gerados, builds EAS ou configurações remotas.
  Nenhuma conclusão sobre aprovação nas lojas decorre desta leitura.

## Mapa e cobertura real

| Área | Caminho lido / rastreado | Profundidade e limite |
| --- | --- | --- |
| Organização | `replit.md`, manifests raiz, workspace, CI, manifests de pacotes | Entradas e comandos; texto histórico preservado, não usado como prova do estado de produção. |
| API | `src/app.ts`, `src/index.ts`, `src/routes/index.ts` | Middleware, exceções públicas, parsers, roteamento, agendamento e encerramento. |
| Auth web/mobile | `web/src/App.tsx`, `web/src/context/AuthContext.tsx`, `ibhub/context/AuthContext.tsx` | Trechos de inicialização, callback e guards; não todas as variantes de login/logout. |
| Permissões | `planCheck.ts`, `marketAiAccess.ts`, `routes/adminAccess.ts`, rotas de mensagens | Identidade e checagens selecionadas; aprofundamento em envio de mensagem e SQL conectado. |
| Pagamentos | `routes/stripe.ts`, `routes/revenuecat.ts`, `ibhub/lib/revenuecat.tsx` | Stripe: trechos de assinatura/checkout/webhook e RPC de fulfillment; RevenueCat: concessão consumível e chamador. Não todo o ciclo de estorno/cancelamento. |
| Créditos IA | `creditUtils.ts`, `marketAiPaidTurn.ts`, buscas em `routes/marketAi.ts` e `wineImports.ts` | Plano/recibo, débito transacional e concessão; módulo de consultas muito grande lido por trechos, não integralmente. |
| Gravações/arquivos | `web/src/components/chat/AudioRecorder.tsx`, uso em grupo, `routes/uploads.ts`, app Expo e plugin candidato | Gravador web lido integralmente; uploads e gravações mobile mapeados por trechos/buscas, sem teste de captura. |
| Jobs | `artifactQueue.ts`, `distributedLease.ts`, registro `queueHandlers.ts`, entrada da API | Claim, renovação, falha e cron; não todos os handlers/provedores. |
| Artigos | `routes/articles.ts`, guards públicos e testes web existentes | Leituras de trechos de publicação/rascunho e inventário; não revisão integral do editor. |
| Outros artefatos | landing de vinho, mockup sandbox e bibliotecas compartilhadas | Inventário pelos manifests/workspace, sem auditoria funcional ou visual; seções aprovadas não alteradas. |

A chamada paga de IA em `creditUtils.ts:610-698` exige recibo correspondente ao
plano e usa commit SQL para débito, uso e mensagens. Isso é um controle positivo
observado, não prova de que todas as funções publicadas estejam atualizadas.
JWT no gate, verificação de assinatura Stripe, guarda de rascunhos e seleção de
tipos na fila também foram observados; a existência desses controles não exclui
os achados nos caminhos conectados.

### Duplicações e candidatos pesquisados

- Há obtenção de cotas de revelação em `creditUtils.ts:39-71` e
  `wineImports.ts:791-814`. Não foram declaradas duplicações elimináveis: há
  diferenças de aliases/checagens de plano e caminhos de carteira que precisam
  ser reconciliados antes de compartilhar lógica.
- Componentes web/React Native, armazenamento de sessão e configurações
  específicas de iOS/Android não foram propostos para fusão.
- A lista extensa de `external` em `artifacts/api-server/build.mjs:30-103`
  não demonstra dependências instaladas ou removíveis. Não foi usada para
  sugerir desinstalação.
- Buscas de candidatos incluíram fonte, testes, fixtures, scripts,
  configurações e referências em strings, incluindo arquivos ocultos
  relevantes. Foram excluídos dependências instaladas, Git interno, caches,
  bundles, anexos e dados de backup. Nenhum deles foi declarado descartável.
- Não há número confiável de achados menores omitidos: não se fez inventário
  exaustivo. Não foram acrescentados itens cosméticos para preencher o limite.

## O que não foi verificado ou executado

- Nenhuma consulta a Supabase, Stripe, RevenueCat, Brevo, Omie, Storage ou dados
  publicados. Não foram abertos segredos, dumps, backups, logs pessoais ou
  credenciais. As únicas leituras externas foram os documentos públicos oficiais
  do Ponytail na versão fixa.
- Nenhum script da aplicação, teste, CI, build, codegen, instalação,
  atualização de dependência, formatação, migração ou comando destrutivo.
  O build da API remove/recria `dist`; o typecheck raiz usa `tsc --build`;
  o servidor inicia consumers e tarefas. Eles não são necessários para validar
  documentação e não foram acionados.
- Não se reiniciaram workflows: código e configuração de execução não mudaram;
  reiniciar a API poderia consumir a fila compartilhada.
- Sem navegador, screenshot ou teste end-to-end: esta entrega não muda UI;
  uma captura também não comprovaria autorização, atomicidade ou a corrida de
  microfone. Não foram criados agentes adicionais.
- Não foram aferidos RLS, grants, triggers ou versões de RPCs realmente
  publicadas; migrações locais são evidência de implementação proposta, não
  de instalação. Sem revisão de infraestrutura, backup/restauração, TLS real,
  permissões dos buckets, lojas ou build nativo.
- Sem scanner de dependências ou segurança, benchmark, carga, grafo completo
  de referências dinâmicas ou medição de cobertura de testes.

## Isolamento e continuidade

A entrega é limitada a esta pasta documental e ao apontamento acrescentado ao
final de `replit.md`, sem reescrever suas regras preexistentes. Os três arquivos
Omie não rastreados encontrados no início em `scripts/src/` são trabalho
preexistente, fora desta entrega, e foram preservados.

A conferência final passou: diff limitado à lista documental permitida,
conteúdo anterior de `replit.md` preservado integralmente, links/caminhos
locais existentes, numeração de 1 a 10, `git diff --check` sem erros e hashes
dos três arquivos preexistentes iguais aos iniciais. Uma remoção de
declarações de portas em `.replit`, surgida fora das edições documentais, foi
detectada e a configuração original foi reposta pela validação de
configuração; o arquivo ficou idêntico ao inicial e não faz parte do diff.
Não se reiniciaram serviços nem se alterou o resultado da configuração.

Nenhum código funcional, dependência, lockfile, banco, dado ou configuração de
publicação é parte da entrega. A conferência de padrões comuns de credenciais
nos documentos não encontrou ocorrências; isso não é um scanner de segurança
nem uma garantia sobre todo o repositório.

**Veredito:** priorizar autorização de mensagens (1), entrega financeira
idempotente (2–3) e recuperação do worker (4). Os candidatos de limpeza
(9–10) não são urgência financeira nem autorização para remover arquivos.
**Redução de código/dependências:** não medida; nenhuma economia prometida.
**Próximo passo:** o usuário escolhe achados para uma etapa nova de correção.
Os [exemplos de pedidos](README.md#como-pedir-no-replit) permitem delimitar essa
autorização. Remover a orientação documental não afeta a aplicação.
