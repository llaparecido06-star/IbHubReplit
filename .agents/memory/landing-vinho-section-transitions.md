---
name: Transições da landing de vinho
description: Limitação visual e abordagem aprovada para misturar fundos entre seções.
---

Não use faixas pretas, blur global, `backdrop-blur` ou máscara aplicada à seção inteira para esconder encontros entre imagens panorâmicas. Essas técnicas criam bandas visíveis ou atingem títulos.

**Why:** múltiplas tentativas de transição genérica entre os fundos das seções 1 e 2 produziram linha rígida, faixa preta ou conteúdo borrado.

**How to apply:** trate cada encontro separadamente. Estenda somente a camada de fundo da próxima seção sobre a anterior e aplique a máscara nessa camada, nunca na seção inteira. Agrupe os degradês junto ao fundo e mantenha todo conteúdo em uma camada `z-10`.