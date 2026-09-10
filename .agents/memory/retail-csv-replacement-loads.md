---
name: Retail CSV replacement loads
description: Como substituir recortes da tabela Retail sem IDs nulos, perda do recorte anterior ou duplicação parcial.
---

Em cargas de substituição na Retail, atribua IDs explícitos acima do maior ID
existente. A tabela não gera o ID automaticamente.

Mesmo em colunas físicas de texto, normalize métricas brasileiras para formato
decimal não ambíguo antes da carga. Um inteiro como `366.934` pode ser lido pelo
aplicativo como `366,934`, porque a ausência de vírgula deixa o ponto parecer
separador decimal. Grave `366934` (ou outro formato canônico aceito), não o
inteiro com agrupamento de milhares.

**Why:** uma inserção sem IDs criou linhas com `id` nulo; como não havia IDs
retornados para o rollback, foi necessário identificar e limpar o lote incompleto.
Além disso, milhares com ponto inverteram o ranking de volume ao fazer grandes
quantidades parecerem valores menores que mil.

**How to apply:** salve o recorte atual, valide toda a entrada, insira o novo
recorte em lotes com IDs explícitos e registre cada lote. Só depois de confirmar
todas as inserções remova os IDs antigos exatos. Em falha, apague apenas os IDs
novos já confirmados. Compare os principais rankings da tabela carregada com os
mesmos agrupamentos calculados diretamente do arquivo de origem.