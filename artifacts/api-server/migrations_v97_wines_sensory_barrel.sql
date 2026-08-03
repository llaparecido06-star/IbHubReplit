-- v97: Structured sensory evaluation fields + barrel aging detail
-- Sensory fields go on wine_reviews (each evaluator's perception).
-- Barrel fields go on wines (objective vinification fact).

-- ── wine_reviews: sensory parameters ─────────────────────────────────────────
ALTER TABLE wine_reviews ADD COLUMN IF NOT EXISTS corpo             TEXT;  -- Leve | Médio | Encorpado
ALTER TABLE wine_reviews ADD COLUMN IF NOT EXISTS acidez            TEXT;  -- Baixa | Média | Alta
ALTER TABLE wine_reviews ADD COLUMN IF NOT EXISTS taninos           TEXT;  -- Baixo | Médio | Alto  (tintos/laranja)
ALTER TABLE wine_reviews ADD COLUMN IF NOT EXISTS potencial_evolucao TEXT; -- Pronto para beber | No pico | Pode evoluir | Em declínio

-- ── wines: structured barrel aging ───────────────────────────────────────────
ALTER TABLE wines ADD COLUMN IF NOT EXISTS barrica       BOOLEAN DEFAULT false;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS barrica_meses INTEGER;
ALTER TABLE wines ADD COLUMN IF NOT EXISTS barrica_tipo  TEXT;  -- Carvalho Francês | Carvalho Americano | Misto | Inox | Acácia
