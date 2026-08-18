# IA de Mercado — Schema Supabase

> Nomes exatos de colunas, tipos, casts necessários e armadilhas por tabela.
> Atualizado: agosto 2026.

---

## Tabelas de app (infra IA de Mercado)

### `ai_ia_credits`
| Coluna | Tipo | Notas |
|---|---|---|
| `user_id` | uuid PK | FK → auth.users |
| `credits_remaining` | integer | Padrão: 5 |
| `credits_total` | integer | Padrão: 5 |
| `period_start` | date | Início do período atual |
| `updated_at` | timestamptz | |

### `market_ai_sessions`
| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `user_id` | uuid | FK → profiles |
| `filtros` | jsonb | `{ produtos, pais, direcao, periodo, periodoConfig, source }` |
| `title` | text | Gerado automaticamente pelo `buildSessionTitle()` |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | |

### `market_ai_messages`
| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `session_id` | uuid | FK → market_ai_sessions |
| `role` | text | `'user'` ou `'assistant'` |
| `content` | text | |
| `created_at` | timestamptz | |

### `market_ai_missed_searches`
| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `user_id` | uuid | nullable |
| `produto` | text | |
| `pais` | text | |
| `direcao` | text | `'importacao'` ou `'exportacao'` |
| `periodo` | text | |
| `created_at` | timestamptz | |

### `ia_credit_packages`
| Coluna | Tipo | Notas |
|---|---|---|
| `id` | uuid PK | |
| `code` | text | `ia_20`, `ia_30`, `ia_50`, `ia_100`, `ia_200` |
| `label` | text | `"20 Créditos IA"` etc. |
| `credits` | integer | Quantidade de créditos |
| `price_brl` | integer | Centavos (ex: 10000 = R$ 100) |
| `active` | boolean | |
| `sort_order` | integer | |
| `expires_at` | timestamptz | null = sem expiração; avulsos = 1 ano |
| `created_at` | timestamptz | |

---

## Tabelas de dados de mercado

### `market_brasil_imports`
| Coluna chave | Tipo | Notas |
|---|---|---|
| `"FOB US$"` | numeric | Valor FOB |
| `"C9L"` | numeric | Volume em caixas 9L |
| `"ANO"` | integer | Ano |
| `"MÊS"` | text/integer | 1–12 |
| `"DESCRICAO_NCM"` | text | Produto (NOT "TIPO"!) |
| `"MARCA RELATORIO"` | text | Entidade pareto padrão |
| `"PAIS ORIGEM"` | text | Sem acento, sem hífen |
| `"IMPORTADOR"` | text | |
| `"DISTRIBUIDOR"` | text | |
| `"CANAL"` | text | |
| `"SEGMENTO"` | text | |
| `"UVA"` | text | |

**RPCs extras:** `_series`, `_trending`, `_opportunities`, `_cross`, `_entity_rank`, `_seasonality`, `_avg_price`

**Params filtered:** `p_dimension`, `p_ano_corte` (⚠️ não `p_ano_inicio`!), `p_ano_fim`, `p_mes_min`, `p_mes_max`, `p_top_n`, `p_rank_by`, `p_filter1_dim`, `p_filter1_val` (⚠️ não `p_filter_dim_1`!)

### `EXP_BRASIL`
| Coluna chave | Tipo | Notas |
|---|---|---|
| `"FOB U$S"` | numeric | |
| `"CX-9L"` | numeric | |
| `"ANO"` | integer | |
| `"MES"` | integer | |
| `"TIPO"` | text | Produto |
| `"DESTINO"` | text | País destino |

### `EXP_ARGENTINA`
| Coluna chave | Tipo | Notas |
|---|---|---|
| `"U$S FOB"` | **text** ⚠️ | Vírgula decimal → `REPLACE(col,',','.')::numeric` |
| `"C9L"` | numeric | |
| `"ANO"` | **text** ⚠️ | Pode conter `"L - DEC"` → `NULLIF(TRIM())::int` |
| `"TIPO"` | text | Produto |
| `"Exportador"` | text | Case misto |
| `"País de Destino"` | text | Com acento |
| `"SEG PREÇO"` | text | Com acento |

### `EXP_CHILE`
| Coluna chave | Tipo | Notas |
|---|---|---|
| `"U$S FOB"` | text ⚠️ | |
| `"C9L"` | numeric | |
| `"YER"` | text ⚠️ | Ano (não "YEAR"!) |
| `"MONTH"` | integer | |
| `"TYPE"` | text | Produto (inglês!) |
| `"EXPORTER"` | text | |
| `"DESTINATION"` | text | |
| `"VALUE SEGMENTATION"` | text | |
| `"GRAPE"` | text | |
| `"COLOR"` | text | |

### `EXP_URUGUAI`
| Coluna chave | Tipo | Notas |
|---|---|---|
| `"U$S FOB"` | numeric | |
| `"C9L"` | numeric | |
| `"ANO"` | integer | |
| `"MÊS"` | integer | Com acento |
| `"TIPO"` | text | |
| `"Exportador"` | text | Case misto |

### `IMP_COLOMBIA`
| Coluna chave | Tipo | Notas |
|---|---|---|
| `"FOB U$S"` | numeric | |
| `"CXS - 9L"` | numeric | Com espaços |
| `"ANO"` | integer | |
| `"MES"` | integer | |
| `"TIPO"` | text | |
| `"IMPORTADOR"` | text | |
| `"PAIS ORIGEN"` | text | Em espanhol |

### `IMP_EQUADOR`
| Coluna chave | Tipo | Notas |
|---|---|---|
| `"FOB U$S"` | numeric | |
| `"C9L"` | numeric | |
| `"ANO"` | integer | |
| `"MES"` | integer | |
| `"TIPO"` | text | |
| `"IMPORTADOR"` | text | |
| `"ORIGEM"` | text | ⚠️ Não "PAIS ORIGEM"! |

### `IMP_MEXICO`
| Coluna chave | Tipo | Notas |
|---|---|---|
| `"U$S CIF"` | text ⚠️ | CIF não FOB! |
| `"CXS-9L"` | numeric | Sem espaços |
| `"Ano"` | **text** ⚠️ | Case misto, pode ter lixo → `NULLIF(TRIM())::int` |
| `"Mês"` | text/int | Case misto |
| `"Tipo"` | text | Case misto |
| `"Importador"` | text | Case misto |
| `"Fornecedor"` | text | Case misto |
| `"País de Orígen"` | text | Acento em Orígen (diferente!)  |

### `IMP_PANAMA`
| Coluna chave | Tipo | Notas |
|---|---|---|
| `"FOB U$S"` | numeric | |
| `"CXS - 9L"` | numeric | Com espaços |
| `"ANO"` | integer | |
| `"MÊS"` | integer | Com acento |
| `"TIPO"` | text | |
| `"IMPORTADOR"` | text | |

### `IMP_PERU`
| Coluna chave | Tipo | Notas |
|---|---|---|
| `"FOB U$S"` | numeric | |
| `"CX - 9L"` | numeric | Sem S! |
| `"ANO"` | integer | |
| `"MÊS"` | integer | Com acento |
| `"TIPO"` | text | |
| `"IMPORTADOR"` | text | |

### `IMP_REPDOMINICANA`
| Coluna chave | Tipo | Notas |
|---|---|---|
| `"FOB U$S"` | numeric | |
| `"CXS - 9L"` | numeric | Com espaços |
| `"ANO"` | text | |
| `"MÊS"` | integer | |
| `"TIPO"` | text | |
| `"IMPORTADOR"` | text | |
| `"Cor"` | text | ⚠️ Única IMP com esta coluna |

### `market_global`
| Coluna chave | Tipo | Notas |
|---|---|---|
| `"FOB US$"` | numeric | Já pré-processado |
| `"CX9L"` | numeric | Já pré-processado |
| `"ANO"` | text/int | |
| `"DATA"` | integer | YYYYMM |
| `"IMP/EXP"` | text | `"IMPORTACAO"` ou `"EXPORTACAO"` |
| `"País de Origem"` | text | |
| `"país base"` | text | País da análise |
| `"Código HTS"` | text | |

### `market_brasil_retail`
| Coluna chave | Tipo | Notas |
|---|---|---|
| `"MARCA"` | text | |
| `"FABRICANTE"` | text | |
| `"DESCRICAO COMPLETA"` | text | |
| `"CATEGORIA"` | text | |
| `"PAIS ORIGEM"` | text | |
| `"NAC/IMP"` | text | Nacional ou Importado |
| `"TAM. EMBALAGEM"` | text | Ex: "750" |
| `"IMP 24 MESES"` | numeric | Custo real pago pelo varejista |
| `"GARRAFAS"` | numeric | Volume vendido |
| `"PRECO RETAIL"` | numeric | Preço de tabela (menos preciso) |

### `wine_imports` (catálogo global)
| Coluna chave | Tipo | Notas |
|---|---|---|
| `pais_de_origem` | text | Filtro principal de roteamento |
| `tipo_operacao` | text | `"IMPORTACAO"` ou `"EXPORTACAO"` |
| `marca_completa` | text | |
| `tipo` | text | minúsculo! |

---

## Padrões de cast numérico em RPCs

```sql
-- Geral (possível vírgula decimal):
COALESCE(NULLIF(TRIM(REPLACE(col::text, ',', '.')), '')::numeric, 0)

-- EXP_BRASIL (com ponto de milhar):
REGEXP_REPLACE(REPLACE(REPLACE(COALESCE(NULLIF(TRIM(col::text),''),'0'),'.',''),',','.'), '[^0-9.]','','g')::numeric

-- Ano com lixo (Argentina, México):
NULLIF(TRIM(col::text), '')::int
```

---

## RLS e segurança

- Todas as tabelas de dados de mercado: **sem RLS** (acesso apenas via API server com `service_role`)
- Tabelas de app (`market_ai_sessions`, `market_ai_messages`, `ai_ia_credits`): RLS habilitado
  - Usuário acessa apenas suas próprias linhas (`auth.uid() = user_id`)
  - Service role bypassa RLS
- RPCs: `SECURITY DEFINER` + `REVOKE EXECUTE FROM PUBLIC` + `GRANT EXECUTE TO authenticated` (quando necessário)
