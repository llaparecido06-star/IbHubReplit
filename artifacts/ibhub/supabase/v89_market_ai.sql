-- v89_market_ai.sql
-- Schema inicial do IA de Mercado: tabelas, índices, RLS

-- ── ai_ia_credits ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ai_ia_credits (
  user_id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  credits_remaining INT NOT NULL DEFAULT 0,
  credits_total     INT NOT NULL DEFAULT 0,
  period_start      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE ai_ia_credits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own ia credits" ON ai_ia_credits;
CREATE POLICY "Users can view own ia credits"
  ON ai_ia_credits FOR SELECT
  USING (auth.uid() = user_id);

-- ── market_ai_sessions ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS market_ai_sessions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  filtros    JSONB NOT NULL DEFAULT '{}',
  title      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_market_ai_sessions_user ON market_ai_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_market_ai_sessions_updated ON market_ai_sessions(updated_at DESC);

ALTER TABLE market_ai_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own sessions" ON market_ai_sessions;
CREATE POLICY "Users can manage own sessions"
  ON market_ai_sessions FOR ALL
  USING (auth.uid() = user_id);

-- ── market_ai_messages ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS market_ai_messages (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES market_ai_sessions(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_market_ai_messages_session ON market_ai_messages(session_id);

ALTER TABLE market_ai_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own session messages" ON market_ai_messages;
CREATE POLICY "Users can read own session messages"
  ON market_ai_messages FOR SELECT
  USING (
    session_id IN (
      SELECT id FROM market_ai_sessions WHERE user_id = auth.uid()
    )
  );

-- ── market_ai_missed_searches ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS market_ai_missed_searches (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id   UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  produto   TEXT,
  pais      TEXT NOT NULL,
  direcao   TEXT NOT NULL,
  periodo   TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE market_ai_missed_searches ENABLE ROW LEVEL SECURITY;
-- No user access — admin only via service_role
