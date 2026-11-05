---
name: Brasil Importação: cor de vinho e NCM
description: Distinção semântica entre a cor no campo tipo e a categoria NCM nas consultas de Importação Brasil.
---

Para Brasil Importação, `BRANCO`, `TINTO` ou `ROSE` são sempre os valores físicos de tipo; nunca use um literal como “VINHO BRANCO” nesse campo. Quando o usuário menciona explicitamente “vinhos” junto da cor, como “vinhos tintos”, aplique os dois critérios: `descricao_ncm = VINHOS` e o respectivo tipo. Uma cor isolada usa somente tipo. “Champagne”, “champanhe”, “champanha” e suas formas plurais, além de “espumantes”, são sempre filtros de NCM (`CHAMPANHA` e `ESPUMANTES`), nunca valores de tipo. `tipo_espumantes` é reservado para estilos como BRUT, EXTRA-BRUT e MOSCATEL, mesmo se o modelo os devolver inicialmente no campo genérico de tipo.

**Why:** Passar “VINHO BRANCO” literalmente ao filtro de tipo não encontra os dados físicos e mistura duas dimensões diferentes.

**How to apply:** Normalize a expressão de cor antes de validar ou executar filtros de tipo; se vier como segmento ou `tipo_espumantes`, mova-a para tipo. Ao trocar VINHOS por ESPUMANTES em follow-up, substitua apenas a categoria NCM e preserve a cor; elimine categorias herdadas conflitantes. Mantenha NCM como dimensão própria.

Pedidos simples como “principais vinhos brancos” pedem rótulos dentro do recorte de cor, não um ranking da própria cor.

**Why:** interpretar a cor simultaneamente como dimensão ranqueada e filtro gera uma recusa circular em vez de responder à pergunta do usuário.

**How to apply:** para o pedido genérico e sem outros critérios, ranqueie rótulos com categoria e cor. Uma dimensão explicitamente solicitada, nomes comerciais, geografia ou outros critérios continuam exigindo a interpretação completa; não adivinhe nem descarte essas restrições.