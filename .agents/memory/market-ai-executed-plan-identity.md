---
name: Identidade do plano executado
description: Regra para manter intenção explícita, execução e continuidade da IA de Mercado semanticamente idênticas.
---

Toda restrição explícita da mensagem atual deve substituir a restrição anterior da mesma dimensão. Dimensões, filtros alternativos, período, métrica e Top N precisam ser materializados em um único plano antes da consulta; execução, recibos, sugestões e persistência usam esse mesmo plano.

**Why:** Mesclar intenção de modelo com histórico em etapas diferentes permitiu respostas corretas na aparência, mas com filtros herdados, dimensões descartadas ou período persistido diferente do executado. Nomes comerciais também podem conter palavras que parecem filtros; listas de entidades precisam manter semântica OR.

**How to apply:** Extraia restrições fora dos nomes comerciais, diferencie dimensão de saída de entidade usada como filtro, represente listas como alternativas e peça confirmação gratuita se qualquer requisito explícito precisar ser restaurado. Não consulte nem cobre enquanto o plano validado divergir da mensagem atual.