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

Perguntas sobre **o significado** de uma faixa ou letra de segmentação Retail são pedidos de definição, não de novos dados. Explique a faixa por garrafa, que o preço é aquisição pelo varejista (não preço final ao consumidor) e o sentido de preço médio, % valor e % vol sem repetir um ranking nem descontar crédito.

**Why:** Uma pergunta “o que é Seg. C?” disparou outro ranking, com percentuais diferentes do recorte anterior. Reconsultar dados não define o termo e induz o usuário a crer que a letra representa outra métrica ou qualidade.

**How to apply:** Separe perguntas conceituais de pedidos de novos preços ou participações antes de escolher ferramentas e cobrar. Responda no idioma do usuário, sem inventar valores para o recorte anterior.

Não trate a classificação Fino/Mesa como prova suficiente de que um registro é vinho tranquilo. Exclusões declaradas pelo usuário devem ser interpretadas genericamente, sem exceções fixas por marca ou empresa.

**Why:** A auditoria de 2026-10-15 encontrou bebidas não vínicas em respostas pedidas como vinho fino; repetir apenas Fino/Mesa não resolveu a correção solicitada.

**How to apply:** Combine categoria, tipo e descrição disponíveis; respeite exclusões explícitas no mesmo recorte. Uma classificação contraditória da fonte continua sendo um problema de qualidade de dados, não uma justificativa para cadastrar regras por empresa.

No Retail, uma consulta válida sem registros também define o contexto dos acompanhamentos, mas não deve substituir a identidade de um turno pago nem gerar débito.

**Why:** Usar apenas o último plano pago faz “quais os itens?” voltar a um recorte anterior quando a pesquisa mais recente não encontrou dados. A identidade paga precisa permanecer intacta para auditoria e idempotência.

**How to apply:** Preserve o contexto vazio de forma separada da identidade paga e use persistência atômica. Para sessões antigas, recupere restrições explícitas da pergunta anterior somente ao materializar um novo plano; nunca reescreva hashes ou recibos históricos.

Designações como “Gran Reserva” restringem a descrição do produto; não representam
uma faixa de preço Retail. Pedir marcas nesse recorte continua sendo um ranking
de marcas, não uma consulta de preço médio de cada produto.

**Why:** O histórico revelou dois desvios distintos: a presença de uma descrição
mudava a dimensão da resposta e “apenas Chile” removia a designação anterior.
Um país correto não prova que todo o recorte foi preservado.

## Cor física e validação antes da entrega

A cor deve ser obtida de TIPO, não deduzida da descrição ou de um nome
comercial. Os snapshots reais misturam valores prefixados, cores isoladas e
cor com estilo, como “VINHO BRANCO”, “BRANCO” e “BRANCO SECO”.
Não deduza que BORDO/OUTROS são tintos nem confunda espumante branco com vinho
tranquilo. Nomes comerciais contendo uma cor não impõem esse filtro.

**Why:** O filtro textual exato excluía variantes legítimas de uma mesma cor;
confiar apenas na proposta do modelo também permitia perder a cor solicitada.
O usuário exigiu duplo check antes de a IA Retail entregar a resposta.

**How to apply:** Confira o recorte antes de consultar e sua aplicação antes
de entregar, usando validação determinística e filtros físicos por registro.
Preserve os avisos existentes de ausência, conflito de identidade e cobertura
parcial. Essa proteção não modifica a política de cobrança por dados entregues.

## Sidra e filtrado não são espumantes

Trate SIDRA e FILTRADO separadamente de ESPUMANTE, também nos denominadores
e rankings por categoria. Não reclassifique por marca. A descrição e os
campos físicos de classificação podem revelar essas identidades mesmo quando
a categoria original diz ESPUMANTE; preserve os registros e sua proveniência.
“Não filtrado” não identifica a categoria de bebida FILTRADO.

**Why:** O usuário confirmou que sidra e filtrado são produtos diferentes de
espumante. A inspeção somente leitura confirmou descrições de FILTRADO sob
ESPUMANTE na base mensal e sob VINHO no consolidado.

**How to apply:** Faça a separação na consulta, antes de agregar, sem corrigir
a fonte. Consultas específicas dessas bebidas não podem depender apenas de
igualdade com a categoria original. Evidências conflitantes não permitem
escolher silenciosamente uma das identidades.


**How to apply:** Mantenha separadas dimensão, descrição e faixa de preço nos
novos pedidos e acompanhamentos. Na auditoria, não elimine um alerta real de
descrição ou dimensão ao corrigir um falso alerta de país.