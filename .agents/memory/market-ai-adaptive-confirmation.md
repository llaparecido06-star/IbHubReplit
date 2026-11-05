---
name: Confirmação adaptativa da IA de Mercado
description: Confirmação obrigatória em Brasil Importação e Varejo; confirmação adaptativa nas demais bases.
---

## Integração de recibos especializados

O check de preço Retail deve resumir produto, fonte/período, filtros relevantes e cobrança condicional, sem apresentar contagem de SKUs e ordenação de ranking como se fossem o objetivo da busca.

**Why:** o usuário aprovou o resumo de preço mais claro e a remoção da duplicação de ações e avisos entre a mensagem e o quadro de botões.

O usuário também confirmou o formato em um ranking Retail por segmentos após alterar a pesquisa para o último mês. Essa aprovação é da apresentação e da clareza do período, não uma auditoria independente das métricas entregues.

Na confirmação de uma revisão Retail, a herança de fonte/período deve partir do próprio recibo pendente, não da última pesquisa paga.

**Why:** uma revisão mensal pode existir enquanto a última execução ainda é consolidada, ou sem qualquer execução anterior. Revalidar o recibo contra esse contexto antigo troca a fonte ou rejeita um check válido.

**How to apply:** preserve o recorte aprovado ao conferir disponibilidade atual da fonte. Repetir o texto de uma edição apenas apresenta outro check gratuito; não substitui o comando explícito de confirmação.

**How to apply:** mantenha uma única explicação de custo e um conjunto de ações; preserve compatibilidade dos comandos e a restauração de confirmações anteriores. Recibos de rankings e comparações ainda precisam explicitar seus critérios próprios.

Um assentimento informal a um esclarecimento não equivale à aprovação de uma pesquisa paga.

**Why:** a guarda de confirmações expiradas bloqueava também o “Sim” a uma oferta de esclarecimento, impedindo recuperar conversas sem recibo formal.

**How to apply:** retome somente interpretações recuperáveis com segurança e apresente um novo recibo gratuito. Nunca execute por esse assentimento nem aceite identidades de recibos expirados ou divergentes.

Fluxos especializados de confirmação devem adaptar seu recibo ao contrato de confirmação do commit atômico já publicado, sem desativar a guarda do banco nem reinterpretar o plano aprovado.

**Why:** um recibo válido do Varejo falhou em produção porque só persistia seu envelope especializado, enquanto o commit exigia a identidade comum. O mock HTTP que sempre aceitava o commit não detectava essa incompatibilidade.

**How to apply:** preserve o mesmo plano congelado, hash e identidade do turno entre recibo especializado e binding comum. Recibos anteriores ainda válidos podem receber esse binding sem alterar a pesquisa. Nos testes, reproduza a validação da confirmação persistida antes de simular qualquer débito, inclusive em repetição e falha.

Em **Brasil → Importação** e **Brasil → Varejo**, toda pesquisa com escopo validado exige um recibo gratuito antes de consultar dados, inclusive perguntas simples, continuações de rankings e troca de fonte; outras bases ainda podem executar consultas simples diretamente. Pedidos genéricos devem montar a intenção progressivamente, com uma pergunta curta por turno e estado parcial persistido. Consultas complexas, comparativas, móveis, multidimensionais ou multimétricas também devem congelar a intenção validada e pedir confirmação no próprio chat antes de acessar dados.

**Why:** interpretações parcialmente corretas estavam chegando ao executor, produzindo respostas incompletas e cobranças antes que o usuário pudesse corrigir o escopo. O usuário pediu explicitamente o recibo para todas as pesquisas de Brasil → Importação e confirmou a mesma regra para Varejo ao revisar cruzamentos das novas colunas.

**How to apply:** mantenha Function Calling obrigatório. Em esclarecimentos, preserve os campos conhecidos em estado estruturado e pergunte apenas pelo próximo campo essencial; histórico textual não substitui esse estado. Montagem, esclarecimento, alteração e cancelamento são gratuitos. A confirmação executa diretamente o plano validado pendente, sem passar novamente por interpretação, catálogo ou merge. Consultas especializadas devem mostrar a entidade canônica e o recorte, mas só podem sondar linhas da fonte após a confirmação. A restauração deve rejeitar qualquer campo inválido ou mudança de semântica antes de consultar ou cobrar. Uma correção em linguagem natural herda o plano pendente quando o modo suporta edição parcial; consultas especializadas podem exigir a pergunta revisada completa. A cobrança só pode ocorrer após execução e validação da resposta.

No Varejo, o recibo deve explicitar fonte/período, entidade, ordenação e todos os filtros, inclusive limites de preço. Metadados de disponibilidade podem resolver o mês antes do aceite; produtos e métricas somente depois. Um plano não executado nunca comprova entrega de uma página para avançar a paginação. Definições sem consulta e explicações de indisponibilidade permanecem gratuitas, sem exigir confirmação artificial.

Não transforme esta regra em entrevista obrigatória. Uma pergunta adicional sobre campo essencial é hipótese experimental, não melhoria comprovada; compare-a em amostra limitada com o chat atual, limite o ciclo e mantenha a decisão de qualidade dependente de revisão cega.

**Why:** a auditoria histórica mostrou problemas reais de continuidade e escopo, mas seus sinais lexicais não medem se uma entrevista resolveria o problema; alongar a conversa pode piorar abandono sem melhorar utilidade.

**How to apply:** preserve a experiência atual fora do piloto; não use feedback espontâneo ou aparente ausência de erros como prova de eficácia. Só decida ampliar depois de verificar utilidade, passos, tempo e integridade de cobrança por base e complexidade.