---
name: Respostas ancoradas da IA de Mercado
description: Regra de integridade para impedir que síntese livre altere entidades, números ou o estado de uma consulta.
---

Toda resposta sobre dados de mercado deve começar com uma consulta real à base. Depois que uma ferramenta consulta os dados, a resposta visível deve ser composta somente pelo resultado formatado deterministicamente no servidor. Texto livre do modelo pode orientar chamadas adicionais, mas não pode substituir, resumir ou reinterpretar o resultado final.

**Why:** instruções de prompt não impedem o modelo de acrescentar entidades, alterar percentuais ou afirmar “sem dados” depois de uma consulta não vazia. Validar prosa arbitrária também é menos confiável do que não permitir que ela seja a fonte da resposta.

**How to apply:** exija uma ferramenta de banco na primeira rodada; se ela não responder, retorne uma limitação sem nomes ou números. Mantenha nomes e métricas no formatador do servidor, explicite o denominador de todo share e diferencie “entidade fora do top-N” de ausência real de registros. Para preservar outros idiomas, localize os formatadores deterministicamente; não reintroduza síntese livre sobre resultados.

Perguntas de vínculo (origem, produtor, rótulo e distribuidor) devem ser transformadas em um ranking da entidade-alvo filtrado pela entidade-fonte. Se houver mais de uma fonte herdada possível, não escolher pela ordem dos filtros; esclarecer. Um país citado dentro do nome de uma entidade não pode virar também filtro geográfico.

**Why:** o modelo já confundiu nomes de rótulos com países e reutilizou vínculos de outro contexto, produzindo origens e distribuidores sem sustentação nos registros físicos.

**How to apply:** extraia papéis de origem e destino antes de anexar filtros de geografia, preserve períodos explicitamente pedidos e deixe o agregado da base revelar todos os vínculos encontrados, inclusive conflitos.