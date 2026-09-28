# Diagnóstico privado e agregado — IA de Mercado

**Corte:** 28/09/2026, 13:18:51 UTC. **Decisão:** manter o chat com seleção da base, sugestões e construtor por enquanto; corrigir primeiro interpretação de recorte, continuidade e respostas ancoradas. Não substituir o produto por uma entrevista obrigatória. Testar esclarecimento adaptativo em piloto limitado antes de decidir por um híbrido.

Este documento contém **somente agregados e paráfrases sem nomes próprios de pessoas, identificadores ou transcrições**. Destina-se à equipe, não à publicação na interface. O procedimento reproduzível, somente leitura, está em `artifacts/api-server/scripts/diagnose-market-ai-corpus.mjs`; ele emite JSON agregado, não extratos das conversas. Para uma nova execução, forneça `MARKET_AI_AUDIT_CA_FILE` apontando para o certificado CA confiável do projeto, obtido em *Database settings* da Supabase. Sem essa CA a execução falha; nunca desative a verificação TLS nem confie em certificado obtido da própria conexão não validada. A leitura histórica foi feita em transação PostgreSQL `REPEATABLE READ READ ONLY`, filtrando sessões, mensagens, avaliações, débitos e turnos pagos criados até o corte. Não houve replay, consulta às tabelas comerciais pagas, ajuste de crédito ou escrita no banco.

## Rubrica e limites

- **Pergunta:** respondível pelo perfil da base; ambígua quanto a campo essencial; fora das dimensões ou métricas da fonte; composta (múltiplas análises/recortes); ou dependente de contexto anterior. A pergunta curta não é automaticamente fácil; “sim”, uma troca de ano ou “por volume” pode exigir recuperar o escopo anterior.
- **Resposta:** atende ao escopo explicitado, apenas parcialmente, negativa útil/justificada, negativa possivelmente evitável, esclarecimento necessário/desnecessário, falha técnica, repetição ou não verificável. Um pedido de confirmação gratuito não é sucesso de dados. Respostas com números podem ser coerentes com o pedido sem que o número esteja provado.
- **Causa a inspecionar:** descoberta da cobertura da base, interpretação de entidade/dimensão/filtro, retenção do follow-up, indisponibilidade/proibição da fonte, execução, idioma e clareza. São categorias de adjudicação, não diagnósticos de causa raiz provados por logs.
- Classificador léxico: palavras de negativa, esclarecimento e erro, tamanho, termos de intenção, presença de anos, repetição exata consecutiva. Os rótulos são **sinais**, não precisão/recall, nem medida definitiva de qualidade. Detecção de idioma deliberadamente conservadora: frases curtas e nomes de entidades são indeterminados. A classificação “sem sinal” **não equivale a correta**.
- Revisão contextual privada da coorte canônica: **759/759 pares sinalizados** e **221/221 controles estratificados sem sinal** (um por base × idioma detectado × intenção × tamanho), distribuídos por hash em quatro partes: 183+54, 176+56, 199+56, 201+55. Os revisores compararam pergunta, resposta e contexto da sessão com o perfil da fonte. A primeira seleção de uma parte foi reconciliada com o classificador canônico antes de fechar a cobertura. Não foram gravados rótulos individualizados dessa revisão: **não há taxa numérica confiável de erros semânticos por base**. A revisão detecta erros de escopo evidentes, mas não certifica dados, valores, ausência de registros, latência ou percepção dos usuários.

## Cobertura do corpus

**1.125 sessões; 7.392 mensagens; 3.696 pares** exatos (`session_id` + `created_at`, uma mensagem `user` e uma `assistant` por horário); nenhum par órfão. **1.123 sessões** têm ao menos um par. Período disponível: julho–setembro/2026. As duas sessões restantes não tinham par no corte. As contagens abaixo são disjuntas por tipo de resposta; “repetição” pode se sobrepor.

| Base (nos filtros de sessão) | Pares | Negativa aparente | Esclarecimento aparente | Falha técnica/vazia aparente | Repetição exata* |
|---|---:|---:|---:|---:|---:|
| Brasil importação | 2.294 | 185 | 136 | 54 | 204 |
| Brasil varejo | 428 | 46 | 0 | 4 | 9 |
| Argentina exportação | 178 | 8 | 2 | 2 | 24 |
| Global importação | 155 | 25 | 3 | 0 | 12 |
| Ideal 360 | 113 | 18 | 0 | 0 | 9 |
| Outras bases identificadas, incluindo Brasil exportação, Chile, Uruguai e importadoras LATAM | 240 | 10 | 7 | 1 | 16 |
| Filtros insuficientes ou não identificados | 288 | 10 | 5 | 0 | 10 |
| **Total** | **3.696** | **302** | **153** | **61** | **284** |

*Repetição de pergunta ou resposta da interação imediatamente anterior na sessão; não implica resposta inútil. Para a discriminação exata de bases de baixo volume, ver o JSON gerado pelo script, sem divulgar históricos.

| Mês | Pares | Negativa | Esclarecimento | Falha técnica/vazia | Repetição |
|---|---:|---:|---:|---:|---:|
| 2026-07 | 267 | 14 | 5 | 0 | 14 |
| 2026-08 | 2.189 | 183 | 15 | 10 | 133 |
| 2026-09 até o corte | 1.240 | 105 | 133 | 51 | 137 |

Julho/agosto/setembro não são coortes equivalentes de usuários ou versões do produto: **não atribuir mudanças mensais exclusivamente à interface**. A concentração de esclarecimentos em setembro é um sinal para investigar continuidade, não evidência de que uma entrevista resolveria o problema.

| Idioma detectável da pergunta | Pares | Negativas | Esclarecimentos | Falhas técnicas/vazias |
|---|---:|---:|---:|---:|
| Português | 1.354 | 110 | 51 | 21 |
| Espanhol | 11 | 2 | 0 | 0 |
| Inglês | 7 | 0 | 0 | 0 |
| Indeterminado | 2.324 | 190 | 102 | 40 |

Não há base suficiente para comparar qualidade por idioma ou inferir a preferência persistida de um usuário pela pergunta. Somente **18** perguntas receberam classificação não portuguesa segura; nenhuma taxa de resposta no idioma correto foi medida.

| Intenção lexical prioritária | Pares | Negativas | Esclarecimentos | Falhas técnicas/vazias |
|---|---:|---:|---:|---:|
| Ranking/share | 1.056 | 68 | 47 | 7 |
| Evolução | 261 | 29 | 14 | 21 |
| Preço | 176 | 19 | 5 | 2 |
| Total/métrica | 139 | 7 | 6 | 2 |
| Comparação | 131 | 13 | 3 | 3 |
| Documental/síntese | 50 | 3 | 0 | 0 |
| Confirmação/correção curta | 48 | 0 | 7 | 0 |
| Outro/indeterminado | 1.835 | 163 | 71 | 26 |

Por tamanho: **3.067** perguntas de até 60 caracteres (243 negativas, 99 esclarecimentos, 37 falhas técnicas/vazias); **577** entre 61 e 180 (51, 50, 17); **52** acima de 180 (8, 4, 7). O classificador estimou **226 compostas prováveis** (26 negativas, 31 esclarecimentos, 17 falhas), **218 multifiltro prováveis** (13, 15, 8) e **3.252 simples/indeterminadas** (263, 107, 36). Essas categorias não medem causalidade: pedidos longos têm mais sinais de falha, mas curtos também entram em ciclos.

**Primeira tentativa:** das 1.123 sessões com pares, 962 primeiras respostas não tinham palavra-sinal, 98 tinham negativa, 51 esclarecimento e 12 falha técnica/vazia. Oito sessões tiveram ao menos dois esclarecimentos aparentes consecutivos. Isso **não é** “962 respostas corretas na primeira tentativa”; há erros semânticos também nos controles sem sinal. Os **759** sinalizados incluem 302 negativas, 153 esclarecimentos, 60 falhas técnicas, uma vazia e casos capturados somente por repetição; os critérios podem se sobrepor.

## Leitura contextual: fatos, suspeitas e causas

**Verificado na interação (não na fonte comercial):** há turnos em que um usuário confirma ou corrige período, geografia, métrica ou dimensão e a resposta reaproveita o recorte anterior, pede de novo a mesma confirmação, troca dimensão de entidade, ou responde com métrica diferente. Também apareceram contradições entre turnos, texto interno apresentado ao usuário e respostas aparentemente bem formadas fora do escopo da base. Os controles sem palavras-sinal também continham casos fora do pedido; os sinalizados também continham recusas e esclarecimentos apropriados. Não cabe uma taxa de erro para nenhum desses grupos sem rotulagem individual.

**Suspeita, não provada:** parte dos “não encontrei” pode resultar de filtros errados ou da execução; não é evidência de ausência na fonte. Nem toda resposta parcial é defeito: algumas bases proíbem totais absolutos em escopos confidenciais e outras não têm marca, região ou importador. A inspeção do perfil mostra, por exemplo, que Global tem países/HTS, não marcas; Brasil varejo tem preço retail, não FOB/margem nem geografia de DOC; Brasil exportação não tem empresa/marca; Ideal 360 é documental. A precisão numérica, a cobertura efetiva de documentos e a existência de registros **não foram verificadas**.

**Paráfrases anonimizadas de padrões observados**, sem reproduzir nomes nem valores históricos:
1. Depois de um ranking, o usuário muda apenas o ano; a continuação ainda descreve o período anterior (**contexto/filtro**).
2. O usuário solicita o mesmo recorte por volume; o sistema reapresenta a classificação por valor ou volta a perguntar pela métrica (**contexto/esclarecimento**).
3. Um pedido sobre rótulos de uma região vira filtro de tamanho de garrafa (**dimensão/entidade**).
4. Uma pergunta de marca em uma base sem marcas confiáveis deve receber limite de capacidade explícito, não uma lista de empresas exportadoras apresentada como marcas (**limite da fonte**).

**Avaliações:** 26 registros (15 negativos, 11 positivos); 24 casam de forma exata e única com pergunta e resposta da mesma sessão, 2 não casam. São respostas espontâneas de usuários, sem amostragem aleatória: não estimam satisfação nem acerto populacional. Nenhuma avaliação foi atribuída por mera semelhança de texto ou horário.

## Débitos: reconciliação segura

Até o corte, há **1.807** lançamentos `market_ia`: **1.281** sem sessão, **368** ligados apenas à sessão (sem turno pago), **158** com `paid_turn_id`. Há **160** registros de turno pago. Somente os 158 lançamentos com ID de turno podem ser vinculados diretamente a recibo e resposta; os 368 com sessão podem ser somados *por sessão*, mas não imputados a uma pergunta. Os 1.281 legados sem sessão não podem sequer ser imputados a uma sessão por horário. Não estimar custo por número de mensagens.

Entre os 160 turnos, **158** recibos têm hash da resposta armazenada correspondente; **150** têm exatamente um lançamento ligado e uma resposta textual única na sessão. **Oito** têm resposta textual idêntica a outra resposta da sessão: o débito tem turno conhecido, mas não é seguro escolher *qual* bolha idêntica foi paga sem ID de mensagem. **Dois** registros não têm lançamento de uso ligado nem resposta textual coincidente/hash correspondente; há resposta ausente no registro desses turnos. Estes **dois turnos, para revisão financeira/técnica separada**, não constituem prova de débito indevido — precisamente não há lançamento ligado. Nenhum dos 158 logs com `paid_turn_id` aponta para turno inexistente; os 160 recibos declaram pré/pós-validação aprovadas. Não houve restituição nem ajuste.

### Revisão individual dos dois turnos sem evidência (somente leitura)

Uma segunda leitura via serviço, limitada ao mesmo corte e sem imprimir IDs nem conteúdo de conversas, isolou cada registro por `turn_id`, consultou seu log vinculado e as respostas da respectiva sessão. **Caso 1:** recibo aprovado; resposta armazenada ausente; zero logs com o ID de turno; zero respostas idênticas; sete mensagens de assistente na sessão. **Caso 2:** os mesmos cinco resultados, também com sete mensagens de assistente na respectiva sessão. Em ambos, não se pode atribuir nenhuma dessas mensagens ou eventual débito antigo sem ID ao turno; o hash não pode ser confirmado sem resposta armazenada. A conclusão de cada caso é **não reconciliado, sem alteração automática de saldo**, para revisão financeira/técnica com evidência adicional. O procedimento reproduzível é `artifacts/api-server/scripts/audit-market-ai-orphan-turns.mjs`; usa leituras REST com credencial de serviço já configurada e não publica transcrições nem identificadores.

## Comparação das três experiências

Mesmo conjunto de **cinco arquétipos extraídos da revisão dos casos reais**: ranking simples com base escolhida; evolução/segmentação multifiltro; pergunta fora da base; correção “sim/não” ou troca de métrica/ano; pergunta longa composta. Isto é **avaliação contrafactual de fluxo**, não A/B observado: nenhuma alternativa nova foi executada, nenhum tempo real de atendimento ou percepção foi medido, e nenhuma pesquisa paga foi refeita.

| Critério | Chat atual + base/sugestões/construtor | Entrevista de IA obrigatória | Híbrido: perguntar só se faltar campo essencial |
|---|---|---|---|
| Acerto de escopo | Bom ponto de partida pela seleção de base, mas correções podem perder contexto | Pode capturar slots, porém erra se impuser campo irrelevante ou herdar filtro incorreto | Melhor hipótese para lacunas reais, **se** preservar plano/recorte confirmado |
| Completude ancorada | Depende de validação de plano, execução e fonte; não melhora só com UI | Mesma dependência; mais perguntas não criam dados ausentes | Mesma dependência; requer verificação de plano e blocos antes da cobrança |
| Ranking simples: primeira resposta / passos | Potencialmente 1 pergunta + 1 resposta | ≥1 pergunta adicional sem benefício evidente | 1 pergunta se escopo suficiente |
| Composta: primeira resposta / passos | Pode pedir 1 confirmação de plano; risco de resposta parcial | Múltiplos slots, mais tempo e desistência | 1 confirmação focal quando há ambiguidade; executar só plano validado |
| Fora da base | Limite imediato desejável | Entrevistar antes de recusar seria negativa evitavelmente lenta | Mostrar limite e alternativa sem consulta paga |
| Correção “sim/não” | Precisa recuperar plano pendente; falha observada em alguns casos | Pode reiniciar entrevista desnecessariamente | Manter plano e perguntar só o que permaneceu incerto |
| Ciclos de esclarecimento | Observados; há ao menos 8 sessões com 2+ consecutivos lexicalmente | Risco de ampliar ciclos, apesar de coletar slots | Deve limitar loops e oferecer reformulação/saída |
| Cobrança | Recibo e commit atômico ajudam quando há vínculo; legados não auditáveis por pergunta | Mais etapas grátis, mas risco se confirmar escopo diferente do executado | Etapas de esclarecimento grátis, débito só após resposta completa e recibo ligado |
| Tempo e percepção | Menos etapas para pergunta simples; latência real não registrada | Mais etapas mínimas; percepção não medida | Varia conforme ambiguidade; percepção depende de piloto |

Não existe base empírica para declarar a entrevista superior. **Prioridades posteriores**, sem implementar nesta tarefa: (1) preservar/mostrar escopo confirmado em correções e bloquear resposta quando escopo executado divergir; (2) encerrar ciclos de esclarecimento com resposta útil, opção concreta ou limite explícito; (3) checar cobertura da fonte e integridade da resposta antes da cobrança; (4) manter identidade de recibo e mensagem paga verificável, inclusive respostas idênticas; (5) só então medir uma variação híbrida.

**Piloto proposto, não lançamento amplo:** alocar aleatoriamente usuários habilitados à versão atual e a um esclarecimento adaptativo limitado às ambiguidades reais, mantendo mesmas bases/modelo, mesma proteção de cobrança e mensagem clara de limite da fonte. Pré-registrar por base/intenção/complexidade: taxa de resposta útil na primeira tentativa **rotulada por revisão cega**, escopo correto, blocos completos, turnos até resposta, ciclos de 2+, negativas evitáveis, tempo p50/p95 do início à resposta, abandono, opinião por pergunta coletada de modo equivalente nos dois braços e proporção de débitos com recibo/resultado verificável; nenhum débito por pergunta de esclarecimento, erro ou ausência. Desligar a variante se aumentar cobranças sem resposta validada ou degradação sustentada de utilidade. Voltar a decidir entre manter e híbrido somente com amostra e intervalos de incerteza suficientes em perguntas simples, compostas e fora da base.

### Limitações que impedem uma decisão mais forte

As categorias automáticas têm falsos positivos e falsos negativos; a revisão contextual não foi codificada por par para produzir denominadores semânticos confiáveis. O perfil da base documenta dimensões, não prova que uma linha específica exista. Sem replay autorizado ou consulta às fontes pagas não se pode certificar rankings, preços ou negativas; sem instrumentação de tempo e ensaio com usuários não se pode comparar duração ou percepção das três interfaces. O relatório preserva explicitamente essas lacunas, em vez de preenchê-las com avaliações espontâneas ou palavras-chave.

**Sobre o teste histórico de CI:** o corpus assinado de 759 casos tem proveniência e expectativas preservadas. O adaptador puro usado pelo teste atual não executa modelo, consultas, contexto anterior ou recibos; por isso 443 casos diferem das expectativas assinadas. O teste fixa o inventário exato dessas divergências para detectar mudanças não revisadas, **não** declara esses casos corretos nem valida o comportamento de produção. O teste HTTP de confirmação, em separado, simula o commit atômico v5 e verifica débito único e replay idempotente.