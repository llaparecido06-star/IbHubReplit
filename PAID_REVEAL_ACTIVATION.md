# Liberação de revelações na ativação paga

## Alerta de compatibilidade do esquema publicado

A auditoria somente leitura de 29/10/2026 encontrou falhas reais de ativação:
o trigger instalado acessa `one_time_credits` na linha de revelações, mas essa
coluna não existe no contrato publicado dessa carteira. Os logs de produção
confirmam o erro de campo inexistente e os checkouts afetados permanecem em retry.

Os testes abaixo passaram em um esquema de fixture que continha esses campos;
isso não comprovou compatibilidade com o esquema real. A verificação de hashes
da instalação comprovou apenas ausência de mudanças nos dados existentes.
Não considerar esta implementação operacionalmente validada nem reaplicá-la
como solução até corrigir e testar o contrato legado. Recuperação de ativações
pagas e mudanças de saldos exigem autorização, sem nova cobrança.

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
node scripts/src/installPaidRevealActivation.mjs --check
node scripts/src/installPaidRevealActivation.mjs --apply
```

O teste cria um PostgreSQL isolado por socket local e não usa credenciais da
aplicação. Passaram 29 verificações SQL, incluindo repetição, concorrência,
consumo, extras, restrições explícitas, ciclo seguinte, ACLs e rollback.
Também passaram 19 testes HTTP Stripe de duas contas e 42 testes RevenueCat.

A instalação foi aplicada no Supabase externo usado pela aplicação, com
destino e TLS verificados. Os hashes dos perfis e das três carteiras existentes
permaneceram iguais; a coluna interna nova foi excluída da comparação de perfis.
As ACLs foram verificadas. Não é necessário republicar a aplicação para ativar
esta correção no banco. Nenhuma compra ou conta real foi criada nos testes.
