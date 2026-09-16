---
name: Retail query guards
description: Protecting exact price-range rankings and suppressing generic brand placeholders in the Retail AI data mode.
---

Retail price ranges must use numeric lower/upper bounds, never only price segments. Generic values such as “Outra Marca”, “Outros”, blanks, and no-data placeholders must be removed before ranking entities.

Rankings Retail de rótulos/produtos usam faturamento como ordenação padrão.
Volume só substitui esse padrão quando o usuário pede explicitamente volume,
garrafas, unidades ou quantidade. Continuações como “E em faturamento?” devem
sobrescrever qualquer ordenação por volume herdada.

Pedidos genéricos como “quais vinhos mais vendidos da Argentina?” também são
rankings válidos de produtos/rótulos. A ausência da palavra “rótulo”, “SKU” ou
“produto” não justifica bloquear a consulta.

A direct request for the average price of a named brand must not be resolved
from a generic top-N ranking. It needs a brand-filtered product query and a
bottle-weighted average.

**Why:** A request can cross segment boundaries (for example, R$50–R$65), and model-generated tool calls may omit an explicit filter. Both conditions otherwise produce a plausible but broader ranking; placeholder values can also be mistaken for real brands.

**Why:** “Mais vendidos” é ambíguo; o produto definiu faturamento como leitura
padrão. Sem uma regra determinística, a mesma pergunta alternava entre marcas,
volume por EAN e faturamento sem alterar a consulta do usuário.

**Why:** Um bloqueio antigo rejeitava “vinhos mais vendidos”, embora a mesma
base, ferramenta e política já permitissem rankings de rótulos por participação.
Uma reformulação mínima da pergunta então retornava o ranking, criando uma
contradição visível para o usuário.

Generic ranking RPCs can omit a valid brand simply because it falls outside
their returned top-N, which makes the assistant falsely say its price is
unavailable.

Country constraints written as adjectives (for example, “vinhos italianos”)
must also be recovered from the user’s wording when a model-generated tool call
omits them. The Retail source stores its country labels without accents, so the
canonical user-facing country must be converted to the source spelling before
the query.

**Why:** PostgreSQL `ILIKE` is case-insensitive but not accent-insensitive.
Normalizing `ITALIA` to `ITÁLIA`, or dropping “italianos” from the tool call,
silently turns a valid country ranking into an empty or overly broad result.

**How to apply:** Preserve explicit Retail constraints from the user's wording at server-side dispatch, including adjectival country names; normalize countries to the Retail source spelling; pass numeric bounds to the aggregate RPC; and apply the same exclusions/range logic in any fallback query. For a named brand's price, filter Retail products by brand and calculate the bottle-weighted average directly. Para rótulos/EANs, consolide repetições antes de ordenar; aceite “vinhos mais vendidos” como ranking por faturamento, use volume somente sob pedido explícito e nunca exponha valores absolutos.