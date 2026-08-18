# IA de Mercado — Observabilidade, Custos e Diagnóstico

> Onde olhar quando "a IA respondeu errado", quanto isso custa, e o que ainda não é medido.

## 1. O que já existe (fontes de sinal)

| Fonte | O que registra | Onde |
|---|---|---|
| `market_ai_sessions` / `market_ai_messages` | Toda conversa e toda mensagem (pergunta + resposta) | Tabelas Supabase (RLS: usuário vê só as suas; service_role vê tudo) |
| `market_ai_missed_searches` | Perguntas que a IA não conseguiu atender (Guarda 2) — **ouro para roadmap de bases** | Tabela Supabase (leitura só via service_role/admin) |
| `ai_credit_usage_log` | Cada débito de crédito (`credit_type: "market_ia"`, 1 por resposta válida) — proxy direto de volume de uso | Tabela Supabase |
| Logs do workflow API Server | Erros de RPC, exceções do pipeline, status HTTP | Console do workflow `artifacts/api-server` (dev) / logs do deployment (produção) |
| HTTP 402 | Usuários batendo no teto de créditos | Visível nos logs do servidor |

> Lembre-se: como o chat só cobra em resposta válida, `ai_credit_usage_log` conta **respostas processadas**, não tentativas. Saudações, bloqueios e "não encontrei dados" não aparecem lá.

## 2. Roteiro de diagnóstico: "a IA respondeu errado"

1. **Localizar a conversa**: buscar em `market_ai_messages` pela `session_id` (via admin/service_role) e ler pergunta + resposta exatas.
2. **Classificar o erro**:
   - **Números errados** → provável RPC/cast. Rodar a RPC manualmente no SQL Editor com os mesmos parâmetros e comparar. Checar migration pendente no ambiente (`ia-de-mercado-migrations.md` §4). Atenção ao cast de mês por letra (`_mkt_mes`/`_mg_mes`) e ao cast numérico tolerante (`_mkt_num`/`_mg_num`).
   - **Dimensão/ferramenta errada** → prompt. Conferir a regra em `ia-de-mercado-logica-de-resposta.md` e o doc da base em `docs/bases/`.
   - **Idioma errado** → o padrão é português; a IA só muda se a última pergunta estiver claramente em outro idioma. Se a resposta veio em idioma inesperado, revisar a detecção de idioma da pergunta.
   - **"function does not exist" nos logs** → migration não aplicada naquele ambiente.
   - **Resposta vazia/dado sumido** → verificar carga do período (`ia-de-mercado-operacao-de-dados.md` §3) e a armadilha do cast numérico (`NULLIF`/lixo → 0).
3. **Reproduzir** com a mesma pergunta numa conta de teste antes e depois de qualquer correção (roteiro de `ia-de-mercado-qa-regressao.md`).

## 3. Custos de IA (OpenAI)

- As chamadas usam o proxy Replit AI Integrations (`AI_INTEGRATIONS_OPENAI_*`) — o custo aparece na fatura Replit.
- **Não há hoje registro de tokens por conversa** no banco. O melhor proxy é `ai_credit_usage_log` (nº de respostas) × custo médio estimado.
- Perguntas que disparam relatórios (5+ chamadas de ferramenta) custam várias vezes mais tokens que perguntas simples — o crédito cobrado do usuário é o mesmo (1). Vale monitorar a proporção.
- A tradução da intro também consome tokens (gpt-4o-mini), mas com cache de 24 h e chaves limitadas (nº de bases × 4 idiomas), o custo é contido.

## 4. Métricas que valem acompanhamento periódico

```sql
-- Volume de uso por dia
SELECT DATE(created_at), COUNT(*) FROM ai_credit_usage_log
WHERE credit_type = 'market_ia' GROUP BY 1 ORDER BY 1 DESC;

-- Buscas perdidas mais frequentes (demanda reprimida)
SELECT produto, pais, direcao, COUNT(*) FROM market_ai_missed_searches
GROUP BY 1,2,3 ORDER BY 4 DESC LIMIT 20;

-- Usuários que zeraram créditos (candidatos a pacote avulso)
SELECT COUNT(*) FROM ai_ia_credits WHERE credits_remaining = 0;
```

## 5. O que NÃO existe ainda (pendências de inspeção)

- [ ] **Log de tool-calls**: registrar quais ferramentas/RPCs foram chamadas com quais parâmetros em cada resposta.
- [ ] **Tokens/custo por mensagem**: gravar o `usage` retornado pela API a cada chamada.
- [ ] **Alerta de erro**: nenhum alerta ativo para picos de 5xx ou "function does not exist".
- [ ] **Latência**: tempo de resposta do pipeline não é medido nem armazenado.
