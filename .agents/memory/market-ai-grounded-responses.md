---
name: Respostas ancoradas da IA de Mercado
description: Regra de integridade para impedir que síntese livre altere entidades, números ou o estado de uma consulta.
---

Toda resposta sobre dados de mercado deve começar com uma consulta real à base. Depois que uma ferramenta consulta os dados, a resposta visível deve ser composta somente pelo resultado formatado deterministicamente no servidor. Texto livre do modelo pode orientar chamadas adicionais, mas não pode substituir, resumir ou reinterpretar o resultado final.

**Why:** instruções de prompt não impedem o modelo de acrescentar entidades, alterar percentuais ou afirmar “sem dados” depois de uma consulta não vazia. Validar prosa arbitrária também é menos confiável do que não permitir que ela seja a fonte da resposta.

**How to apply:** exija uma ferramenta de banco na primeira rodada; se ela não responder, retorne uma limitação sem nomes ou números. Mantenha nomes e métricas no formatador do servidor, explicite o denominador de todo share e diferencie “entidade fora do top-N” de ausência real de registros. Para preservar outros idiomas, localize os formatadores deterministicamente; não reintroduza síntese livre sobre resultados.

Quando um recorte não retornar dados, diga explicitamente que a informação não está disponível na base e que nenhum crédito foi descontado. Pergunte antes de ampliar ou trocar o escopo: ofereça procurar opções semelhantes comprovadas pela base ou deixar o usuário reformular.

**Why:** substituir silenciosamente o pedido por algo “parecido” pode induzir o cliente ao erro e fazê-lo sentir que perdeu um crédito sem receber a informação solicitada.

**How to apply:** resultados vazios e falhas são gratuitos; nunca apresente o similar automaticamente. Uma nova consulta só deve ocorrer depois que o usuário escolher procurar alternativas, e qualquer alternativa exibida também precisa vir da base.

Variações de grafia em consultas de posição só podem sugerir um nome próximo que já exista no ranking consultado. Não atribua automaticamente a posição desse nome ao texto digitado: peça confirmação e rejeite sugestões ambíguas.

**Why:** corrigir silenciosamente um nome pode trocar a empresa ou o produtor e apresentar uma posição verdadeira para a entidade errada.

**How to apply:** tente primeiro igualdade normalizada; se falhar, aceite no máximo uma sugestão única dentro de um limite pequeno de edição e mantenha a tentativa gratuita até o usuário confirmar o nome.

Perguntas de vínculo (origem, produtor, rótulo e distribuidor) devem ser transformadas em um ranking da entidade-alvo filtrado pela entidade-fonte. Se houver mais de uma fonte herdada possível, não escolher pela ordem dos filtros; esclarecer. Um país citado dentro do nome de uma entidade não pode virar também filtro geográfico.

**Why:** o modelo já confundiu nomes de rótulos com países e reutilizou vínculos de outro contexto, produzindo origens e distribuidores sem sustentação nos registros físicos.

**How to apply:** extraia papéis de origem e destino antes de anexar filtros de geografia, preserve períodos explicitamente pedidos e deixe o agregado da base revelar todos os vínculos encontrados, inclusive conflitos.

Em Brasil Importação, um país escrito depois de “importadores/distribuidores
de/do/da” nunca é produtor. Brasil é o mercado de destino fixo; outro país é
filtro de `pais_origem`.

**Why:** “principais importadores do Brasil?” virou `produtor = BRASIL` e
retornou ausência falsa, embora a base tenha distribuidores.

**How to apply:** resolva primeiro o país nessa construção; ranqueie
`distribuidor`, remova filtro para Brasil e use `pais_origem` para os demais.

Indicadores agregados de país ou categoria nunca sustentam recomendações nominais de parceiros. Para classificar importadores, distribuidores ou produtores, cada critério pedido — porte, geografia, volume, relacionamento — precisa de evidência própria na base selecionada.

**Why:** baixa concentração de um país pode descrever o mercado, mas não prova que uma empresa tenha porte médio, presença em São Paulo ou capacidade de compra relevante.

**How to apply:** se o modo selecionado não tiver dados estruturados por empresa, responda com a limitação e indique a base capaz de consultar os critérios disponíveis; não complete com estratégia genérica ou fontes externas.

Para evoluções filtradas, o formato padrão deve manter a leitura comparativa completa: recorte validado, evolução por período, denominador do share, preço médio, variações de share em pontos percentuais, maiores ganhos e perdas e detalhamento por entidade. Em distribuidor, produtor, marca e rótulo, omita totais absolutos e volume por entidade, preservando share, preço e variações percentuais relativas.

**Why:** esse formato permite analisar tendência e posicionamento sem transformar uma consulta confidencial em uma resposta vaga ou expor métricas absolutas protegidas.

**How to apply:** use o formatador determinístico para compor a sequência; só inclua o bloco de variação absoluta do mercado quando a dimensão permitir esses números. Crescimento percentual de volume pode aparecer em evoluções, inclusive com filtro de distribuidor, desde que nenhum volume absoluto seja revelado. O texto livre do modelo não deve restaurar blocos omitidos.

Um retorno analítico vazio em Brasil Importação não prova ausência quando a fonte física confirma linhas no mesmo recorte, dimensão e período.

**Why:** RPCs e agregações podem falhar ou ficar desatualizadas enquanto os registros físicos continuam disponíveis; chamar isso de “não encontrado” cria um fato falso.

**How to apply:** antes da resposta vazia, confirme diretamente o recorte completo na fonte, inclusive dimensão não vazia e mês/ano. Se houver linhas, marque inconsistência técnica, registre diagnóstico e não consuma crédito.

Em Brasil Importação, “evolução” sem anos explícitos usa 2024–2026 e esse intervalo pertence ao escopo validado da sessão, não à decisão posterior do modelo.

**Why:** o modelo já reduziu uma evolução genérica a 2024 e follow-ups perderam anos. Além disso, exibir 2025 completo ao lado de 2026 parcial torna um cálculo YTD correto visualmente enganoso.

**How to apply:** persista início e fim do intervalo nos follow-ups. Preserve 2024×2025 como anos completos e, no comparativo com 2026 parcial, exiba também os snapshots de 2025 e 2026 nos mesmos meses.

A faixa temporal padrão deve ser reforçada no executor comum de séries, não apenas na interpretação ou na intenção validada.

**Why:** o replay real mostrou que caminhos alternativos ainda conseguiam chegar ao executor com um ano isolado, apesar de a intenção intermediária estar correta.

**How to apply:** para Brasil Importação, o executor final reconhece “evolução” sem ano explícito e monta 2024–2026 antes de consultar a fonte; testes só da camada de intenção não substituem replay pelo endpoint real.

Perguntas temporais completas com entidades repetidas substituem o recorte anterior; somente follow-ups realmente genéricos herdam integralmente a intenção validada.

**Why:** recortes com Itália + Zona Sul + Região/DOC tinham dados confirmados, mas eram ignorados porque a palavra “evolução” forçava herança de um escopo anterior contaminado.

**How to apply:** antes de marcar continuação temporal, verifique se a pergunta atual traz entidades confirmadas pelo catálogo. Se trouxer, interprete e valide o novo recorte completo.

País e anos escritos numa consulta de preço ou evolução são restrições
server-owned; devem ser anexados antes da herança temporal e da interpretação
livre, não apenas conferidos depois.

**Why:** o interpretador descartou França e 2024–2025; o recibo detectou a perda,
mas só bloqueou todas as respostas válidas em vez de impedir a perda na origem.

**How to apply:** construa deterministicamente a intenção de métrica por país,
incluindo intervalo, anos comparados e métrica pedida. O duplo check permanece
como defesa final, nunca como substituto dessa normalização.

Uma pergunta temporal genérica sem contexto, como “Qual a evolução?”, é incompleta: deve pedir o recorte necessário gratuitamente, nunca responder “não encontrado”. Dentro de uma sessão, “crescimento/evolução nos últimos anos” deve herdar o último recorte validado.

**Why:** foi confirmado que uma ocorrência isolada de “Qual a evolução?” não tinha contexto, enquanto ocorrências genéricas posteriores a uma consulta sobre Zona Sul, Itália, regiões e DOC dependiam explicitamente desse contexto.

**How to apply:** diferencie ausência de contexto de ausência de dados. Sem intenção anterior válida, esclareça; com intenção anterior válida, execute usando o recorte persistido.

Respostas determinísticas produzidas fora do loop de ferramentas do modelo não podem passar pela etapa que recompõe a resposta a partir dos resultados desse loop.

**Why:** uma série temporal válida e cobrável foi substituída por “não encontrado” porque o recompositor recebeu uma lista vazia, embora a consulta determinística já tivesse retornado dados.

**How to apply:** só recomponha a resposta quando o loop do modelo realmente tiver acumulado resultados; caminhos determinísticos preservam diretamente seu formatador ancorado. No replay, valide resposta e delta de crédito juntos para detectar esse estado contraditório.

Brasil Importação mantém recibos de validação em duas etapas apenas como
diagnóstico não bloqueante. Antes da consulta, eles verificam entidades, papéis
e anos; depois, registram dados e blocos anuais comprovados.

**Why:** os recibos passaram a reprovar praticamente todas as respostas,
inclusive consultas válidas, deixando o produto inutilizável. O usuário
determinou que não bloqueiem mais respostas; a normalização determinística do
servidor continua sendo a proteção principal.

**How to apply:** compare estruturas normalizadas, nunca prosa livre. Registre
reprovações pré e pós-consulta para auditoria, mas não interrompa a execução,
substitua a resposta ou force `toolReturnedData=false`. Falhas reais da consulta
continuam gratuitas pelas guardas normais.

Recibos divergentes não bloqueiam a resposta, mas bloqueiam a cobrança; respostas
vazias também são sempre gratuitas.

**Why:** a auditoria de 47 interações encontrou respostas cobradas com
`pre_ok=false`, além de respostas “sem dados” cobradas.

**How to apply:** antes de consumir crédito, exija resultado não vazio e, em
Brasil Importação, recibos pré e pós-consulta aprovados. Entregue a resposta
mesmo quando essa condição de cobrança falhar.

A intenção validada só pode virar contexto da sessão depois de uma execução com
dados e, em Brasil Importação, recibos pré e pós-consulta aprovados.

**Why:** intenções com país tratado como produtor eram persistidas antes do
pós-check e contaminavam todos os follow-ups seguintes.

**How to apply:** faça persistência e cobrança dependerem da mesma decisão final
de execução; resposta vazia, ferramenta sem dados, consulta de posição ou recibo
divergente preservam a última intenção válida.

Restrições explícitas do turno são imutáveis após a primeira interpretação:
papéis, filtros, anos, meses, período móvel e métricas são reaplicados depois de
histórico e catálogos.

**Why:** camadas posteriores trocavam país de origem por produtor/distribuidor,
perdiam períodos e reduziam pedidos de valor+volume a uma única métrica.

**How to apply:** capture proveniência antes dos catálogos, permita apenas
canonicalização de grafia e restaure qualquer mutação antes da validação. O
conflito não bloqueia a resposta, mas impede cobrança e persistência. Mascare
nomes comerciais antes de inferir países para não tratar “Vinhos de Portugal”
ou “Wines of France” como origem.

Papéis comerciais explícitos também precisam de interpretação determinística
nas bases dedicadas por país, não apenas em Brasil Importação.

**Why:** em Exportação Argentina, “principais exportadores” foi entregue ao
modelo e voltou como filtro de importadores, embora a própria base exponha
exportador como dimensão principal.

**How to apply:** antes do modelo, converta o papel compatível com a direção da
base em dimensão física (`exportador` em EXP_*); remova esse papel de filtros
herdados para evitar ranking circular e preserve apenas recortes válidos.

Séries temporais executadas em uma única chamada por intervalo não podem ser reprovadas por ausência de chamadas anuais independentes. O recibo confirma todos os anos pelas seções determinísticas da série e só exige `executedYears` quando o executor realmente produz blocos separados.

**Why:** a evolução válida do share, volume e valor da França foi bloqueada porque a consulta retornou o intervalo completo, mas o recibo interpretou a lista vazia de chamadas anuais como anos não executados.

**How to apply:** derive anos esperados de `comparison_years` ou do intervalo inclusivo; preserve o filtro explícito de país de origem; mantenha o bloqueio quando qualquer seção anual esperada ou o filtro do país estiver ausente.

Perguntas singulares e plurais sobre o mesmo vínculo precisam gerar o mesmo recibo estrutural. Em “qual o distribuidor do rótulo X”, o trecho “do rótulo X” descreve a origem do vínculo, não o nome do distribuidor. Um ano padrão implícito de fotografia atual não exige cabeçalho anual.

**Why:** “qual o distribuidor do rótulo Almaviva?” extraía `DO RÓTULO ALMAVIVA` como distribuidor, enquanto o plural funcionava; “qual o share da França?” era bloqueado por exigir uma seção anual não solicitada.

**How to apply:** extraia o rótulo como filtro e distribuidor como dimensão nos dois números; só exija seções anuais para comparação ou intervalo temporal explícito/validado.

O formato da resposta deve respeitar a cardinalidade pedida. Pergunta singular com entidade concreta retorna uma resposta direta; plural ou termos como ranking, top, principais e maiores retornam uma lista ordenada.

**Why:** limitar um ranking a uma linha ainda expõe linguagem de ranking e não responde naturalmente a “qual o share” ou “qual o distribuidor”. O cliente pediu um fato, não uma tabela truncada.

**How to apply:** classifique a cardinalidade no servidor, não apenas no prompt. Share direto calcula numerador da entidade contra o denominador do recorte sem esse filtro; vínculo singular retorna o principal resultado sem numeração.

A auditoria de conversas deve parear turnos sequencialmente e comparar mensagens, recibos e cobranças dentro da mesma janela. Recibos precisam de append atômico por sessão; fallback read-modify-write serve apenas para compatibilidade até a migração chegar ao banco.

**Why:** reutilizar a primeira resposta posterior ou a intenção mais recente para todo o histórico cria falsos positivos; append concorrente de JSON pode apagar evidência e acusar cobrança sem recibo.

**How to apply:** audite por janela de criação, pagine todas as sessões, trate erro no log de créditos como falha da varredura e sinalize cobrança positiva mesmo quando não houver recibo algum. Exponha somente a admins.

O painel administrativo nunca deve derivar uma “resposta correta” do texto errado ou dos códigos da auditoria. Correção só pode ser exibida após reexecutar a intenção contra dados reais, aprovar pré/pós-validação e persistir o resultado.

**Why:** uma explicação de falha é evidência diagnóstica, não evidência suficiente para reconstruir números ou rankings corretos.

**How to apply:** até existir reexecução validada, mostrar estado explícito “correção indisponível”; não gerar, resumir nem rotular respostas no cliente como corrigidas.

Consultas temporais fechadas que não são rankings também precisam de um recibo
estrutural próprio. A ausência de uma dimensão de ranking não pode virar
`no_validated_intent` quando o servidor reconheceu e executou deterministicamente
um cálculo válido, como a evolução anual do preço médio do mercado inteiro.

**Why:** O duplo check deve bloquear divergências reais entre pergunta, recorte e
execução; exigir um ranking artificial em cálculos fechados bloqueia resultados
corretos depois da consulta.

**How to apply:** antes da execução, crie um intent-recibo mínimo e server-owned
para cada cálculo fechado reconhecido; use nele o recorte herdado ou explícito e
mantenha as validações pré e pós-consulta obrigatórias.

Cálculos fechados reconhecidos, como preço médio geral, devem ser executados
antes da continuação temporal genérica. Uma dimensão anterior de apresentação
não é um filtro e não deve transformar uma métrica geral em detalhamento por
país, produtor ou outra categoria.

**Why:** uma pergunta geral de preço médio herdou `pais_origem` de um ranking
anterior e devolveu market share, valor e volume não solicitados.

**How to apply:** preserve somente filtros reais no cálculo fechado. Quando o
último ano estiver parcial, compare seu preço com os mesmos meses do ano anterior
e nunca com o ano anterior completo.

O recibo deve comparar a entidade explícita com o valor canônico confirmado pelo
catálogo, aceitando apenas a mesma correção ortográfica de alta confiança que
foi aplicada ao filtro.

**Why:** bloquear `Conha y Toro` depois de o catálogo resolver com segurança
`CONCHA Y TORO` cria um falso negativo; aceitar similaridade sem a dimensão
correta, por outro lado, enfraquece o duplo check.

**How to apply:** preserve o papel físico da base (`exportador` na pergunta de
Brasil Importação = filtro `produtor`) e limite a tolerância do recibo a pequenas
distâncias dentro da mesma dimensão.

Uma ambiguidade emitida pela IA precisa ser recuperável no turno seguinte e
respeitar a base já selecionada. Confirmações afirmativas não podem reiniciar a
interpretação nem repetir indefinidamente a mesma pergunta.

**Why:** sessões antigas ficaram presas quando “sim” ou “pode mandar” eram
tratados como perguntas novas sem contexto.

**How to apply:** reconheça a pergunta de esclarecimento anterior, preserve sua
entidade e resolva respostas afirmativas pela base ativa; rejeições ou mudanças
de entidade continuam exigindo interpretação explícita.

Detalhar uma empresa não significa ranqueá-la dentro do próprio filtro. Produtor
fica como filtro para abrir importadores e portfólio; importador fica como filtro
para abrir produtores, origens e portfólio, sempre em dimensões complementares.

**Why:** agrupar `produtor` com filtro no mesmo produtor gera 100% e não explica
quem importa, quais produtos compõem o negócio nem como ele evoluiu.

**How to apply:** mantenha a empresa nomeada no papel correto como filtro e consulte dimensões cruzadas;
para “últimos anos”, use a série temporal comparativa, com mudança em pontos
percentuais e maiores ganhos/perdas de share entre anos, além dos blocos anuais.
Confirmações recuperam esse relatório multidimensional do histórico.

Uma nova pergunta temporal que nomeia explicitamente outra empresa reinicia o
recorte de entidade; não é continuação temporal da análise anterior.

**Why:** a herança temporal executada antes da interpretação nominal misturou um
produtor anterior com um novo importador e criou uma falsa consulta circular.

**How to apply:** reconheça detalhes nominais antes de decidir herdar o recorte;
o recuperador de confirmação deve aceitar produtor e distribuidor.

Perguntas compostas continuam sendo uma única intenção: entidade, categoria,
tipo, mês e ano devem coexistir no mesmo recorte validado.

**Why:** depender apenas da interpretação livre para “o que a empresa importou
de vinhos tintos em março de 2026” permitiu consultar dados sem gerar intenção
validada, e o pós-check precisou bloquear o resultado.

**How to apply:** extraia deterministicamente o sujeito importador e preserve
cor/categoria/período; o recibo pré-consulta deve comprovar entidade, mês, ano e
tipo antes da execução.

O recibo pós-consulta deve aceitar os dois formatos legítimos de período usados
pelos formatadores: títulos `## ANO` e séries `**ANO**` (inclusive período parcial).

**Why:** exigir apenas títulos Markdown `##` bloqueou uma série temporal válida,
mesmo com todos os anos executados e dados retornados.

**How to apply:** valide simultaneamente os anos executados e a presença de um
título de período reconhecido; não acople o recibo a um único estilo Markdown.