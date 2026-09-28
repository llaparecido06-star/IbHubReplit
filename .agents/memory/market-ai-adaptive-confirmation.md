---
name: Confirmação adaptativa da IA de Mercado
description: Regra de confirmação conversacional antes de executar pesquisas complexas ou ambíguas.
---

Consultas simples e inequívocas podem seguir diretamente. Pedidos genéricos devem montar a intenção progressivamente, com uma pergunta curta por turno e estado parcial persistido. Consultas complexas, comparativas, móveis, multidimensionais ou multimétricas devem congelar a intenção validada e pedir confirmação no próprio chat antes de acessar dados.

**Why:** interpretações parcialmente corretas estavam chegando ao executor, produzindo respostas incompletas e cobranças antes que o usuário pudesse corrigir o escopo.

**How to apply:** mantenha Function Calling obrigatório. Em esclarecimentos, preserve os campos conhecidos em estado estruturado e pergunte apenas pelo próximo campo essencial; histórico textual não substitui esse estado. Montagem, esclarecimento, alteração e cancelamento são gratuitos. A confirmação executa diretamente o plano validado pendente, sem passar novamente por interpretação, catálogo ou merge. A restauração deve rejeitar qualquer campo inválido ou mudança de semântica antes de consultar ou cobrar. Uma correção em linguagem natural herda o plano pendente. A cobrança só pode ocorrer após execução e validação da resposta.

Não transforme esta regra em entrevista obrigatória. Uma pergunta adicional sobre campo essencial é hipótese experimental, não melhoria comprovada; compare-a em amostra limitada com o chat atual, limite o ciclo e mantenha a decisão de qualidade dependente de revisão cega.

**Why:** a auditoria histórica mostrou problemas reais de continuidade e escopo, mas seus sinais lexicais não medem se uma entrevista resolveria o problema; alongar a conversa pode piorar abandono sem melhorar utilidade.

**How to apply:** preserve a experiência atual fora do piloto; não use feedback espontâneo ou aparente ausência de erros como prova de eficácia. Só decida ampliar depois de verificar utilidade, passos, tempo e integridade de cobrança por base e complexidade.