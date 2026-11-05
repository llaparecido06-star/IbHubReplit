---
name: Cobertura cadastral e estilos no Varejo
description: Como interpretar dimensões esparsas e classificações agrupadas entre fontes Retail.
---

Região, DOC e uva são classificações declaradas pela fonte, não deduções a partir
de nomes comerciais. Falta de classificação não significa ausência do produto no
mercado. Rankings de classificados não representam automaticamente o mercado todo.

**Why:** As entregas padronizadas contêm muitos valores OUTROS nas dimensões
geográficas. Substituir esses valores por conhecimentos enológicos produziria
um recorte não comprovado pela base.

**How to apply:** Consultar a coluna própria no período selecionado, informar
cobertura parcial e manter desconhecidos fora das entidades reais do ranking.
Nunca substituir região por país ou segmento de preço silenciosamente.

As classificações de espumante não são equivalentes entre consolidado e mensal.
A mensal reúne estilos como BRUT / EXTRA-BRUT e SEC / DEMI-SEC.

**Why:** Uma classificação agrupada não permite identificar a parcela de cada
estilo nem demonstra açúcar ou álcool de cada SKU.

**How to apply:** Preservar os rótulos completos, avisar que grupos não podem
ser separados e não comparar as classificações como se fossem idênticas.

“Zero álcool” e “sem álcool” expressam a mesma restrição analítica quando a fonte declara essa condição. Os arquivos fornecidos usam ZERO ALCOOL na mensal e classificações com cor + SEM ALCOOL no consolidado. A coluna chamada TIPO ESPUMANTE também contém classificações de vinhos; seu nome não autoriza limitar toda consulta sem álcool a espumantes.

**Why:** reutilizar literalmente a classificação mensal no consolidado produziu uma ausência falsa; depois, uma sugestão de semelhantes abandonou o filtro e retomou fabricantes de outra pesquisa.

**How to apply:** confira a classificação física em cada fonte/período, sem inferir álcool por marca, descrição, açúcar ou estilo genérico. Preserve o filtro em edições e resultados vazios; pedir alternativas não autoriza removê-lo silenciosamente nem trocar de dimensão. Não interprete uma classificação agrupada com estilos alcoólicos como prova de que todo o grupo é sem álcool.

Testes de interpretação precisam simular também restrições adicionais indevidas propostas pelo modelo, não somente a presença do filtro solicitado.

**Why:** um entendimento com “sem álcool” correto ainda pode ganhar VINHO OUTROS, BRUT, ESPUMANTE ou Mesa sem pedido. Remover um filtro errado por vez não impede o modelo de substituí-lo por outra combinação indevida; conferir apenas o filtro principal não detecta esse erro.

**How to apply:** confronte o recorte inteiro com a intenção: cor e álcool são dimensões independentes. Rejeite cores inferidas em perguntas novas sem essa restrição, mas preserve cores explicitamente selecionadas ou provenientes de um recorte validado em edições de continuação.

Para intenções simples totalmente reconhecidas, prefira materializar um recorte fechado sem interpretação livre. Só use esse caminho quando a pergunta inteira estiver coberta; qualificadores desconhecidos não podem ser descartados para caber numa intenção conhecida. A validação antes da consulta deve comparar todo o recorte canônico, inclusive a ausência de campos extras, e também proteger confirmações antigas.

Checks legados rejeitados pela validação ainda podem fornecer a pergunta original como contexto para uma nova interpretação, mas nunca autorização ou filtros executáveis.

**Why:** rejeitar um check antigo incorreto pode fazer uma edição curta perder o assunto; reaproveitar seus filtros, por outro lado, perpetua restrições inventadas e blocos nacionais/importados não solicitados.

**How to apply:** reconstrua um novo check somente a partir da pergunta completa reconhecida ou de uma cadeia contínua de edições de álcool comprovada no histórico. Não atravesse outro assunto nem apague qualificadores legítimos. Sem evidência suficiente, peça esclarecimento gratuito; não recupere execução, hash ou carteira do check inválido. A normalização de erros como “ulltimo mes somente sem alcool” exige reconhecer a frase inteira, sem correção indiscriminada de nomes.

“E os fabricantes?” após um ranking de marcas pede apenas uma troca de agrupamento: fonte, período, filtros, métrica e limite continuam os mesmos. O inverso (“E as marcas?”) segue a mesma regra.

**Why:** a releitura livre dessa continuação acrescentou VINHO, Nacional e Vinho Fino a uma pesquisa mensal geral de produtos sem álcool.

**How to apply:** trate a troca curta como edição do recorte validado e exija novo check antes de consultar. Nunca deduza fabricante a partir da marca nem una nomes empresariais sem evidência. NAN e OUTRO FABRICANTE são ausência de identificação, não empresas reais; exclua-os do ranking, informe a cobertura e deixe explícito que os shares dos fabricantes identificados não representam o recorte inteiro quando há lacunas.

Valores de filtros cadastrais explicitamente identificados pelo usuário devem
ser preservados antes da interpretação, inclusive quando parecem erros de
digitação de palavras analíticas.

**Why:** O corretor aproximado do vocabulário analítico pode transformar uma
parte legítima de uma denominação em outra palavra. Isso faz uma combinação
correta de colunas retornar ausência mesmo quando o produto existe.

**How to apply:** Não passar perguntas com campos cadastrais identificados por
correção aproximada indiscriminada. Resolver aliases e ambiguidades com o
catálogo real e confirmação quando necessário, não com distância a palavras
analíticas. Não reescrever nomes persistidos em planos históricos.

Nomes cadastrais sem campo explícito exigem evidência completa da fonte e do
período selecionados. Ambiguidade entre campos pede escolha gratuita; uma
leitura parcial nunca prova que uma interpretação é única. Aliases semânticos
precisam ser revisados e ter o alvo presente no mesmo catálogo.

**Why:** Uma fonte pode cadastrar um nome como região e outra como marca ou
DOC; ignorar uma leitura que falhou converte ambiguidade em falsa certeza.

**How to apply:** Não unir catálogos mensais e históricos. No fallback autorizado
por ausência, resolver o catálogo alternativo separadamente, sem usar sua
classificação para filtrar registros da fonte principal. Preservar a escolha
temporal durante esclarecimentos e não cobrar pela descoberta cadastral.
Heurísticas comerciais legadas não contam como campos explícitos e devem ceder
à escolha cadastral, inclusive quando já expandiram um alias para outro nome.

O usuário chama “vinho de mesa” de categoria. Essa expressão descreve a classificação do vinho; não é uma solicitação para escolher marca, região, DOC ou uva.

**Why:** pedir um desses campos após essa expressão criou um ciclo em que até a correção “Vinho de Mesa é categoria” foi tratada como um nome desconhecido.

**How to apply:** aceite esse vocabulário sem exigir terminologia técnica do usuário e preserve o pedido temporal durante o esclarecimento. Isso não autoriza descartar um nome comercial homônimo que tenha sido pedido explicitamente.
