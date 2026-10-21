# Ciclo de vida dos novos contratos Corporativos

Somente o novo modelo por licenças; empresas legadas, assinaturas de provedores,
planos individuais e créditos/extras pessoais não são alterados.

## Regras confirmadas

- Suspensão imediata bloqueia os benefícios sem apagar os saldos. Não acumula cotas.
- Retomada imediata dentro da vigência, no mesmo ciclo mensal da suspensão:
  preserva o saldo restante, sem recarga. Em outro ciclo, cada licença não retirada,
  inclusive vaga, recebe uma única cota integral do ciclo **atual** do contrato.
- Ciclos continuam ancorados no início original, mesmo com faturamento anual.
- Encerramento pode ser imediato ou agendado até o fim da vigência. Na execução,
  zera os saldos corporativos de IA e revelação, cancela convites pendentes e
  etapas comerciais futuras, encerra benefícios e libera os vínculos dos usuários.
  Histórico, licenças, referências de cota e revelações antigas não são apagados.
- Encerramento executado não é desfeito. Agendamento ainda futuro pode ser cancelado.
- Expiração natural já bloqueia acesso pela vigência; o encerramento administrativo
  e sua limpeza explícita de saldos são operações distintas.

Suspensão exige resolver/cancelar proposta comercial pendente antes. Encerramento
agendado bloqueia novas propostas comerciais; a prévia informa quantas etapas
comerciais ainda pendentes serão canceladas na execução. Não há cobrança, estorno,
pró-rata ou cancelamento automático em Stripe/Apple/RevenueCat.

## Autorização, revisão e recuperação

CRM usa `admin.crm_companies` e permissão nominal `finance.read` para consulta;
prévia, confirmação e cancelamento exigem `finance.manage`. Autor vem da sessão,
nunca do corpo. A prévia não modifica domínio e assina estado, versão, ação, data e
efeito de ciclo. Valores mostrados são estimativas: encerramento zera o saldo
corporativo que existir **na execução**, não o número anterior da prévia.

Confirmação exige aceite explícito e, para zerar, confirmação destrutiva adicional.
Solicitação e UUID ficam congelados em sessionStorage, separados por usuário e
contrato. Timeout/502/503 permitem reenviar somente a mesma solicitação; replay não
recobra nem recarrega créditos. Falha de autorização ao recuperar resultado incerto
não comprova rollback: mantenha a solicitação para conferir quando recuperar acesso.

## Execução e avisos

Mesma trava do contrato serializa consumo, mudanças de estado e alterações
comerciais. Fila persistente existente executa o encerramento aprovado com leases,
retry e idempotência. Leitura de acesso/estado e aplicação comercial também verificam
encerramento vencido; tarefa comercial atrasada não pode renovar contrato encerrado.
Cada efeito cria revisão, autor e horário. Movimentações de saldo têm razão explícita.

Os beneficiários vinculados na execução recebem alvos imutáveis de e-mail e push
no mesmo commit. Entrega usa a fila existente e o idioma persistido do destinatário
(pt/en/es/fr/it). Falha ao enfileirar desfaz a mudança; falha externa posterior é
retentada. Como toda entrega externa at-least-once, falha após envio pode repetir
uma mensagem, mas não o efeito financeiro. Não há aviso enviado pelos testes.

## Instalação e validação

Após o comercial, aplicar apenas a estrutura ao Supabase externo:
`node scripts/src/installCorporateLifecycle.mjs --apply`.
O instalador verifica alvo, TLS com CA oficial, ACLs e preservação dos validadores
financeiros. Não suspende, retoma ou encerra contratos existentes.

Fixtures PostgreSQL descartáveis, sem credenciais da aplicação:
`node scripts/src/testCorporateInvitationsSql.mjs --lifecycle`.
Contratos HTTP: `corporateLifecycleHttp.test.ts`.
Publicar web/API para disponibilizar o CRM e o consumidor da nova tarefa.
