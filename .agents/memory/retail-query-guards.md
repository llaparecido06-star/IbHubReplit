---
name: Retail query guards
description: Protecting exact price-range rankings and suppressing generic brand placeholders in the Retail AI data mode.
---

Retail price ranges must use numeric lower/upper bounds, never only price segments. Generic values such as “Outra Marca”, “Outros”, blanks, and no-data placeholders must be removed before ranking entities.

**Why:** A request can cross segment boundaries (for example, R$50–R$65), and model-generated tool calls may omit an explicit filter. Both conditions otherwise produce a plausible but broader ranking; placeholder values can also be mistaken for real brands.

**How to apply:** Preserve explicit Retail constraints from the user's wording at server-side dispatch, pass numeric bounds to the aggregate RPC, and apply the same exclusions/range logic in any fallback query.