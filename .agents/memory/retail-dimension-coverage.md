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
