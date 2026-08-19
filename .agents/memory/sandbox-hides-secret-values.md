---
name: code_execution sandbox hides secret VALUES
description: Why authed API calls fail in the JS code_execution sandbox, and the bash-script workaround.
---

# code_execution sandbox does not expose secret values

The JS `code_execution` (notebook) sandbox intentionally withholds raw secret
values. `process.env` is `undefined` there, and `viewEnvVars()` returns only
presence info (`{envVars, secrets, runtimeManaged}`) where each secret maps to a
boolean/descriptor — NOT the actual string. So any sandbox code that needs a real
API key/token (LLM proxy, DB creds, etc.) will fail (e.g. `fetch` gets a URL/key of
`true`).

**Why:** security boundary — the sandbox never hands the agent plaintext secrets.

**How to apply:** for programmatic work that needs a secret, write a one-off Node
script and run it via the **bash tool**, where `process.env` DOES contain the real
values. Confirm presence first without printing values:
`node -e "console.log(!!process.env.NAME)"`. Never `console.log`/`printenv` a value.

**This repo's OpenAI access:** chat requests use the Replit AI proxy through
`AI_INTEGRATIONS_OPENAI_BASE_URL` + `AI_INTEGRATIONS_OPENAI_API_KEY`. The proxy
does not support the embeddings API. Market AI document indexing and semantic
search therefore use the direct `OPENAI_API_KEY` connection, which has been
verified from the API environment.

**How to apply:** Keep chat clients on the Replit proxy. Route only embeddings
through the direct OpenAI client; never send embeddings requests to the proxy.
