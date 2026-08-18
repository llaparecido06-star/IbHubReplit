# IA de Mercado — Consumo de Créditos (Tabela Oficial de Gasto)

> O que cada ação debita, de qual pool, e o que acontece quando acaba. Complementa `ia-de-mercado-pacotes-avulsos.md` (que cobre a **compra**).

## 1. Os dois pools

| Pool | Tabela | O que cobre | Origem do saldo |
|---|---|---|---|
| **Comum (IA)** | `ai_ia_credits` (`credits_remaining`, `credits_total`, `period_start`, `one_time_credits_expires_at`) | Chat da IA de Mercado + reveals de BI comuns | Mensal do plano (`plans.ia_credits`) + pacotes avulsos (validade 1 ano) |
| **Especial (Reveal)** | `bi_reveal_credits` | Reveal de preços de varejo ("Ver dados") | Mensal do plano (`plans.reveal_credits` / override em `profiles.reveal_credits_override`) |

### Cotas mensais (fallback quando o plano não define)

| Plano | IA comum (`ia_credits`) | Reveal especial (`reveal_credits`) |
|---|---|---|
| Free/Gratuito | 5 | 0 |
| Profissional/Básico/Premium | 10 | 0 / 0 / 3 |
| Empresa/Business | 30 | 5 |
| Executivo/Exclusive | 80 | 15 |

O pool comum reseta no ciclo de cobrança; excedente avulso sobrevive ao reset enquanto `one_time_credits_expires_at` (1 ano) for válido.

## 2. Quando o chat cobra o crédito

O chat da IA de Mercado (`POST /market-ai/chat`) cobra **1 crédito apenas quando entrega uma resposta válida processada**. **Não** cobra "toda mensagem". A cobrança (`consumeIaCredit`) só é chamada nos caminhos em que o modelo produziu um `aiAnswer` real e ele passou por todas as guardas.

**Não cobra** quando:
- É saudação ou pergunta sobre o próprio sistema (resposta informativa sem consulta de dados).
- A **Guarda 2 (dados vazios)** determinou que não há dados para o recorte pedido — devolve a mensagem "Não encontrei dados…" e registra em `market_ai_missed_searches`, **sem débito**.
- A **Guarda de números absolutos** bloqueou a resposta (mensagem de recusa, sem débito).
- Houve erro interno / falha de pipeline (sem output).
- O saldo já era zero (retorna HTTP 402 antes de processar).

Débito atômico: `consumeIaCredit` usa a RPC `consume_ia_credit` (v143) para evitar corrida entre chats simultâneos, com fallback para leitura-modificação-escrita se a RPC não existir no ambiente. Todo débito é registrado em `ai_credit_usage_log` com `credit_type: "market_ia"`.

> **Guarda 2 — como funciona hoje:** a checagem de "base vazia" usa **ILIKE parcial, case-insensitive** nos produtos (`"<coluna>".ilike.%p%`) mais um filtro de ano min/max quando há coluna de período. **Falha aberta**: se a contagem der erro, a guarda não bloqueia — deixa a IA tentar via ferramentas. **Ela não verifica por mês nem por país** — não prometa esse nível de precisão.

## 3. Tabela oficial de gasto por ação

| Ação | Endpoint | Custo | Pool | Repetição |
|---|---|---|---|---|
| Resposta válida do chat IA de Mercado | `POST /market-ai/chat` | **1** | Comum | Cobra por resposta processada com dados (follow-ups inclusive); saudações/erros/bloqueios não cobram |
| Reveal financeiro de exportador (FOB, CX9L, preço) | `POST /wine-imports/bi/exportadores/reveal` | **1** | Comum | 1ª vez cobra; repetição **grátis** (dedupe em `bi_reveal_log`) |
| Reveal de importadores de um exportador | `GET /wine-imports/exportador-importadores` | **1** | Comum | ⚠️ Cobra **toda chamada** (sem dedupe — inconsistência conhecida) |
| Reveal de exportadores de um importador | `POST /wine-imports/bi/importadores/reveal` | **1** | Comum | Cobra por chamada |
| Reveal de preço de varejo ("Ver dados") | `POST /wine-imports/bi/retail-prices/reveal` | **1** | **Especial** | 1ª vez cobra; repetição grátis |
| Busca de exportadores (lista sem financeiro) | `GET /wine-imports/bi-search/exportadores` | 0 | — | Grátis (não expõe dados financeiros) |
| Consultar saldo | `GET /market-ai/credits` | 0 | — | Grátis |

Admins (`is_admin`) não são debitados nos reveals.

## 4. O que acontece quando o crédito acaba

- **Chat**: `POST /market-ai/chat` retorna **HTTP 402** `{error: "Sem créditos IA", credits_remaining: 0, credits_total}` **antes** de processar. A mensagem **não é processada** — não há débito parcial nem resposta truncada. O app deve oferecer a loja de pacotes.
- **Reveals comuns**: HTTP 402 `{error: "Sem créditos"}`.
- **Reveal de varejo**: botão vira `🔒 Créditos esgotados` (pool especial zerado ≠ pool comum zerado — saldos independentes).
- Falha de rede no app mostra `Erro de conexão. Tente novamente.` — **sem débito** (o débito ocorre no servidor, após o pipeline ter sucesso).

## 5. Inconsistências conhecidas (achadas em auditoria)

1. `GET /wine-imports/bi/reveal-credits` retorna o pool **comum** em vez do especial — o app pode exibir saldo errado de reveals de varejo.
2. `GET /wine-imports/exportador-importadores` cobra em toda chamada apesar de o comentário dizer "só a primeira" — falta dedupe via `bi_reveal_log`.
3. O reveal financeiro de exportador tem scaffolding do pool especial mas debita o **comum** — comportamento atual está correto por decisão, mas o código morto confunde manutenção.

## 6. Pendências de inspeção

- [ ] Corrigir o endpoint de saldo de reveal (item 5.1).
- [ ] Adicionar dedupe ao exportador-importadores (item 5.2) ou documentar a cobrança repetida na UI.
- [ ] Remover/isolar o scaffolding morto do pool especial no reveal de exportador (item 5.3).
- [ ] Não confundir com o sistema legado `plans.ai_search_credits` — não é o pool da IA de Mercado.
