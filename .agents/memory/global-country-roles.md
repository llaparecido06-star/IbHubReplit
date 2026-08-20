---
name: Global country roles
description: Semantic distinction between the two country dimensions in Global market analysis.
---

In the Global market base, `pais_base` is the importing market and
`pais_origem` is the exporting/origin country. A ranking of who imports the
most must rank `pais_base`; a ranking of who exports or supplies the most must
rank `pais_origem`.

**Why:** Treating the dimensions as interchangeable makes an importer question
return exporting countries, which is a plausible-looking but semantically wrong
answer.

**How to apply:** Make the requested ranking dimension explicit in prompts and
tool arguments. When a model omits it, infer `pais_base` from importer wording
and `pais_origem` from exporter/origin wording. A country-base can filter an
origin ranking for one market; it is not itself an origin.