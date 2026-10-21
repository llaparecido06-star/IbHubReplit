# Retail — diagnóstico de identidade dos produtos

> Atualização de 21/10/2026: este diagnóstico descreve a recusa original. O
> [contrato atual de consultas de produtos](retail-product-query-contract.md)
> isola a validação por fonte e preserva os conjuntos disponíveis. Por decisão
> explícita do responsável, a apresentação usa ranking único por faturamento ou
> volume, mantendo registros separados e sem somar métricas entre fontes.

## Escopo e evidências

Diagnóstico do código de consulta/consolidação e reprodução com fixtures
sintéticas. A revisão informada pelo responsável encontrou descrições vazias e
EAN associado a marcas diferentes.

Este documento **não é um novo censo da tabela Supabase**. Não informa quantidades
ou percentuais atuais de registros afetados, nem conclui qual marca ou descrição
está correta. Não contém dados pessoais ou identificadores de contas.

## Causas reproduzidas

1. A consolidação usava somente EAN como chave, sem comparar marca, fabricante,
   embalagem, país, categoria ou tipo. Uma colisão podia somar métricas de
   identidades incompatíveis e manter os metadados de uma das linhas.
2. A seleção de uma descrição usava presença/truthiness, não validade: espaços
   em branco podiam ser considerados descrição. Quando todas as linhas estavam
   sem descrição, o resultado podia apresentar um rótulo vazio.
3. Filtros iniciais por marca, descrição, embalagem ou preço podiam ocultar uma
   observação conflitante antes da consolidação.
4. A busca de evidência por EAN usada no preço médio de um produto não paginava
   explicitamente os resultados. Uma resposta truncada não comprova integridade.
5. A consolidação não era aplicada uniformemente a listagens ordenadas por
   preço, permitindo repetir o mesmo produto em vez de exibir sua média.

## Tratamento explícito nas consultas de produtos

| Situação | Classificação | Tratamento |
| --- | --- | --- |
| Mesmo EAN, identidade compatível, preços/quantidades/faixas diferentes | Observações compatíveis, possivelmente snapshots | Consolidar usando a regra de média já existente; preço/faixa diferentes não provam conflito de produto. |
| Descrição ausente em uma observação, mas presente em outra do mesmo EAN sem contradições de identidade | Metadado incompleto recuperável na leitura | Reutilizar apenas a descrição efetivamente existente naquele EAN, sem gravá-la na fonte. |
| Todas as descrições daquele EAN estão vazias ou são marcadores de ausência | Produto sem identificação suficiente | Recusar o resultado com motivo explícito; não inventar nome a partir da marca ou de outro EAN. |
| Mesmo EAN com marcas, fabricantes, países, embalagens ou classificações incompatíveis | Conflito de identidade | Não escolher uma linha como correta nem somar os produtos; pedir validação da fonte. |
| Identidade comercial igual, mas descrições não equivalentes | Ambiguidade de descrição | Não afirmar que são produtos distintos nem assumir que são aliases; suspender a consolidação até validação. |
| EAN ausente/inválido | Identificação insuficiente | Informar a limitação, sem inventar código ou descartar a linha silenciosamente. |
| Evidência incompleta, indisponível ou acima do limite seguro | Validação inconclusiva | Recusar a consulta; ausência de evidência não significa compatibilidade. |

Antes da validação, a aplicação busca as observações completas dos EANs
candidatos, sem os filtros que poderiam esconder o conflito. A busca usa lotes,
paginação estável e limite de segurança. Depois da validação, os filtros
solicitados são reaplicados às observações, antes da média e da ordenação.

Diferenças apenas de caixa, acento, pontuação e formatação equivalente de tamanho
não são, isoladamente, prova de outro produto. Não há aliases por empresa nem
correção aproximada de nomes.

Se um candidato não puder ser identificado com segurança, a consulta é recusada
por inteiro, em vez de apresentar um ranking parcial como se estivesse completo.
Isso evita eliminar silenciosamente um possível integrante do top-N.

## O que não foi feito

- Nenhuma atualização, exclusão ou correção de dados na fonte.
- Nenhuma mudança em contas, históricos, recibos antigos ou saldos reais.
- Nenhuma compra, pesquisa paga real ou alteração da regra de cobrança.
- Nenhuma conclusão sobre qual observação conflitante é a verdadeira.
- Nenhuma migração ou combinação da base consolidada com bases mensais.

O aviso de qualidade segue o caminho existente de falha sem entrega de dados.
Os testes verificam ausência de commit de crédito nesses casos; uma resposta
válida continua seguindo a política vigente.

## Limites e próximos passos que dependem de autorização

Os bloqueios cobrem consolidação/listagem de rótulos e preço médio de produto.
Não constituem saneamento global da fonte nem certificação de todos os rankings
agregados de marcas/categorias, que não usam a mesma consolidação por EAN.

Identidade compatível não prova que períodos são distintos ou que uma importação
não foi duplicada. Como a base mãe é consolidada de 24 meses, ela não pode ser
somada às futuras observações mensais supondo períodos independentes. Validar
competência, origem, lote e cobertura exige metadados da fonte e decisão própria.

Antes de corrigir registros, recomenda-se um inventário somente leitura por EAN
com os campos divergentes e a origem/período de cada observação, seguido da
validação pelo responsável pela fonte. Nenhum conflito deve ser resolvido
automaticamente escolhendo a primeira linha, a descrição mais longa ou a marca
mais frequente.
