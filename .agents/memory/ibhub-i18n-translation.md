---
name: ibhub mobile i18n translation workflow
description: How the mobile app's translations are structured and how to (re)generate a language.
---

# ibhub mobile i18n

The Expo app (`artifacts/ibhub`) uses `react-i18next`; config at `i18n/index.ts`
registers 5 locales and a language switcher already exists in `app/settings.tsx`
(`LANGUAGES` list). `fallbackLng` is `pt-BR`, so any MISSING key silently renders in
Portuguese — an untranslated locale looks "mostly Portuguese", not broken.

- **`pt-BR.ts` is the master** (~2639 string leaves). Plain data object (no types /
  `as const` / arrays / functions), only `{{...}}` interpolation placeholders.
- **`es.ts` was complete** (hand-done, in sync with master as of last regeneration).
- **`en.ts` / `fr.ts` / `it.ts` were AI-generated** from `pt-BR.ts`.

Any of these can drift if `pt-BR.ts` gains new keys without regenerating — the new
keys then render in Portuguese via fallback. To detect drift, diff each locale's key
set against `pt-BR.ts`.

**To (re)generate a locale:** extract the master object (read the file, slice from
first `{` to last `}`, `new Function("return (" + body + ")")()`), collect string
leaves in `Object.keys` order, translate values via the Replit OpenAI proxy in
batches (preserve `{{...}}` placeholders exactly — validate token parity per string),
then rebuild by cloning the master structure and swapping leaves in the same
traversal order, and serialize back to `const <code> = {...};\nexport default <code>;`.
Run it as a Node script via bash (sandbox can't read the API key — see
sandbox-hides-secret-values.md).

The web app also has an i18n layer. Any Market AI base-introduction request must
send the active app locale explicitly. Do not let the server infer an intro's
language from previous chat history when the client already knows the current
locale.

**Why:** A Portuguese web session once opened with a Spanish base introduction
because the web request omitted `lang` and history detection selected Spanish.

**How to apply:** Keep the intro request language aligned with the same client
locale used for chat messages. History detection is only a fallback for clients
that genuinely cannot supply a locale.
