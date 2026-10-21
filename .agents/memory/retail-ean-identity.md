---
name: Identidade Retail e conflitos de EAN
description: Tratamento conservador de descrições ausentes e identidade comercial conflitante, sem saneamento automático da fonte.
---

EAN sozinho não prova que observações Retail pertencem ao mesmo produto.
O responsável informou que a revisão da fonte encontrou descrições vazias e EAN
reutilizado com marcas diferentes.

**Why:** Escolher a primeira linha ou a descrição mais completa pode dar a um
produto o preço e as quantidades de outro. Um filtro por marca pode esconder a
contradição e fazê-la parecer resolvida. Não há autorização para decidir qual
observação da fonte é a verdadeira ou corrigir/excluir registros automaticamente.

**How to apply:** Para consolidar produtos, verifique a evidência completa do EAN,
inclusive observações que não passaram pelo filtro inicial. Reaproveite uma
descrição existente apenas dentro de identidade compatível daquele EAN; nunca
invente nome nem copie de outro código. Descrições divergentes são ambiguidade,
não prova automática de outro produto nem de alias válido. Se houver conflito ou
falta de identificação, prefira recusa explícita a um ranking parcial silencioso.
Diferenças de preço não são, sozinhas, conflito de identidade. Compatibilidade
comercial não prova que períodos sejam disjuntos: validar snapshots temporais é
uma questão separada, especialmente com a base mãe consolidada de 24 meses.

## Semântica das fontes e unidade comercial

Em 21/10/2026, o usuário confirmou: “Ranking único por faturamento ou volume,
mantendo registros separados”. Fonte é somente proveniência para validação
interna, nunca o critério de classificação ou motivo para apresentar dois
rankings.

**Why:** A proposta de dois conjuntos com rankings e Top N separados não
correspondia ao resultado desejado pelo usuário. Separar a validação é
necessário para evitar conflitos cruzados, mas não exige separar a ordenação.

**How to apply:** Ordene os registros válidos em uma única lista por faturamento
ou volume solicitado, com um único Top N final. Mantenha cada cadastro separado;
nunca some, deduplique ou faça média entre fontes pelo mesmo EAN. Não exponha
fornecedores; avisos de cobertura podem usar rótulos neutros estáveis.

A leitura direta da fonte em 2026-10-19 confirmou diferenças de semântica entre
SCANTECH e VAREJO: `NAC / IMP` mistura nacional/importado e continente; `TIPO`
mistura cor/estilo e unidade/pack; `FABRICANTE` pode representar papéis comerciais
diferentes. Uma divergência literal nesses campos não prova produtos diferentes.
Há também códigos de 14 dígitos com dígito verificador consistente: são candidatos
a GTIN-14 de embalagem, não códigos automaticamente inválidos.

**Why:** O controle conservador evita mistura indevida, mas sem contrato por fonte
pode bloquear muitos produtos compatíveis. Caixa versus garrafa altera a unidade
de preço e volume; cortar dígitos ou equiparar nomes silenciosamente é inseguro.

**How to apply:** Distinguir conflito confirmado no cadastro de identidade real
ainda não resolvida. Validar normalização por fonte e unidade comercial antes de
afrouxar recusas; não promover GTIN-14 a EAN de garrafa nem tratar dígito verificador
como certificação GS1. A compatibilidade atual não substitui proveniência temporal.
