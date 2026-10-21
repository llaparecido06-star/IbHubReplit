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
- Na renovação, a cota de licença ainda vaga fica reservada na licença para o próximo beneficiário, não dividida entre os ativos. Se alguém entrar depois de o saldo da vaga já ter sido redistribuído, redividir os saldos corporativos ainda disponíveis entre os ativos, incluindo o novo, sem recuperar consumo ou criar créditos. Destino sem ativos e sobras inteiras ainda precisam de regra.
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
a vaga. O aceite confirma a reserva, não ativa direitos, contrato nem créditos.
**Why:** Evita prometer a mesma licença a duas pessoas e mantém a ativação sob
controle interno, conforme a liberação manual definida pelo usuário.
**How to apply:** Não rotular convite pendente como usuário ativo; separar esses
estados no CRM, nos avisos e na futura implementação de ativação.
