---
name: Brasil Importação producer and label classification
description: Defines how brand, label, and producer wording maps to confidential commercial dimensions.
---

In Brasil Importação, user requests for “marca” or “marcas” use the logical `rotulo` concept (MARCA COMPLETA). Only explicit producer-company terms such as produtor, fabricante, vinícola, bodega, winery, fornecedor, or exportador use the logical `produtor` concept (MARCA RELATORIO).

**Why:** The product decision is that brands must be treated as labels. Treating “Ranking de Marcas” as producer returned company-group rankings instead of the products the user intended.

**How to apply:** Enforce this distinction in natural-language interpretation, guided-search wording, intent normalization, physical query routing, confirmations, result headings, and regression tests. Never infer producer solely from the word “marca”.