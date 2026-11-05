---
name: Brasil Importação wine geography
description: Maps named wine places to the physical region or subregion columns in Brasil Importação.
---

When a named wine place is used as a Brasil Importação filter, use the physical column that contains that place. Ribera del Duero is stored as `REGIAO = RIBERA DEL DUERO` with Spain as country of origin. Provence is stored only as `REGIAO = PROVENCE`; its rows have no usable DOC, so never invent or offer Côtes de Provence, Coteaux d’Aix-en-Provence, Coteaux Varois-en-Provence, or AOP/IGP splits.

**Why:** Treating a region as a subregion produces an empty result even when matching records exist.

**How to apply:** Validate a newly recognized wine place against the live data before adding a deterministic intent mapping. Preserve existing DOC mappings such as Chablis and Brunello, and keep the ranking dimension limited to what the user requested. If a requested subdivision is absent, explain the source limitation and offer the broader physical region instead.

When a place can reasonably refer to either physical axis, ask the user to choose **Região** or **DOC** with structured, session-bound options before querying.

**Why:** automatic precedence and free-text “sim/não” clarifications can silently select the wrong source column or loop without resolving the original ranking.

**How to apply:** do not spend a credit for this clarification; persist the original question plus the two validated options, then rerun that original intent with the selected axis as a filter. If the user already named Região or DOC, honor the explicit wording without asking again.

For rankings filtered by DOC and for temporal series grouped by DOC, enforce the physical source column before aggregation instead of trusting an older deployed aggregate RPC to understand the logical `doc` dimension.

**Why:** a stale RPC can silently ignore `doc` while returning a valid-looking country-wide ranking, even though the validated scope claims the DOC was applied.

**How to apply:** keep DOC-filtered rankings and DOC-grouped yearly/YTD series on a source-row path (including all companion filters such as country and distributor), then calculate shares and weighted FOB/C9L prices only from those matching rows.

Uma expressão como “REGIÃO DE BORDEAUX” não é um produtor inferido. Diferencie
essa expressão de empresas que realmente contêm um nome geográfico; use o
catálogo e o papel explicitamente pedido, sem exceções por empresa.

**Why:** A confirmação histórica apresentou a região como produtor. Corrigir
apenas o plano não bastava: as restrições protegidas podiam recolocar o mesmo
filtro errado. Além disso, um ranking comercial por volume dentro de uma região
podia ser desviado para totais anuais confidenciais depois da confirmação.

**How to apply:** Classifique também as restrições antes de protegê-las e
verifique confirmação, revisões e despacho juntos. Um lugar no nome de uma
empresa não prova um filtro geográfico; uma região no recorte não muda a
dimensão solicitada nem transforma participação em volume absoluto.

País de origem e distribuidor são recortes independentes e devem ser combinados,
não alternativas. Um país sem papel empresarial explícito não vira produtor
inferido em construções como “rótulos da França importados pela empresa”.

**Why:** Além de confundir o recorte com o alvo do ranking, um corretor de
vocabulário pode transformar o particípio “importados” no papel “importador”,
alterando o significado de uma pergunta comercial válida antes da interpretação.

**How to apply:** Preserve a sintaxe e os nomes comerciais ao normalizar a
pergunta; normalize aliases geográficos sem reclassificá-los como empresas.
Nos testes, confira os filtros juntos na confirmação e na consulta executada,
inclusive o caminho físico de DOC. Um atributo indisponível para a origem
selecionada deve gerar esclarecimento gratuito, nunca ser descartado para
entregar um ranking mais amplo.