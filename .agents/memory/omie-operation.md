---
name: Omie na operação
description: Ferramenta de gestão de clientes utilizada pela empresa e intenção de integração com o ibhub.
---

A empresa utiliza o Omie como ferramenta de gestão de clientes. O usuário
quer integrá-lo à operação do ibhub, não adotar outro fornecedor em seu lugar.

O responsável confirmou em 05/11/2026 que a conta Apple/App Store Connect
pertence ao mesmo CNPJ do Omie. Isso não estende a conta intermediária Stripe
à Apple nem comprova taxas, impostos ou repasses Apple.

**Why:** O pedido passou a incluir as vendas Apple no financeiro; a confirmação
da titularidade foi explícita, mas relatórios RevenueCat não provam crédito bancário.

**How to apply:** Separar a origem Apple, usar valores na moeda da compra e
não usar o preço web ou os valores convertidos para USD como lançamentos BRL.
Comissões/impostos/proventos estimados no RevenueCat exigem conciliação com
relatórios Apple antes de serem tratados como despesas ou liquidação definitivas.

HTTP 403 com `SOAP-ENV:Server-API_ADDON_REQUIRED` é bloqueio de habilitação
da API no Omie; não é prova de credencial inválida ou ausência de cadastro.

**Why:** Esse retorno impediu a conferência financeira; repetir consultas
ou alterar chaves não regulariza o adicional exigido pelo provedor.

**How to apply:** Não repetir gravações, emitir notas ou contratar adicionais
automaticamente. Pedir ao responsável a regularização no Omie e conferir os
termos atuais em https://ajuda.omie.com.br/pt-BR/articles/15959035-comunicado-novas-regras-de-uso-de-apis .

**Why:** O usuário identificou explicitamente o Omie como a ferramenta já
utilizada para essa finalidade e pediu a integração de toda a operação.

**How to apply:** Prefira integrar os cadastros existentes, verificando a empresa
vinculada antes de sincronizar. Não interprete a conexão da API como autorização
para duplicar cobranças dos provedores, emitir documentos fiscais, importar toda
a base histórica ou alterar registros financeiros sem definir essas regras.

As consultas da API Omie também usam POST. A proteção de uma fase somente
leitura deve permitir métodos de consulta/listagem explicitamente aprovados,
não confiar apenas no verbo HTTP ou aceitar um método arbitrário do cliente.

**Why:** Consultas e gravações usam o mesmo formato de chamada. Credenciais
ficam no corpo da requisição, e respostas cadastrais podem incluir campos
sensíveis desnecessários para a integração.

**How to apply:** Faça chamadas apenas no servidor, não registre corpos brutos,
retorne somente campos necessários e preserve a empresa recebedora de cada
pagamento. Não lance automaticamente receitas da conta Stripe antiga no
Omie de outra pessoa jurídica.

O usuário escolheu incluir novas vendas e histórico revisado.

**Why:** A integração precisa contemplar a operação anterior, mas essa escolha
não autoriza uma importação indiscriminada nem uma segunda cobrança.

**How to apply:** Prepare uma prévia antes de gravar, diferencie correspondência
comprovada de candidato manual e mantenha a origem empresarial do pagamento.
E-mail ou nome isolado não provam identidade fiscal nem duplicidade de venda.
Nas análises históricas, prefira o retrato fiscal do pagamento ao cadastro atual
mutável do cliente. Saldo líquido registrado no Stripe não comprova depósito
na conta bancária.

As regras iniciais escolhidas são: conta intermediária própria do Stripe,
receitas em Serviços Prestados e cadastros sem CPF/CNPJ com pendência fiscal,
sem emissão de nota.

**Why:** O usuário confirmou essas três escolhas para separar o saldo do
provedor do caixa e permitir organizar cadastros incompletos sem presumir
autorização fiscal.

**How to apply:** Não use a Caixinha como substituto silencioso da conta Stripe.
Falta de documento não autoriza inventá-lo nem emitir nota; a importação de
valores e a sincronização automática continuam dependendo da revisão final.
Casos de país estrangeiro ou ausente exigem revisão, não um país brasileiro
presumido. A identidade da conta deve ser verificada pelo endpoint da própria
chave: consulta por um ID constante não substitui essa prova. Quando a API
Stripe não fornecer CNPJ, coincidência de razão social não comprova vínculo
fiscal.

Na etapa cadastral, o usuário autorizou o cadastro/vínculo dos casos seguros,
sem lançamentos, notas, cobranças ou sincronização automática nessa etapa.
CPF/CNPJ ausente pode permanecer como pendência apenas se a configuração do
Omie permitir. A decisão posterior sobre automação financeira está abaixo.

**Why:** A API rejeitou o cadastro brasileiro sem documento, mesmo com o
faturamento bloqueado, e aceitou a inclusão após o responsável desativar a
exigência. Bloquear faturamento e dispensar documento são controles distintos.
A documentação orienta desmarcar “Obrigar o preenchimento
do CNPJ/CPF no cadastro” em Configurações > Clientes e Fornecedores; essa opção
afeta o aplicativo Omie inteiro, não só a integração.

**How to apply:** Não prometa inclusão só porque a prévia encontrou nome e
e-mail. Confirme a política do Omie; alteração dessa configuração geral exige
ciência do responsável. Não invente documento, marque brasileiro como exterior
nem use uma operação de atualização para contornar a validação.

Códigos de integração enviados ao Omie precisam ser alfanuméricos; o namespace
interno com dois-pontos não é um identificador aceito pelo provedor.

**Why:** O Omie rejeitou explicitamente o caractere especial no código, inclusive
numa consulta com identificador fictício. A documentação de tamanho da string
não explicava essa restrição.

**How to apply:** Gere uma referência determinística e isolada por conta, usando
a mesma regra na escrita e na reconciliação. Preserve o reconhecimento de
referências legadas e não sobrescreva códigos de outro integrador.

Consultas idênticas do Omie têm janela de 60 segundos. O bloqueio por consumo
redundante pode vir como HTTP 500 com SOAP-ENV:Client-6; uma nova tentativa
prematura reinicia a janela. Repetições incorretas podem bloquear por 30 minutos.

**Why:** Repetir listagens para “conferir antes de cada gravação” disparou esse
bloqueio. A regra foi confirmada na documentação oficial de limites.

**How to apply:** Reutilize uma leitura recente e incorpore gravações confirmadas
no retrato local; respeite o intervalo antes da conferência global final. Examine
o tipo de falha antes de repetir um HTTP 500, não trate todo 500 como indisponibilidade
temporária. Nunca repita gravação de resposta incerta sem reconciliar a referência.

País estrangeiro confirmado não é o mesmo que país ausente ou conflitante.
O documento fiscal estrangeiro não deve passar pela normalização de CPF/CNPJ.

**Why:** Uma etapa de inclusão limitada ao Brasil classificava também países
estrangeiros consistentes como pendência genérica. O Omie distingue cadastro
exterior, país e NIF; retirar letras de um VAT pode perder parte da identidade.

**How to apply:** Na revisão, diferencie esses motivos. Ao preparar inclusão
estrangeira, consulte o catálogo de países e o contrato do Omie, preserve o
documento original no campo apropriado e mantenha a revisão de duplicidades.
Não force país brasileiro nem reutilize correspondência fiscal brasileira.
Separe vínculo cadastral confirmado de validade fiscal comprovada: aceitar e
persistir o NIF no Omie não significa validá-lo perante a autoridade fiscal.

## Aprovação do histórico e automação de novas vendas

O usuário escolheu “Aprovar histórico e automatizar novas vendas”.
O histórico exige prévia e aprovação expressa do lote; novas vendas poderão
ser registradas automaticamente após validar e configurar a operação.
Exceções de identidade, duplicidade ou dados insuficientes exigem revisão.
Isso não autoriza novas cobranças, emissão fiscal ou importação de receitas
de outra empresa.

**Why:** A escolha foi confirmada para reduzir o trabalho recorrente sem
importar indiscriminadamente os pagamentos anteriores.

**How to apply:** Defina um corte explícito entre histórico e novas vendas
antes da ativação; receber novamente um evento antigo não o transforma em
uma venda nova. O corte deve considerar tanto a criação do evento quanto a
do pagamento capturado. Política de automação autorizada não equivale a rotina
ativa: mantenha desligada até revisão final e confirmação nominal.
Histórico, webhook e recuperação devem compartilhar a mesma identidade de
pagamento e os mesmos estados recuperáveis; não criar importadores paralelos.
Pausar não altera benefícios; retomar preserva o corte e não reenvia sozinho
casos retidos ou com resultado incerto.
Valide conta intermediária, classificação de receitas e taxas,
titularidade empresarial e recuperação idempotente. A indisponibilidade do
Omie não pode impedir os benefícios já pagos no ibhub.

## Preparação fiscal com aprovação humana

O responsável confirmou em 04/11/2026 que o cadastro fiscal existente foi
validado pela contabilidade e deve orientar a integração do ibhub.
A preparação deve aguardar revisão e emissão humana no Omie, sem duplicar
o financeiro já registrado por pagamento.

**Why:** O usuário quer que a venda chegue preparada ao Omie, mas que sua
equipe dê o OK para emitir a nota. O cadastro existente por si só não era
evidência de aprovação contábil; houve confirmação explícita.

**How to apply:** Reutilize os parâmetros aprovados, sem inventar ou alterar
tributação. Trate mudanças no cadastro como revisão, não como atualização
automática de regras fiscais. Preparar OS não comprova emissão de NFS-e.

## Classificação das taxas e confirmação empresarial

O usuário escolheu a categoria existente “Tarifas Bancárias” para as taxas
do Stripe e confirmou que o Stripe novo e o aplicativo Omie pertencem ao
mesmo CNPJ.

**Why:** A API Stripe não forneceu o CNPJ para a comparação fiscal, e a
coincidência do nome empresarial sozinha não comprova titularidade.

**How to apply:** Distinga a confirmação do responsável da verificação pelo
provedor. Vincule essa confirmação à conta Stripe e à identidade fiscal
Omie atuais; uma troca de credenciais ou empresa exige nova validação.
Uma divergência explícita do provedor nunca pode ser ignorada por causa
dessa confirmação anterior. Não crie outra categoria de taxas nem utilize
Caixinha como conta Stripe.

Na configuração de uma carteira intermediária, consulte a instituição no
catálogo Omie pelo nome e pelo tipo de conta; a carteira virtual e a
administradora podem ter códigos diferentes para o mesmo nome comercial.

**Why:** O exemplo de inclusão da documentação usa o código de Caixinha,
que não deve ser transportado para uma carteira Stripe. A inclusão funcionou
com a instituição específica confirmada no catálogo, mantendo saldo zero.

**How to apply:** Não invente banco, agência ou número de conta para preencher
campos. Reconcilie a referência antes de repetir uma inclusão não confirmada
e verifique o cadastro e os canais de cobrança desabilitados após a inclusão.

## Aprovação histórica e resultados incertos

A aprovação de um lote não autoriza repetir uma escrita financeira cujo
resultado continua incerto. Reconcilie primeiro a referência no Omie;
ausência inconclusiva não equivale a uma falha definitiva.

**Why:** Uma resposta perdida pode ocorrer depois de o Omie ter registrado
o lançamento. Reenviar sem prova pode duplicar receita ou taxa.

**How to apply:** Preserve a intenção e os checkpoints duráveis por pagamento.
Recuperação é explícita, com permissão atual do aprovador; não apague reservas
nem trate respostas 5xx como garantia de que nada foi executado.

Comparações e fingerprints de planos aprovados precisam ser independentes
da ordem das chaves de objetos.

**Why:** O JSONB reordena as chaves na persistência; comparar JSON textual
sem canonicalização pode recusar toda execução após uma aprovação válida.

**How to apply:** Canonicalize objetos antes de calcular fingerprints ou
comparar snapshots financeiros, preservando a ordem de arrays significativos.
