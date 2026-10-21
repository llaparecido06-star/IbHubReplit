# Corporativo — alterações comerciais

Somente contratos do novo modelo, já ativos, em **Admin → Contratos Corporativos**.
Empresas legadas, assinaturas Stripe/Apple, extras e planos pessoais não são migrados.
Os valores registrados não geram cobranças, faturas, pró-rata ou chamadas a provedores.

## Regras aprovadas

- Aumento: cada licença nova recebe **cota integral de IA e revelação** do plano
  vigente na execução. Licenças existentes não são recarregadas pelo aumento.
- Redução: o administrador seleciona exatamente as licenças a retirar. Na data
  escolhida, os dois saldos são **zerados, sem redistribuição**; o ocupante perde
  somente o vínculo corporativo e os convites da licença são encerrados.
- Retirar licença não é remover uma pessoa mantendo sua licença. O segundo fluxo
  mantém as regras de reserva/redistribuição de beneficiários.
- Plano: sempre no **próximo ciclo mensal**, ancorado no início original, inclusive
  em contratos com preço anual. Um único plano ativo por contrato.
- Quantidade, preço, desconto, contato financeiro, fim de vigência e condições:
  agora ou em data futura anterior ao fim atual. O início original não é editável,
  para não reiniciar ciclos e créditos.
- Se a data comercial vier depois da troca de plano, licenças novas recebem a
  cota do plano que estiver vigente nessa data, não a de um snapshot antigo.
- Só uma programação pendente por contrato. Cancelamento afeta exclusivamente
  etapas ainda não aplicadas; não estorna mudanças já efetivadas.

## Revisão e recuperação

A prévia é calculada no servidor, com total negociado, licenças escolhidas, datas,
plano e saldos estimados. Esses saldos podem mudar por consumo até a execução;
a retirada zera o saldo efetivamente restante, sem retirar créditos de terceiros.
A confirmação exige o hash da prévia e a versão do contrato.

Resultado incerto (502/timeout) conserva os mesmos dados, hash e chave de
idempotência em armazenamento **da sessão**. Reenviar recupera a operação,
sem duplicar licença ou cota. Uma prévia desatualizada exige nova revisão.
O servidor usa autor autenticado e catálogo/snapshot próprio, nunca cotas
enviadas pelo cliente.

## Execução e proteção

A programação e seus jobs são gravados na mesma transação. O worker existente
fornece leases e retry. A autorização corporativa também aplica alterações
aprovadas vencidas antes de verificar acesso/renovar/consumir créditos.
As etapas são ordenadas pela data, mesmo com atraso ou repetição de jobs.
O mesmo lock do contrato protege consumo, alteração comercial e movimentação.

Licenças retiradas e suas carteiras ficam arquivadas, não excluídas. Reexpansão
pode reutilizar o número reservado com nova cota integral, preservando histórico
e identidade das revelações já pagas. Novas vagas ficam sem beneficiário até convite.
Autor, versões, efeitos e saldos antes/depois ficam no histórico privado do CRM.
E-mail/push são enfileirados na efetivação, no idioma do destinatário, com
entrega dependente dos provedores/dispositivos e sem dados financeiros no aviso.

Leitura exige `admin.crm_companies` + `finance.read`; prévia, confirmação e
cancelamento exigem CRM + `finance.manage`. Tabelas privadas têm RLS e não
aceitam escrita direta por clientes ou pelo service role. Somente RPCs protegidas.

## Instalação e testes

```sh
node scripts/src/testCorporateInvitationsSql.mjs --commercial
node scripts/src/installCorporateCommercial.mjs --apply
```

O primeiro comando cria PostgreSQL descartável por socket, sem credenciais da
aplicação. O instalador aplica apenas a estrutura no Supabase externo, verifica
TLS, alvo, privilégios e preservação das funções financeiras publicadas.
Não ativa contratos, não modifica saldos e não envia avisos existentes.

Publicar web/API para disponibilizar o CRM e o novo handler da fila. O aplicativo
já consulta os direitos corporativos no servidor; não há compra real nestes testes.
Suspensão/retomada/encerramento estão em [ciclo de vida](corporativo-ciclo-de-vida.md).
