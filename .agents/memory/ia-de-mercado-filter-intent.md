---
name: IA de Mercado — intenção filtrada e follow-ups
description: Regras duráveis para impedir que rankings e follow-ups descartem filtros silenciosamente.
---

## Regra

O servidor é a fonte de verdade para a intenção de rankings. Depois que um recorte é validado, ele deve ser persistido como estado estruturado da sessão e herdado por padrão em todo ranking seguinte. Omitir um filtro na saída do modelo nunca significa removê-lo.

Uma pergunta explícita com novo assunto e filtros próprios inicia um novo recorte, mesmo sem dizer “nova consulta”. Isso inclui consultas curtas que nomeiam dimensões ou atributos, como “marcas, branco, chablis”. Perguntas curtas de continuação, inclusive apenas um novo ano, “E da Espanha?” ou uma troca de cor como “apenas tintos”, devem reutilizar dimensão, filtros e demais parâmetros já validados; a troca de cor substitui somente o filtro de tipo. Linguagem explícita para limpar filtros, período ou remover uma dimensão continua tendo precedência.

Comandos que só alteram estado têm precedência sobre a interpretação do modelo: “filtrar apenas …” muda somente os filtros; um ano isolado muda somente o período; “share por valor/volume” muda somente a métrica. Campos extras sugeridos pelo modelo nessas transições devem ser descartados.

Na Brasil Importação, “filtrar apenas vinho” aplica somente `descricao_ncm=VINHOS`; nunca acrescente `tipo=VINHO`, pois `tipo` é reservado às classificações de cor/estilo da fonte. A regra também deve tolerar o erro de digitação comum “filtar”.

Pedidos como “abrir mais”, “aumentar a lista” e “lista das 15 maiores” alteram somente `top_n`; dimensão, país, demais filtros, período e métrica permanecem no recorte validado.

Um rascunho recusado ou uma proposta ainda não executada não têm a mesma autoridade que o último recorte validado. Uma nova pergunta completa e suportada deve poder substituí-los sem herdar a dimensão inválida. Correção aproximada de texto também deve preservar palavras comerciais válidas: exportador e importador nunca são intercambiáveis.

**Why:** perguntas legítimas de exportadores foram corrigidas para importadores, e o pedido recusado continuou contaminando a conversa mesmo depois de o usuário explicitar exportadores.

**How to apply:** reconheça papéis válidos antes de aplicar correção aproximada; ao reconhecer uma nova consulta completa, descarte apenas o estado pendente superado e mantenha a herança do recorte realmente validado. Critérios adicionais não reconhecidos continuam passando pela validação normal, sem serem apagados para obter uma resposta.

Expressões como “principais rótulos neste mesmo recorte” são transições de
dimensão: alteram somente a dimensão de saída e preservam categoria, métrica e
período, descartando qualquer período ou filtro conflitante inventado pelo
interpretador. Se uma tentativa válida não encontrar linhas e o usuário pedir
“opções semelhantes”, recupere a dimensão da resposta vazia estruturada e
reaplique-a sobre o último recorte bem-sucedido; depois, “Ver mais” expande esse
mesmo ranking.

**Why:** uma sequência real transformou `descricao_ncm=VINHOS` em
`produtor=VINHOS`, trocou volume/YTD por valor/2023-10 e perdeu todo o recorte
nos dois follow-ups seguintes.

**How to apply:** trate esses comandos antes da saída livre do modelo. Intenções
vazias continuam sem substituir o último recorte bem-sucedido, mas a resposta
estruturada pode fornecer a dimensão da tentativa para uma repetição segura.

Evolução sem período explícito usa os três anos mais recentes disponíveis na base, encerrando no último ano coberto pela fonte (não necessariamente no ano civil atual).

Se uma frase temporal omitir “anos” antes de métricas — por exemplo, “análise dos últimos do volume e valor” — normalize como “últimos anos” e preserve o recorte validado. Para métricas absolutas, ancore a série na geografia pública filtrada, não na dimensão confidencial do ranking anterior. Mostre valor, volume e preço da própria entidade filtrada; não misture esses totais com ranking/share do escopo pai nem os rotule como “gerais”. Uma resposta que contenha bloqueio ou falha de consulta nunca é cobrável, mesmo se outro bloco tiver retornado dados.

Uma continuação curta que pede “país(es) de origem” troca a dimensão do ranking para `pais_origem`. Ela mantém o recorte por produto, tipo, produtor, região e período, mas remove um `pais_origem` herdado: agrupar por país enquanto se filtra por um único país é uma consulta circular.

A mesma regra vale para continuações curtas que nomeiam tipos, rótulos,
produtores, distribuidores, segmentos ou regiões: troque o agrupamento para a
dimensão solicitada e remova qualquer filtro herdado dessa própria dimensão.

**Why:** depois de `tipo=TINTO`, “E quais os tipos?” repetia os rankings de
rótulos e produtores; manter TINTO ao agrupar por tipo também daria 100% TINTO.

**How to apply:** preserve os demais filtros, período e métrica, mas use somente
a nova dimensão como saída e retire o filtro homônimo antes da validação.

Ano e meses são propriedades do período da intenção, não dimensões de filtro da RPC. Se o interpretador estruturado os devolver como filtros, o servidor deve convertê-los antes da validação; rejeitá-los como filtros torna um recorte temporal válido inutilizável.

Na Brasil Importação, “categoria(s)” sem outra qualificação significa a dimensão `descricao_ncm`; “share das categorias” é um ranking por valor padrão, não uma pergunta ambígua. Quando a própria categoria é o ranking, “vinhos” não pode virar o filtro `descricao_ncm=VINHOS`, pois isso tornaria a consulta circular.

Depois de um esclarecimento, uma resposta curta que nomeia a dimensão, como “NCM”, deve ser uma escolha executável — não outra pergunta incompleta que repete o mesmo esclarecimento.

O inverso também vale: se o servidor perguntou “produtores, distribuidores ou rótulos?”, uma resposta contendo apenas o nome da empresa não escolhe nenhuma dessas dimensões. O esclarecimento deve permanecer pendente e gratuito; o modelo não pode assumir produtor, distribuidor ou rótulo.

Um novo pedido de portfólio que nomeia outra empresa nunca herda a empresa do portfólio anterior. Se a redação não identifica com segurança o papel da nova empresa, limpe o recorte anterior e peça a dimensão; não repita os dados da empresa anterior.

Em prospecção, a empresa apresentada como cliente (“importadores para apresentar ao produtor X”) não é filtro de transações já realizadas por X. Porte empresarial e penetração por estado, quando ausentes da base, precisam ser explicitados antes da consulta.

Rankings por volume devem ordenar pelo volume do recorte e apresentar somente o market share de volume (%). A modalidade é válida também para empresas, produtores, rótulos e distribuidores; números absolutos de C9L continuam proibidos na resposta.

Novas conversas da IA de Mercado devem começar com todos os produtos, representados por uma lista vazia de produtos. A segmentação por categoria, tipo ou produto passa a ser feita pela pergunta e validada pelo servidor, não pelo wizard de entrada.

Dimensões e filtros aceitos precisam existir no mapa físico da RPC executada. Se uma dimensão, filtro ou período não puder ser aplicado, a consulta não deve rodar: o servidor pede esclarecimento em vez de devolver um ranking mais amplo.

Pedidos que resultam apenas em esclarecimento devem retornar antes do bloqueio de saldo e não consumir crédito.

Para séries anuais de valor ou volume calculadas diretamente no banco, o servidor deve enviar os totais formatados sem uma etapa posterior de geração pelo modelo. Follow-ups métricos curtos, como “E o volume?”, devem reutilizar o recorte validado anterior quando não iniciam uma nova consulta.

Séries temporais que continuam um ranking precisam aplicar o recorte persistido em cada período, tanto no ranking quanto nos totais que determinam share e preço médio. Argumentos de ferramenta gerados pelo modelo não podem substituir filtros ou faixa de preço já validados. Se o filtro for a mesma dimensão exibida, ele vira destaque de entidade e fica fora do denominador para evitar share artificial de 100%.

Perguntas explícitas de evolução temporal têm precedência sobre uma nova classificação de ranking. Quando o recorte anterior contém uma geografia pública resolvida (DOC, região ou país), essa geografia ancora a dimensão da série mesmo que o último ranking tenha exibido produtores ou distribuidores.

Uma continuação iniciada por “E…” só entra no fluxo temporal se a própria frase contiver intenção temporal, como evolução, crescimento, tendência ou período. “E quais os DOC da região X?” é um ranking comum: herda o país validado, troca a saída para DOC e não pode ser convertido em série de valor/volume.

Pedidos explícitos de “Região e DOC” — no singular ou plural — exigem dois rankings independentes no mesmo recorte. Uma dimensão vazia não invalida nem apaga a outra, e o modelo não pode reduzir silenciosamente a solicitação conjunta a apenas DOC.

Uma “análise” de geografia validada deve ser uma série temporal calculada da própria base, não conhecimento enológico geral. Pedidos conjuntos de valor e volume para uma geografia retornam os dois totais absolutos da agregação exata, nunca shares de 100%.

Nacionalidades escritas como adjetivo também são filtros geográficos explícitos: “vinícola chilena/chilenas” deve aplicar `pais_origem=CHILE`, inclusive em chamadas de ferramenta do modo livre. O filtro não pode desaparecer após uma resposta de confidencialidade.

Quando uma pergunta consulta produtores separadamente por distribuidor, cada bloco de resultado deve identificar o distribuidor usado no recorte. Rankings anônimos impedem verificar a relação solicitada mesmo quando os dados vieram da fonte.

Listas de valores alternativos na mesma dimensão, como vários distribuidores após “trabalham com”, são ramos OR independentes. Cada ramo deve herdar país, período, métrica e dimensão de ranking; nunca envie os valores juntos como filtros AND nem permita que o modelo escolha quais nomes consultar.

Quando a nova pergunta nomeia uma entidade ou denominação mais específica, ela deve usar a dimensão canônica da base e substituir filtros herdados incompatíveis, em vez de acumulá-los. Nunca presuma que um nome vinícola é rótulo: ele pode ser uma sub-região normalizada pela fonte.

Se o país explícito contradizer a geografia vinícola reconhecida — por exemplo, Itália com Bourgogne — não execute nem produza alerta circular. Explique a associação correta e peça que o usuário escolha entre a geografia reconhecida e o país informado. Uma resposta isolada como “sim” não resolve duas opções e deve manter o esclarecimento aberto, nunca retornar “confirmação expirada”.

Em um follow-up que pede uma dimensão dentro de uma entidade anterior — por exemplo, “rótulos de Millan em 2025” após produtores — a dimensão solicitada é o ranking e a entidade nomeada é filtro. O servidor deve corrigir essa separação mesmo se o interpretador devolver a dimensão da entidade.

Se um nome explícito coincide com uma entidade já validada no recorte da sessão, seu papel anterior tem precedência sobre heurísticas genéricas de relacionamento. Assim, após `rotulo=TIGNANELLO`, “qual o importador de Tignanello?” deve ranquear distribuidores filtrando pelo rótulo e preservando a geografia aplicável; não pode reclassificar o nome como produtor.

Pedidos como “principais rótulos Gran Reserva do Chile” significam `rotulo contém GRAN RESERVA`, não um ranking amplo do país nem igualdade com um rótulo. O operador parcial deve sobreviver à canonicalização, à fusão de contexto e à validação circular; a execução deve usar a coluna física de rótulo com busca parcial e retornar somente nomes que contenham o trecho.

Uma entidade nomeada em “análise do produtor/marca X” nunca pode desaparecer e virar ranking geral: ela é filtro de produtor, enquanto a dimensão de saída mostra seus distribuidores. “Análise das importações de X” trata X como distribuidor e retorna um único ranking de produtores, sem bloco geral nem duplicação marca/produtor.

Correções explícitas de papel (“produtor X”, “filtrar X como produtor”) substituem o papel comercial anterior em vez de acumulá-lo. Follow-ups “apenas 2026” são período, mesmo se o modelo chamar `ano` de filtro não suportado; “separar 2024, 2025 e 2026” executa e exibe um ranking independente por ano.

Na Brasil Importação, “marca”, “rótulo”, “vinho” e “label” consultam o nome comercial do produto; produtor/vinícola/bodega/fabricante é uma entidade distinta. Uma descrição genérica de produto ou cor, como “vinho tinto”, nunca pode virar filtro de produtor, marca, rótulo ou distribuidor.

“Trabalham com” não prova sozinho uma relação comercial. Quando o complemento pode ser um atributo vinícola qualificado por origem — por exemplo, uma casta seguida de “do Chile” — não o promova deterministicamente a distribuidor; preserve a interpretação estruturada `uva + pais_origem`. Relações explicitamente nomeadas com distribuidor/importador continuam comerciais.

Chablis e Petit Chablis são sub-regiões distintas. Nesta fonte, ambas chegam com a coluna `SUBREGIAO` ampla como Chablis; a separação confiável deve usar a descrição detalhada da linha, incluindo Petit Chablis no recorte específico e excluindo-o do recorte Chablis.

A coluna física `SUBREGIAO` não é uma taxonomia geográfica limpa: em alguns países também contém estilos e uvas. Novas distinções só devem ser criadas quando a própria fonte colapsa duas denominações geográficas comprovadamente diferentes, não apenas por nomes que se contêm.

**Why:** O modelo pode omitir filtros em follow-ups, confundir o cliente prospectado com uma entidade já importada, RPCs genéricas podem ignorar chaves desconhecidas, um merge cego pode levar um recorte antigo para outro assunto ou combinar uma denominação com a dimensão errada, uma coluna ampla pode ocultar sub-regiões diferentes ou confundir geografia com estilo, e uma reformatação generativa pode mudar valores ou comparar um ano parcial com um ano completo. Todos produzem respostas plausíveis, porém incorretas.

**How to apply:** Qualquer nova base, dimensão ou fluxo de ranking deve validar seu contrato contra a RPC real, rejeitar chaves não mapeadas e manter o merge de sessão server-side. Separe destinatários comerciais dos filtros físicos e ofereça somente o recorte comprovável por origem, região e share/volume. Para agregações exatas, preserve os números e qualificadores de período emitidos pelo servidor; não os reescreva via modelo. Não mova o gate de créditos para antes do retorno de esclarecimento.

## Capacidade de filtros por base

Brasil Importação aceita até dez filtros independentes; as demais bases continuam no limite de seis até que as suas próprias RPCs sejam ampliadas.

**Why:** Liberar dez filtros globalmente faria RPCs com assinaturas antigas ignorarem ou rejeitarem os critérios excedentes, produzindo recortes aparentemente válidos porém mais amplos.

**How to apply:** O teto precisa ser decidido pelo contrato da base e validado antes da consulta. Qualquer expansão para outra base exige ampliar primeiro os parâmetros ou o executor SQL correspondente e depois atualizar esse limite.
