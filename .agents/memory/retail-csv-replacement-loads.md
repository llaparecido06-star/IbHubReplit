---
name: Retail CSV replacement loads
description: Como substituir recortes da tabela Retail sem IDs nulos, perda do recorte anterior ou duplicação parcial.
---

Em cargas de substituição na Retail, atribua IDs explícitos acima do maior ID
existente. A tabela não gera o ID automaticamente.

**Why:** uma inserção sem IDs criou linhas com `id` nulo; como não havia IDs
retornados para o rollback, foi necessário identificar e limpar o lote incompleto.

**How to apply:** salve o recorte atual, valide toda a entrada, insira o novo
recorte em lotes com IDs explícitos e registre cada lote. Só depois de confirmar
todas as inserções remova os IDs antigos exatos. Em falha, apague apenas os IDs
novos já confirmados.