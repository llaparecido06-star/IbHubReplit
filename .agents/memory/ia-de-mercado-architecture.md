---
name: IA de Mercado — Architecture
description: Key architecture decisions for the IA de Mercado feature (Task #180)
---

## Credit pool
- Separate pool: `ai_ia_credits` table, `market_ia` credit_type in `ai_credit_usage_log`
- Functions in `creditUtils.ts`: `getOrCreateIaCredits`, `consumeIaCredit`, `addOneTimeIaCredits`, `applyPlanChangeToIaCredits`
- Entirely separate from `ai_search_credits` (search) and `bi_reveal_credits` (reveal)

## API routes (all in `/market-ai/...`)
- Router file: `artifacts/api-server/src/routes/marketAi.ts`
- Lib helper: `artifacts/api-server/src/lib/marketAiRouter.ts`
- All endpoints require auth — no whitelist exception in `app.ts` needed
- `resolveUserIdOptional` (not `resolveUserId`) used throughout because endpoints handle 401 manually

## OpenAI tool_calls TypeScript fix
- `tc.function.name` / `tc.function.arguments` fails under strict TS because union type includes custom tool calls
- Fix: `const fn = (tc as any).function; fn.name; fn.arguments`

## Mobile tab position
- Tab name: `market-ai` in `app/(tabs)/market-ai.tsx`
- Position: 3rd of 5 (center), between `network` and `messages`
- Styling: gold icon/label, always gold regardless of focus state

## Mobile navigation
- History screen pushes `/(tabs)/market-ai` with `session_id` param (not `/market-ai`)
- Main screen reads `useLocalSearchParams<{ session_id?: string }>()`

## Web route
- `/app/mercado-ia` → `MercadoIAPage` component
- Left panel: wizard config + session history list
- Center: full-height chat with input at bottom

## SQL migrations
- v89: `ai_ia_credits`, `market_ai_sessions`, `market_ai_messages`, `market_ai_missed_searches` + RLS
- v90: adds `market_ia` to `ai_credit_usage_log` credit_type constraint
- v91: adds `ia_credits` column to `credit_packages`
- v142: 5 IA packages (ia_20…ia_200), referral trigger granting 5 IA credits

**Why:** User confirmed tables already exist in both dev and prod; migrations are documentation/idempotency only.
