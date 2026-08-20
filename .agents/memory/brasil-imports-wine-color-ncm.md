---
name: Brasil Importação: cor de vinho e NCM
description: Distinção semântica entre a cor no campo tipo e a categoria NCM nas consultas de Importação Brasil.
---

Para Brasil Importação, expressões naturais como “vinho branco”, “vinhos tintos” e “vinho rosé” devem usar somente `BRANCO`, `TINTO` ou `ROSE` como valor de tipo. “VINHOS” não é parte do valor de tipo: ele pertence à categoria NCM, que também contém categorias como espumantes. “Champagne”, “champanhe”, “champanha” e suas formas plurais, além de “espumantes”, são sempre filtros de NCM (`CHAMPANHA` e `ESPUMANTES`), nunca valores de tipo.

**Why:** Passar “VINHO BRANCO” literalmente ao filtro de tipo não encontra os dados físicos e mistura duas dimensões diferentes.

**How to apply:** Normalize a expressão de cor antes de validar ou executar filtros de tipo; se uma cor vier incorretamente como segmento, mova-a para tipo. Mantenha NCM como uma dimensão própria quando a pergunta mencionar a categoria do produto.