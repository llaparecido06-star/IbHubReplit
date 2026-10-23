---
name: Modelo empresarial por acesso
description: Direção comercial definida pelo usuário para contratos empresariais com múltiplos acessos de um plano.
---
O usuário definiu três modalidades para a proposta:
- Empresas já contratadas devem permanecer como estão, sem migração para o novo modelo.
- Nos planos individuais, somente o plano mais caro incluirá um acesso adicional para outra pessoa escolhida pelo titular, com os mesmos acessos-base do plano e carteiras compartilhadas tanto de IA quanto de revelação, sem duplicar cotas. Os demais continuam individuais. O compartilhamento de revelações foi explicitamente aprovado, substituindo a restrição anterior para esta nova modalidade.
- A elegibilidade paga do convidado é somente para novas contratações individuais, não para os assinantes atuais automaticamente. Cortesias do plano mais caro só terão convidado por autorização explícita no CRM. O início do novo modelo depende de liberação manual, não de publicação ou simples renovação.
- A nova modalidade pode ser chamada Corporativo para não confundir com nomes de planos. Será personalizada em CRM específico: um dos quatro planos pagos, quantidade de usuários, desconto percentual sobre o total, responsável financeiro e condições por empresa. Não restringir mais a oferta apenas a Basic/Exclusive.
- Cada contrato Corporativo terá um único tipo de plano ativo, preservando cotas por licença e acessos de Mercado/Apresentações daquele plano. Preço, mínimo, desconto, vigência e aumentos/reduções durante o ciclo são negociados e registrados internamente, sem pró-rata automático presumido.
- Créditos Corporativos são individuais por beneficiário. Na substituição, o novo recebe o saldo corporativo disponível do anterior; sem substituto cadastrado, o saldo é dividido entre os usuários ativos. Não incluir extras pessoais nessa transferência nem criar créditos.
- Na renovação, a cota de licença ainda vaga fica reservada na licença para o próximo beneficiário, não dividida entre os ativos. Se alguém entrar depois de o saldo da vaga já ter sido redistribuído, redividir os saldos corporativos ainda disponíveis entre os ativos, incluindo o novo, sem recuperar consumo ou criar créditos.
- Não haverá planos mistos ou múltiplos vínculos Corporativos por usuário. Assinatura individual pode coexistir: carteira da empresa e carteira individual são separadas, não uma soma indistinta.
- Os convites do benefício individual devem incluir avisos por e-mail e push, além de aparecerem na conta.

**Why dos avisos:** O usuário pediu explicitamente os dois canais como próximo passo; apenas disponibilizar o convite na conta não atende ao fluxo desejado.

**Why:** O objetivo declarado é vender mais acessos no mesmo cliente com contratação personalizada, preservando expressamente as condições das empresas existentes e distinguindo o benefício adicional do plano individual mais caro.

**Decisão de segurança do compartilhamento:** carteiras pessoais e compartilhadas
não são somadas; uma carteira selecionada indisponível deve bloquear a operação
até escolha explícita, nunca consumir automaticamente a carteira pessoal.
**Why:** O convidado pode ter plano próprio e o mesmo pedido não pode mudar de
pagador silenciosamente por falha de rede, expiração ou retirada do vínculo.

**How to apply:** Diferenciar empresa contratante, quantidade contratada e beneficiários. Não migrar empresas existentes nem inferir elegibilidade pelo nome do plano. Manter rastreabilidade e conservação de saldos em transferência/redistribuição, sem renovar cota por troca. No convidado, compartilhar IA/revelações e benefícios-base, nunca senha, poderes do titular, liberações administrativas particulares ou conteúdo privado. Não fundir carteiras Corporativa e individual nem presumir preços/descontos/pró-rata. Convidados são benefício individual; não multiplicar licenças Corporativas. O exemplo de seis acessos não comprova contrato específico.

**Recuperação administrativa:** Uma gravação com resultado incerto deve conservar
conteúdo e chave de idempotência até recuperar a mesma solicitação. Dados financeiros
de recuperação no navegador ficam limitados à sessão, não em armazenamento permanente.
**Why:** Timeout não comprova rollback; trocar a chave pode duplicar um contrato.
Contatos e condições comerciais também não devem ficar indefinidamente no dispositivo.

**Convites Corporativos:** pendência já reserva capacidade, mesmo se o prazo do
convite vencer; o CRM deve cancelar ou reenviar explicitamente antes de reutilizar
a vaga. Em rascunho, o aceite confirma a reserva, sem ativar direitos ou contrato.
Depois da ativação manual, o aceite dá acesso à própria licença e à cota já
reservada; não gera um novo ciclo nem duplica créditos.
**Why:** Evita prometer a mesma licença a duas pessoas e mantém a ativação sob
controle interno, conforme a liberação manual definida pelo usuário.
**How to apply:** Não rotular convite pendente como usuário ativo; separar esses
estados no CRM, nos avisos e em todo o ciclo de liberação.

**Ciclo Corporativo:** cotas mensais seguem o início da vigência, independentemente
do faturamento anual. Preserve o dia original após meses curtos, limite o ciclo ao
fim do contrato e nunca acumule cotas de meses em que a carteira não foi consultada.
**Why:** O preço é personalizado, mas a quantidade de créditos por plano continua
sendo a cota mensal; consultas tardias e novos beneficiários não podem gerar extras.
**How to apply:** Sincronizar ciclos sob o mesmo lock de autorização/débito,
incluindo licenças vagas, sem alterar carteiras ou extras pessoais.

**Troca e retirada de beneficiários:** o usuário confirmou que o anterior só
perde acesso quando o novo aceita o convite. Retirada do último beneficiário
reserva o saldo na licença. Retirada com outros ativos divide somente o saldo
retirado, adicionando-o aos demais; entrada posterior no mesmo ciclo redivide
o pool atual, sem incluir cotas de outras licenças vagas. Sobras inteiras seguem
ordem crescente do número da licença, sem aumentar o total.
**Why:** A confirmação explícita preserva a continuidade até o aceite e impede
perder saldo quando não há ninguém para recebê-lo. Ordem estável evita créditos
fracionados ou diferenças entre tentativas.
**How to apply:** Tratar cancelamento/expiração do convite como preservação do
beneficiário atual. Validar a mesma licença e seu ciclo sob o lock de consumo.
Saldo transferido não implica herdar revelações pagas por outra pessoa: preserve
o histórico, mas mantenha a autorização de revelação vinculada ao beneficiário.

**Edição comercial de contratos ativos:** o usuário autorizou aumentar/reduzir
licenças, mudar o plano único do contrato, preço, desconto, responsável financeiro
e vigência, com data de execução, prévia e histórico. Licenças adicionadas no meio
do ciclo recebem cota **integral**. Mudança de plano vale **no próximo ciclo
mensal**, não na renovação da cobrança anual. Saldos de licenças retiradas devem
ser **zerados**, tanto IA quanto revelação, sem redistribuição.
**Why:** Estas três regras foram escolhidas expressamente pelo usuário. Reduzir
a quantidade contratada não é o mesmo que remover um beneficiário mantendo a
licença; somente o segundo caso segue a regra anterior de reserva/redistribuição.
**How to apply:** Exigir escolha explícita das licenças retiradas e confirmação
dos efeitos, inclusive sobre quem estiver vinculado na execução. Preço/contato
não renovam saldos existentes. Separar a data comercial da troca de plano e
preservar o início original como âncora dos ciclos. Cancelar programação não
desfaz etapas já aplicadas. Condições são registradas internamente, sem presumir
cobrança automática ou alterar assinaturas pessoais/provedores.

**Suspensão, retomada e encerramento Corporativo:** suspensão bloqueia os
benefícios corporativos sem apagar os saldos nem acumular cotas de ciclos
suspensos. Retomada dentro do mesmo ciclo libera somente o saldo restante, sem
recarga duplicada. Encerramento finaliza os benefícios, cancela convites pendentes
e impede novas cotas. Planos, saldos e extras individuais permanecem separados
e intocados. As operações exigem prévia, confirmação explícita, histórico e
avisos por e-mail e push aos envolvidos.
**Why:** O usuário confirmou estas regras para a fase de ciclo de vida do
Corporativo; suspensão temporária não pode se tornar exclusão de saldo nem
produzir acúmulo retroativo.
**How to apply:** Aplicar somente ao novo modelo Corporativo, preservando empresas
legadas. O usuário confirmou cota integral somente do ciclo atual ao retomar
em outro ciclo, sem acumulados. Encerramento pode ser imediato ou agendado
pelo CRM, com os mesmos controles e preservação das carteiras pessoais.

**Descoberta dos convites corporativos:** o usuário aprovou avisos persistentes
na central de notificações do app e do site e um banner na web, abaixo das
sugestões de amizade, para convites pendentes válidos da conta conectada.

**Why:** a comunicação com o beneficiário não deve depender de e-mail recebido
ou de autorização para push, especialmente na entrada em operação com clientes.

**How to apply:** o clique abre a tela de revisão e aceite, nunca aceita sozinho.
Preserve o aviso histórico sem duplicá-lo em reenvios; o banner representa apenas
pendências atuais e não aparece na identidade empresarial.
