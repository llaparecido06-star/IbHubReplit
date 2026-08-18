// Teste pós-migração v144/v145 — todas as bases da IA de Mercado.
import { createClient } from "@supabase/supabase-js";
const sb = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const results = [];
async function t(name, fn) {
  try {
    const rows = await fn();
    const n = Array.isArray(rows) ? rows.length : -1;
    results.push([n > 0 ? "OK " : "VAZIO", name, `${n} linhas`, n > 0 ? JSON.stringify(rows[0]).slice(0, 110) : ""]);
  } catch (e) {
    results.push(["ERRO", name, String(e.message || e).slice(0, 140), ""]);
  }
}
const rpc = async (fn, args) => {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
};

// ── Bases dedicadas (10 países) — 1 filtro + mês letra ───────────────────────
const paises = [
  ["market_ai_filtered_exp_argentina", "exportador", { dim: "tipo", val: "TINTO" }],
  ["market_ai_filtered_exp_chile", "exportador", { dim: "uva", val: "CABERNET" }],
  ["market_ai_filtered_exp_uruguai", "exportador", { dim: "tipo", val: "TINTO" }],
  ["market_ai_filtered_exp_brasil", "pais_destino", { dim: "tipo", val: "VINHO" }],
  ["market_ai_filtered_imp_colombia", "importador", { dim: "pais_origem", val: "CHILE" }],
  ["market_ai_filtered_imp_equador", "importador", { dim: "pais_origem", val: "CHILE" }],
  ["market_ai_filtered_imp_mexico", "importador", { dim: "pais_origem", val: "ESPANHA" }],
  ["market_ai_filtered_imp_panama", "importador", { dim: "pais_origem", val: "CHILE" }],
  ["market_ai_filtered_imp_peru", "importador", { dim: "pais_origem", val: "ARGENTINA" }],
  ["market_ai_filtered_imp_repdominicana", "importador", { dim: "pais_origem", val: "CHILE" }],
];
for (const [fn, dim, f] of paises) {
  await t(`${fn} (1 filtro)`, () => rpc(fn, { p_dimension: dim, p_top_n: 3, p_filter_dim_1: f.dim, p_filter_val_1: f.val }));
}

// Mês (letra) — Argentina não tem coluna de mês
await t("chile mes 1-5", () => rpc("market_ai_filtered_exp_chile", { p_dimension: "exportador", p_top_n: 3, p_mes: 1, p_mes_fim: 5 }));
await t("uruguai mes 1-3", () => rpc("market_ai_filtered_exp_uruguai", { p_dimension: "exportador", p_top_n: 3, p_mes: 1, p_mes_fim: 3 }));
await t("mexico mes 1-6", () => rpc("market_ai_filtered_imp_mexico", { p_dimension: "importador", p_top_n: 3, p_mes: 1, p_mes_fim: 6 }));

// 6 filtros combinados (Chile tem mais dimensões)
await t("chile 6 filtros", () => rpc("market_ai_filtered_exp_chile", {
  p_dimension: "exportador", p_top_n: 5,
  p_filter_dim_1: "tipo", p_filter_val_1: "TINTO",
  p_filter_dim_2: "uva", p_filter_val_2: "CABERNET",
  p_filter_dim_3: "pais_destino", p_filter_val_3: "BRASIL",
  p_filter_dim_4: "cor", p_filter_val_4: "TINTO",
  p_filter_dim_5: "segmento", p_filter_val_5: "",
  p_filter_dim_6: "marca", p_filter_val_6: "",
}));

// ── Brasil importação — dimensões pesadas + 6 filtros ────────────────────────
for (const dim of ["marca", "uva", "regiao", "subregiao", "distribuidor"]) {
  await t(`brasil dim=${dim}`, () => rpc("market_brasil_imports_filtered", { p_dimension: dim, p_ano_corte: 2025, p_top_n: 3 }));
}
await t("brasil 3 filtros + mes", () => rpc("market_brasil_imports_filtered", {
  p_dimension: "marca", p_ano_corte: 2025, p_mes_min: 1, p_mes_max: 5, p_top_n: 3,
  p_filter1_dim: "pais_origem", p_filter1_val: "CHILE",
  p_filter2_dim: "tipo", p_filter2_val: "TINTO",
  p_filter3_dim: "uva", p_filter3_val: "CABERNET",
}));

// ── Global ────────────────────────────────────────────────────────────────────
await t("global pareto", () => rpc("market_global_pareto", { p_direcao: "IMP", p_pais_base: "ESTADOS UNIDOS", p_top_n: 3 }));
await t("global filtered + mes", () => rpc("market_global_filtered", { p_dimension: "pais_origem", p_ano: 2025, p_mes: 1, p_mes_fim: 3, p_top_n: 3, p_filter_dim_1: "pais_base", p_filter_val_1: "ESTADOS UNIDOS" }));
await t("global time_series", () => rpc("market_global_time_series", { p_pais_base: "ESTADOS UNIDOS", p_direcao: "IMP" }));

// ── Catálogo wine_imports + retail ────────────────────────────────────────────
await t("wine_imports select", async () => {
  const { data, error } = await sb.from("wine_imports").select("*").limit(1);
  if (error) throw new Error(error.message);
  return data;
});

for (const [status, name, info, sample] of results) {
  console.log(`${status.padEnd(6)} ${name.padEnd(42)} ${info}${sample ? "  " + sample : ""}`);
}
const bad = results.filter(r => r[0] !== "OK ");
console.log(`\n${results.length - bad.length}/${results.length} OK`);
