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

## Integridade na exportação de planilhas

A entrega consolidada de 24 meses padronizada com a mensal, enviada em
05/11/2026, foi identificada pelo responsável como SCANTECH.

**Why:** O arquivo não inclui a coluna de origem; a atribuição veio de
confirmação explícita, não de inferência pelos produtos.

**How to apply:** Preserve a proveniência SCANTECH dessa entrega. O responsável
autorizou expressamente substituir 100% do consolidado, incluindo os conjuntos
legados independentemente da origem. Na mensal, autorizou substituir setembro
e adicionar outubro de 2026. Essa autorização não permite misturar os períodos
nem tratar futuras cargas como substituição automática.

Exija códigos de barras exportados como texto com todos os dígitos. Notação
científica com poucos algarismos significativos pode já ter destruído a
identidade no CSV; não reconstrua códigos por marca, descrição ou preenchimento.
Solicite o arquivo original que preserve os dígitos.

**Why:** Uma exportação pode transformar diferentes códigos completos no mesmo
texto abreviado, criando falsos conflitos ou consolidação de produtos diferentes.
A aparência formatada no Excel também não comprova o valor numérico armazenado.

**How to apply:** Antes de preparar uma carga, confira os valores brutos de
garrafas, litros, C9L, preço e faturamento. Divergências não autorizam corrigir
volumes por divisão de faturamento/preço nem escolher fatores de escala.
Peça validação da fonte e das unidades antes de alterar dados ou rankings.