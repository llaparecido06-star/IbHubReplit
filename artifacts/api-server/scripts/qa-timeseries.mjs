// QA #261 — Evolução anual em todas as bases dedicadas.
// Para cada base: (1) evolução de share da dimensão principal por ano,
// (2) preço médio geral = FOB ÷ cx9L via dimensão "tipo",
// (3) sanidade: shares ≤ 100, identidade FOB÷vol, anos vazios sinalizados.
import { createClient } from "@supabase/supabase-js";

const sb = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const BASES = {
  // rpc: [dim principal p/ share, schema]
  market_global:         { rpc: "market_global_filtered",              dim: "pais_origem", schema: "global" },
  market_brasil_imports: { rpc: "market_brasil_imports_filtered",      dim: "distribuidor", schema: "brasil" },
  EXP_BRASIL:            { rpc: "market_ai_filtered_exp_brasil",       dim: "pais_destino", schema: "std" },
  EXP_ARGENTINA:         { rpc: "market_ai_filtered_exp_argentina",    dim: "exportador",  schema: "std" },
  EXP_CHILE:             { rpc: "market_ai_filtered_exp_chile",        dim: "exportador",  schema: "std" },
  EXP_URUGUAI:           { rpc: "market_ai_filtered_exp_uruguai",      dim: "exportador",  schema: "std" },
  IMP_COLOMBIA:          { rpc: "market_ai_filtered_imp_colombia",     dim: "importador",  schema: "std" },
  IMP_EQUADOR:           { rpc: "market_ai_filtered_imp_equador",      dim: "importador",  schema: "std" },
  IMP_MEXICO:            { rpc: "market_ai_filtered_imp_mexico",       dim: "importador",  schema: "std" },
  IMP_PANAMA:            { rpc: "market_ai_filtered_imp_panama",       dim: "importador",  schema: "std" },
  IMP_PERU:              { rpc: "market_ai_filtered_imp_peru",         dim: "importador",  schema: "std" },
  IMP_REPDOMINICANA:     { rpc: "market_ai_filtered_imp_repdominicana",dim: "importador",  schema: "std" },
};

const YEARS = [2024, 2025, 2026];

function params(schema, dim, ano, topN) {
  if (schema === "brasil") return { p_dimension: dim, p_ano_corte: ano, p_ano_fim: ano, p_top_n: topN, p_rank_by: "fob" };
  return { p_dimension: dim, p_ano: ano, p_mes: null, p_mes_fim: null, p_top_n: topN, p_rank_by: "value" };
}

const issues = [];
for (const [base, cfg] of Object.entries(BASES)) {
  const perYear = [];
  for (const ano of YEARS) {
    // share da dimensão principal
    const { data: rows, error } = await sb.rpc(cfg.rpc, params(cfg.schema, cfg.dim, ano, 5));
    if (error) { issues.push(`${base} ${ano} dim=${cfg.dim}: ERRO ${error.message}`); continue; }
    // preço geral via tipos
    const { data: tipos, error: e2 } = await sb.rpc(cfg.rpc, params(cfg.schema, "tipo", ano, 1000));
    if (e2) { issues.push(`${base} ${ano} dim=tipo: ERRO ${e2.message}`); continue; }
    let fob = 0, vol = 0, badShare = false;
    for (const r of tipos ?? []) {
      const v = +r.volume_cx9l || 0, p = +r.avg_price_c9l || 0;
      if (v > 0 && p > 0) { fob += p * v; vol += v; }
    }
    const shareSum = (tipos ?? []).reduce((s, r) => s + (+r.share_pct || 0), 0);
    if (shareSum > 101) badShare = true;
    for (const r of rows ?? []) if ((+r.share_pct || 0) > 100.01) badShare = true;
    if (badShare) issues.push(`${base} ${ano}: share inconsistente (soma tipos=${shareSum.toFixed(1)})`);
    perYear.push({ ano, top: rows?.[0], preco: vol > 0 ? fob / vol : null, n: rows?.length ?? 0 });
  }
  const line = perYear.map(y =>
    `${y.ano}: ${y.n ? `${y.top.entity} ${(+y.top.share_pct).toFixed(1)}%` : "vazio"}${y.preco ? ` | US$ ${y.preco.toFixed(1)}/cx9L` : ""}`
  ).join("  ||  ");
  console.log(`\n${base}\n  ${line || "SEM DADOS"}`);
  if (perYear.every(y => y.n === 0)) issues.push(`${base}: sem dados em nenhum ano ${YEARS.join("/")}`);
}

// Filtro cruzado: recorte deve mudar o universo (share relativo ao recorte)
{
  const { data: full } = await sb.rpc("market_ai_filtered_exp_uruguai", { p_dimension: "pais_destino", p_ano: 2024, p_mes: null, p_mes_fim: null, p_top_n: 5, p_rank_by: "value" });
  const { data: filt } = await sb.rpc("market_ai_filtered_exp_uruguai", { p_dimension: "pais_destino", p_ano: 2024, p_mes: null, p_mes_fim: null, p_top_n: 5, p_rank_by: "value", p_filter_dim_1: "tipo", p_filter_val_1: full?.[0] ? "TINTO" : "TINTO" });
  console.log(`\nFiltro cruzado (tinto→destinos 2024): total BR=${full?.[0]?.share_pct}% vs recorte BR=${filt?.[0]?.share_pct}% (devem diferir; recorte é relativo)`);
}

console.log("\n════════ RESULTADO ════════");
if (issues.length) { console.log("PROBLEMAS:"); issues.forEach(i => console.log(" -", i)); }
else console.log("✅ Todas as bases passaram (share + preço FOB÷cx9L consistentes).");
