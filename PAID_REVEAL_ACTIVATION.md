# Liberação de revelações na ativação paga

## Compatibilidade do esquema publicado, corrigida

A auditoria somente leitura de 29/10/2026 encontrou falhas reais de ativação:
o trigger instalado acessa `one_time_credits` na linha de revelações, mas essa
coluna não existe no contrato publicado dessa carteira. Os logs de produção
confirmam o erro de campo inexistente e os checkouts afetados permanecem em retry.

Os testes originais passaram em um esquema de fixture que continha esses campos;
isso não comprovou compatibilidade com o esquema real. A verificação de hashes
da instalação comprovou apenas ausência de mudanças nos dados existentes.

A correção é a migração `v213_reveal_activation_published_schema.sql`, aplicada
após reproduzir a falha e testar o esquema legado real sem esses campos. Ela
preserva os extras representados pelo excedente sobre a cota mensal, sem criar
colunas nem converter carteiras. Quando as duas colunas explícitas existem, seu
saldo e vencimento são preservados; um contrato parcialmente instalado é rejeitado.
O instalador aplica as duas migrações em ordem. As cinco ativações autorizadas
foram recuperadas com estado atual confirmado no provedor e cotas verificadas
no banco, preservando validade e usuários não envolvidos, sem nova cobrança.

## Causa e regra

A política gratuita gravava zero no override de revelações. Na contratação paga,
o plano e a carteira compartilhada de IA eram sincronizados, mas esse zero
continuava prevalecendo sobre a cota do catálogo.

A ativação agora:

- remove o zero compulsório da política gratuita na transição para um plano pago;
- registra a origem de novos overrides para preservar restrições explícitas;
- mantém zeros de usuários já pagos e valores administrativos explícitos;
- usa a cota do catálogo e o período da carteira canônica, sem uma segunda cota IA;
- inicializa ou ajusta a carteira de revelações preservando consumo e extras válidos;
- não duplica cotas com eventos repetidos ou ativações concorrentes;
- desfaz a alteração do perfil e das carteiras se qualquer etapa falhar.

O controle está no banco para cobrir as alterações de plano autorizadas por
Stripe, RevenueCat e CRM. Não substitui a autenticação dos provedores nem as
regras que autorizam a mudança do perfil. O sincronizador financeiro de IA
publicado foi preservado, incluindo sua definição, proprietário e permissões.

## Limites

Não houve backfill, limpeza em massa de overrides, alteração de assinaturas,
reembolso, cobrança, renovação ou migração de clientes. Perfis antigos já pagos
não são reinterpretados pela instalação. Overrides antigos em usuários pagos
exigem auditoria antes de qualquer correção individual.

Um zero legado em perfil ainda gratuito, originado na política compulsória
anterior, é removido em uma atualização apenas do plano. Um zero enviado
explicitamente na alteração, inclusive junto com o novo plano, é preservado.
Novas edições explícitas têm proveniência administrativa. Não se afirma que
exista um histórico de autoria para overrides antigos sem essa evidência.

## Instalação e verificação

Migração: `supabase/migrations/v212_paid_reveal_activation.sql`.

Scripts:

```sh
node scripts/src/testPaidRevealActivationSql.mjs
node scripts/src/testPaidRevealActivationSql.mjs --legacy
node --test scripts/src/recoverPaidStripeActivations.test.mjs
node scripts/src/installPaidRevealActivation.mjs --check
node scripts/src/installPaidRevealActivation.mjs --apply
```

O teste cria um PostgreSQL isolado por socket local e não usa credenciais da
aplicação. Passaram 58 verificações SQL, em duas versões de esquema, incluindo a
reprodução do defeito original, repetição, concorrência, consumo, extras,
restrições explícitas, ciclo seguinte, ACLs e rollback. Passaram também seis
testes das proteções de recuperação. Os 19 testes HTTP Stripe de duas contas e
42 testes RevenueCat haviam passado na validação anterior; não substituem o teste
do trigger com o contrato real do banco.

A instalação foi aplicada no Supabase externo usado pela aplicação, com
destino e TLS verificados. Os hashes dos perfis e das três carteiras existentes
permaneceram iguais; a coluna interna nova foi excluída da comparação de perfis.
As ACLs foram verificadas. Não é necessário republicar a aplicação para ativar
esta correção no banco. Nenhuma compra ou conta real foi criada nos testes.

## Recuperação e confirmação do provedor

`recoverPaidStripeActivations.mjs` exige modo explícito, intervalo fixo de
pagamento e contagem esperada. Confirma conta, preço, cliente, assinatura,
pagamento, ausência de reembolso/disputa e perfil antes de uma transação única.
Verifica cotas e hashes de usuários não envolvidos antes do commit. Não altera
restrições de outros assinantes nem marca confirmações Stripe como concluídas.

`resendRecoveredStripeActivations.mjs` solicita à própria Stripe a reentrega dos
eventos existentes para o destino de produção verificado. Não gera assinaturas
sintéticas. Aceitação do pedido de reenvio não comprova entrega: conferir o
estado final do evento no servidor e as entregas pendentes no provedor.

Na recuperação autorizada, os cinco eventos foram reenviados pela Stripe e
confirmados como `done` no servidor, com zero entregas pendentes no provedor.
A auditoria posterior confirmou as mesmas cotas e saldos após os reenvios, sem
recarga duplicada. O usuário pago com override legado zero, fora do grupo
autorizado, foi preservado para análise separada.

## Proteções adicionais no servidor

O webhook agora exige a identidade do perfil retornada pela atualização, além
da ausência de erro. Se o banco falhar ou não retornar linha afetada, o servidor
responde com falha e mantém o evento disponível para repetição, sem registrar
ativação como concluída.

O teste `stripePaidActivationSql.test.ts` integra os dois contratos de carteira
à validação padrão `pnpm test`/`pnpm ci`: não depende mais de executar o script
SQL manualmente. Fixtures HTTP também reproduzem erro de campo inexistente,
atualização sem linha afetada e recuperação com evento repetido.

Passaram 35 testes Stripe, incluindo as 58 verificações SQL internas, a checagem
de tipos e a compilação/inicialização da API. A correção do banco já está ativa;
essas proteções adicionais do código do servidor precisam de republicação.
