---
name: IA de Mercado — intenção filtrada e follow-ups
description: Regras duráveis para impedir que rankings e follow-ups descartem filtros silenciosamente.
---

## Regra

O servidor é a fonte de verdade para a intenção de rankings. Depois que um recorte é validado, ele deve ser persistido como estado estruturado da sessão e herdado por padrão em todo ranking seguinte. Omitir um filtro na saída do modelo nunca significa removê-lo.

Somente linguagem explícita do usuário para iniciar uma nova consulta, limpar filtros, limpar período ou remover uma dimensão pode reduzir o recorte anterior. Perguntas curtas de continuação, inclusive apenas um novo ano, devem reutilizar dimensão, filtros e demais parâmetros já validados.

Dimensões e filtros aceitos precisam existir no mapa físico da RPC executada. Se uma dimensão, filtro ou período não puder ser aplicado, a consulta não deve rodar: o servidor pede esclarecimento em vez de devolver um ranking mais amplo.

Pedidos que resultam apenas em esclarecimento devem retornar antes do bloqueio de saldo e não consumir crédito.

**Why:** O modelo pode omitir filtros em follow-ups e RPCs genéricas podem ignorar chaves desconhecidas. Ambos os casos já produziram rankings gerais com aparência válida, embora o usuário tivesse pedido um recorte combinado.

**How to apply:** Qualquer nova base, dimensão ou fluxo de ranking deve validar seu contrato contra a RPC real, rejeitar chaves não mapeadas e manter o merge de sessão server-side. Não mova o gate de créditos para antes do retorno de esclarecimento.