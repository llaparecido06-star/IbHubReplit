/**
 * AddWineToHubModal
 * Tabbed form for adding a wine to the Pontuação de Vinhos hub.
 *
 * Flow:
 *  1. EAN lookup
 *  2a. Found  → show existing wine card + navigate
 *  2b. Not found → 2-tab wine form + optional sensory review
 */

import React, { useState } from "react";
import { useLocation } from "wouter";
import { createWine, lookupWineByEan, submitWineReview, Wine } from "@/services/wineHub";
import { useAuth } from "@/context/AuthContext";

// ── Tokens ────────────────────────────────────────────────────────────────────
const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const MUTED  = "#7a8494";
const WHITE  = "#ffffff";
const BORDER = "#e8eaed";
const BG     = "#f7f7f5";

// ── Static options ────────────────────────────────────────────────────────────
const TIPO_OPTIONS     = ["Vinho", "Espumante", "Champagne"];
const COR_OPTIONS      = ["Tinto", "Branco", "Rosé", "Laranja"];
const DOÇURA_OPTIONS   = ["Nature", "Extra Brut", "Brut", "Seco", "Demi-Sec", "Doce"];
const BARRICA_TIPOS    = ["Carvalho Francês", "Carvalho Americano", "Misto", "Inox", "Acácia"];
const TEMP_SERVICO_OPTS = ["6–8°C", "8–10°C", "10–12°C", "12–14°C", "14–16°C", "16–18°C", "18–20°C"];

// ── Review sensory options ────────────────────────────────────────────────────
const CORPO_OPTIONS    = ["Leve", "Médio", "Encorpado"];
const ACIDEZ_OPTIONS   = ["Baixa", "Média", "Alta"];
const TANINOS_OPTIONS  = ["Baixo", "Médio", "Alto"];
const POT_EVOL_OPTIONS = ["Pronto para beber", "No pico", "Pode evoluir", "Em declínio"];

// ── Shared styles ─────────────────────────────────────────────────────────────
const inputStyle: React.CSSProperties = {
  width: "100%", padding: "10px 14px",
  border: `1px solid ${BORDER}`, borderRadius: 10, fontSize: 14,
  outline: "none", backgroundColor: WHITE,
  boxSizing: "border-box", fontFamily: "inherit", color: NAVY,
};

const selectStyle: React.CSSProperties = {
  ...inputStyle, color: NAVY, cursor: "pointer",
};

const labelStyle: React.CSSProperties = {
  fontSize: 11, fontWeight: 700, color: MUTED,
  display: "block", marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.5,
};

// ── Small helpers ─────────────────────────────────────────────────────────────
function FieldLabel({ children }: { children: React.ReactNode }) {
  return <label style={labelStyle}>{children}</label>;
}

function SelectField({
  label, value, onChange, options, placeholder = "—", required,
}: {
  label: string; value: string; onChange: (v: string) => void;
  options: string[]; placeholder?: string; required?: boolean;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <FieldLabel>{label}{required && <span style={{ color: GOLD }}> *</span>}</FieldLabel>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ ...selectStyle, color: value ? NAVY : MUTED }}
      >
        <option value="">{placeholder}</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}

function TextField({
  label, value, onChange, placeholder, inputMode, required, gold,
}: {
  label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  required?: boolean; gold?: boolean;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <FieldLabel>{label}{required && <span style={{ color: GOLD }}> *</span>}</FieldLabel>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        inputMode={inputMode}
        style={{ ...inputStyle, ...(gold ? { border: `1.5px solid ${GOLD}` } : {}) }}
      />
    </div>
  );
}

// ── Props ─────────────────────────────────────────────────────────────────────
interface Props {
  onClose: () => void;
  onSaved: (wine: Wine) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────
export function AddWineToHubModal({ onClose, onSaved }: Props) {
  const [, setLocation] = useLocation();
  const { session } = useAuth();

  // Stage
  const [stage, setStage]           = useState<"ean" | "found" | "form">("ean");
  const [ean, setEan]               = useState("");
  const [checking, setChecking]     = useState(false);
  const [existingWine, setExistingWine] = useState<Wine | null>(null);

  // Tab
  const [formTab, setFormTab] = useState<"basica" | "vinificacao">("basica");

  // ── Ficha Básica fields ───────────────────────────────────────────────────
  const [nome, setNome]             = useState("");
  const [produtor, setProdutor]     = useState("");
  const [safra, setSafra]           = useState("");
  const [tipo, setTipo]             = useState("");
  const [cor, setCor]               = useState("");
  const [uva, setUva]               = useState("");
  const [pais, setPais]             = useState("");
  const [regiao, setRegiao]         = useState("");
  const [denominacao, setDenominacao] = useState("");

  // ── Vinificação fields ───────────────────────────────────────────────────
  const [preco, setPreco]           = useState("");
  const [teorAlc, setTeorAlc]       = useState("");
  const [importadorF, setImportadorF] = useState("");
  const [barrica, setBarrica]       = useState(false);
  const [barricaMeses, setBarricaMeses] = useState("");
  const [barricaTipo, setBarricaTipo]   = useState("");
  const [nivelDoçura, setNivelDoçura]   = useState("");
  const [potGuarda, setPotGuarda]   = useState("");
  const [tempServico, setTempServico]   = useState("");
  const [harmonizacao, setHarmonizacao] = useState("");

  // ── Review (sensory) fields ──────────────────────────────────────────────
  const [nota, setNota]             = useState("");
  const [corpo, setCorpo]           = useState("");
  const [acidez, setAcidez]         = useState("");
  const [taninos, setTaninos]       = useState("");
  const [potEvol, setPotEvol]       = useState("");
  const [resenha, setResenha]       = useState("");
  const [sourceName, setSourceName] = useState("");

  const [saving, setSaving]         = useState(false);
  const [error, setError]           = useState<string | null>(null);

  const eanClean = ean.trim().replace(/\s/g, "");
  const showTaninos = tipo === "Vinho" && (cor === "Tinto" || cor === "Laranja");

  // ── Handlers ─────────────────────────────────────────────────────────────
  const handleCheckEan = async () => {
    if (!eanClean) { setError("Informe o EAN / código de barras."); return; }
    setError(null);
    setChecking(true);
    const found = await lookupWineByEan(eanClean);
    setChecking(false);
    if (found) { setExistingWine(found); setStage("found"); }
    else setStage("form");
  };

  const handleSubmit = async () => {
    if (!nome.trim()) { setError("Informe o nome do vinho."); setFormTab("basica"); return; }
    if (!produtor.trim()) { setError("Informe o produtor."); setFormTab("basica"); return; }
    setError(null);
    setSaving(true);

    const result = await createWine({
      nome: nome.trim(),
      produtor: produtor.trim(),
      safra: safra.trim() || undefined,
      tipo: tipo || undefined,
      cor: tipo === "Vinho" && cor ? cor : undefined,
      uva: uva.trim() || undefined,
      pais: pais.trim() || undefined,
      regiao: regiao.trim() || undefined,
      denominacao: denominacao.trim() || undefined,
      preco_real: preco.trim() || undefined,
      teor_alcoolico: teorAlc.trim() || undefined,
      importador: importadorF.trim() || undefined,
      barrica,
      barrica_meses: barricaMeses ? parseInt(barricaMeses, 10) || undefined : undefined,
      barrica_tipo: barricaTipo || undefined,
      nivel_doçura: nivelDoçura || undefined,
      potencial_guarda: potGuarda.trim() || undefined,
      temperatura_servico: tempServico || undefined,
      harmonizacao: harmonizacao.trim() || undefined,
      ean: eanClean,
    });

    if (!result) { setSaving(false); setError("Erro ao cadastrar o vinho. Tente novamente."); return; }

    // Optional sensory review
    const notaInt = parseInt(nota, 10);
    if (!isNaN(notaInt) && notaInt >= 0 && notaInt <= 100 && session) {
      await submitWineReview(result.wine.id, notaInt, {
        resenha: resenha.trim() || undefined,
        source_name: sourceName.trim() || undefined,
        corpo: corpo || undefined,
        acidez: acidez || undefined,
        taninos: showTaninos && taninos ? taninos : undefined,
        potencial_evolucao: potEvol || undefined,
      });
    }

    setSaving(false);
    onSaved(result.wine);
    setLocation(`/app/vinhos/${result.wine.id}`);
    onClose();
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div
      style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.45)", zIndex: 1100, display: "flex", alignItems: "center", justifyContent: "center", padding: "24px 16px" }}
      onClick={onClose}
    >
      <div
        style={{ backgroundColor: WHITE, borderRadius: 22, width: "100%", maxWidth: 580, maxHeight: "92vh", overflowY: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Sticky Header ── */}
        <div style={{ padding: "22px 24px 14px", borderBottom: `1px solid ${BORDER}`, position: "sticky", top: 0, backgroundColor: WHITE, zIndex: 1, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: NAVY }}>
              {stage === "found" ? "🍷 Vinho já cadastrado" : "🍷 Adicionar à Pontuação"}
            </h2>
            {stage === "ean" && (
              <p style={{ margin: "3px 0 0", fontSize: 12, color: MUTED }}>
                O EAN identifica o vinho — evita duplicatas
              </p>
            )}
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 22, color: "#aaa", lineHeight: 1, paddingTop: 2 }}>✕</button>
        </div>

        <div style={{ padding: "20px 24px 36px", display: "flex", flexDirection: "column", gap: 16 }}>

          {/* ── Stage: EAN ── */}
          {stage === "ean" && (
            <>
              <div>
                <FieldLabel>EAN / Código de Barras <span style={{ color: GOLD }}>*</span></FieldLabel>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    value={ean}
                    onChange={(e) => { setEan(e.target.value); setError(null); }}
                    onKeyDown={(e) => { if (e.key === "Enter") handleCheckEan(); }}
                    placeholder="Ex: 7898147980000"
                    inputMode="numeric"
                    autoFocus
                    style={{ ...inputStyle, flex: 1, border: `1.5px solid ${GOLD}`, fontWeight: 700, letterSpacing: 1 }}
                  />
                  <button
                    onClick={handleCheckEan}
                    disabled={checking || !ean.trim()}
                    style={{
                      padding: "10px 20px", borderRadius: 10, border: "none",
                      background: ean.trim() ? NAVY : "#e0e0e0",
                      color: ean.trim() ? WHITE : "#aaa",
                      fontWeight: 700, fontSize: 14, cursor: ean.trim() ? "pointer" : "not-allowed",
                      whiteSpace: "nowrap", fontFamily: "inherit",
                    }}
                  >
                    {checking ? "…" : "Verificar"}
                  </button>
                </div>
              </div>
              {error && <p style={{ margin: 0, fontSize: 13, color: "#e74c3c" }}>{error}</p>}
              <p style={{ margin: 0, fontSize: 12, color: MUTED }}>
                Encontre o código de barras no rótulo ou contra-rótulo.
              </p>
            </>
          )}

          {/* ── Stage: found ── */}
          {stage === "found" && existingWine && (
            <>
              <div style={{ background: GOLD + "14", border: `1.5px solid ${GOLD}44`, borderRadius: 12, padding: "16px 18px" }}>
                <p style={{ margin: "0 0 4px", fontSize: 12, color: MUTED, fontWeight: 600 }}>EAN {eanClean}</p>
                <p style={{ margin: "0 0 2px", fontSize: 16, fontWeight: 900, color: NAVY }}>{existingWine.nome}</p>
                <p style={{ margin: 0, fontSize: 13, color: MUTED }}>
                  {existingWine.produtor}
                  {existingWine.safra ? ` · ${existingWine.safra}` : ""}
                  {existingWine.pais ? ` · ${existingWine.pais}` : ""}
                </p>
              </div>
              <p style={{ margin: 0, fontSize: 13, color: MUTED }}>
                Já cadastrado. Você pode ver a ficha ou avaliar.
              </p>
              <div style={{ display: "flex", gap: 10 }}>
                <button
                  onClick={() => { setLocation(`/app/vinhos/${existingWine.id}`); onClose(); }}
                  style={{ flex: 1, padding: "13px 0", borderRadius: 12, border: "none", background: NAVY, color: WHITE, fontWeight: 800, fontSize: 15, cursor: "pointer", fontFamily: "inherit" }}
                >
                  Ver ficha do vinho →
                </button>
                <button
                  onClick={() => { setStage("ean"); setEan(""); setExistingWine(null); }}
                  style={{ padding: "13px 18px", borderRadius: 12, border: `1px solid ${BORDER}`, background: WHITE, color: MUTED, fontWeight: 600, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}
                >
                  Outro EAN
                </button>
              </div>
            </>
          )}

          {/* ── Stage: form ── */}
          {stage === "form" && (
            <>
              {/* EAN recap */}
              <div style={{ background: "#f0fdf4", border: "1px solid #86efac", borderRadius: 10, padding: "10px 14px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: 13, color: "#166534", fontWeight: 600 }}>✅ EAN {eanClean} — vinho não cadastrado</span>
                <button onClick={() => { setStage("ean"); setError(null); }} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 12, color: "#166534", fontWeight: 700, padding: 0, fontFamily: "inherit" }}>Alterar</button>
              </div>

              {/* ── Tab bar ── */}
              <div style={{ display: "flex", gap: 6, background: BG, borderRadius: 12, padding: 4 }}>
                {([["basica", "📋 Ficha Básica"], ["vinificacao", "🍾 Vinificação"]] as const).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setFormTab(key)}
                    style={{
                      flex: 1, padding: "9px 0", border: "none", borderRadius: 9,
                      cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: formTab === key ? 800 : 500,
                      background: formTab === key ? NAVY : "transparent",
                      color: formTab === key ? WHITE : MUTED,
                      transition: "all 0.15s",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* ── Tab: Ficha Básica ── */}
              {formTab === "basica" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <TextField label="Nome do vinho" value={nome} onChange={setNome} placeholder="Ex: Château Pichon Baron" required gold />
                  <TextField label="Produtor / Quinta" value={produtor} onChange={setProdutor} placeholder="Ex: Château Pichon Baron" required gold />

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <TextField label="Safra" value={safra} onChange={setSafra} placeholder="Ex: 2021" inputMode="numeric" />
                    <SelectField label="Tipo de vinho" value={tipo} onChange={(v) => { setTipo(v); if (v !== "Vinho") setCor(""); }} options={TIPO_OPTIONS} placeholder="Selecionar" />
                  </div>

                  {tipo === "Vinho" && (
                    <SelectField label="Cor" value={cor} onChange={setCor} options={COR_OPTIONS} placeholder="Selecionar" />
                  )}

                  <TextField label="Uva(s)" value={uva} onChange={setUva} placeholder="Ex: Cabernet Sauvignon, Merlot" />

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <TextField label="País" value={pais} onChange={setPais} placeholder="Ex: França" />
                    <TextField label="Região" value={regiao} onChange={setRegiao} placeholder="Ex: Bordeaux" />
                  </div>

                  <TextField label="Denominação de Origem" value={denominacao} onChange={setDenominacao} placeholder="Ex: Pauillac AOC, Douro DOC" />

                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button
                      onClick={() => setFormTab("vinificacao")}
                      style={{ padding: "9px 20px", borderRadius: 10, border: "none", background: NAVY, color: WHITE, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}
                    >
                      Próximo: Vinificação →
                    </button>
                  </div>
                </div>
              )}

              {/* ── Tab: Vinificação ── */}
              {formTab === "vinificacao" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <TextField label="Teor alcoólico (%ABV)" value={teorAlc} onChange={setTeorAlc} placeholder="Ex: 13,5" inputMode="decimal" />
                    <TextField label="Valor da garrafa (R$)" value={preco} onChange={setPreco} placeholder="Ex: 189,90" inputMode="decimal" />
                  </div>

                  <TextField label="Importador" value={importadorF} onChange={setImportadorF} placeholder="Ex: Mistral" />

                  {/* Barrica toggle */}
                  <div>
                    <FieldLabel>Estágio em barrica</FieldLabel>
                    <div style={{ display: "flex", gap: 8 }}>
                      {[false, true].map((v) => (
                        <button
                          key={String(v)}
                          onClick={() => setBarrica(v)}
                          style={{
                            padding: "8px 20px", borderRadius: 8, border: `1.5px solid ${barrica === v ? GOLD : BORDER}`,
                            background: barrica === v ? GOLD + "1a" : WHITE,
                            color: barrica === v ? NAVY : MUTED,
                            fontWeight: barrica === v ? 800 : 500, fontSize: 13,
                            cursor: "pointer", fontFamily: "inherit",
                          }}
                        >
                          {v ? "✅ Sim" : "❌ Não"}
                        </button>
                      ))}
                    </div>
                  </div>

                  {barrica && (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, background: BG, borderRadius: 10, padding: "12px 14px" }}>
                      <TextField label="Meses em barrica" value={barricaMeses} onChange={setBarricaMeses} placeholder="Ex: 12" inputMode="numeric" />
                      <SelectField label="Tipo de madeira" value={barricaTipo} onChange={setBarricaTipo} options={BARRICA_TIPOS} placeholder="Selecionar" />
                    </div>
                  )}

                  <SelectField label="Nível de doçura" value={nivelDoçura} onChange={setNivelDoçura} options={DOÇURA_OPTIONS} placeholder="Selecionar" />

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <SelectField label="Temperatura de serviço" value={tempServico} onChange={setTempServico} options={TEMP_SERVICO_OPTS} placeholder="Selecionar" />
                    <TextField label="Potencial de guarda" value={potGuarda} onChange={setPotGuarda} placeholder="Ex: 5–10 anos" />
                  </div>

                  <TextField label="Harmonização" value={harmonizacao} onChange={setHarmonizacao} placeholder="Ex: Cordeiro, queijos curados, carnes vermelhas" />
                </div>
              )}

              {/* ── Sensory Review ── */}
              {session && (
                <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 16, marginTop: 4 }}>
                  <p style={{ margin: "0 0 14px", fontSize: 13, fontWeight: 800, color: NAVY }}>
                    ⭐ Análise Sensorial <span style={{ fontWeight: 400, color: MUTED }}>(opcional)</span>
                  </p>

                  <div style={{ display: "flex", gap: 10, alignItems: "flex-end", marginBottom: 12 }}>
                    <div style={{ display: "flex", flexDirection: "column" }}>
                      <FieldLabel>Nota (0–100)</FieldLabel>
                      <input type="number" min={0} max={100} value={nota}
                        onChange={(e) => setNota(e.target.value)} placeholder="92"
                        style={{ ...inputStyle, width: 80, fontWeight: 700, textAlign: "center" }} />
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
                    <SelectField label="Corpo" value={corpo} onChange={setCorpo} options={CORPO_OPTIONS} placeholder="—" />
                    <SelectField label="Acidez" value={acidez} onChange={setAcidez} options={ACIDEZ_OPTIONS} placeholder="—" />
                    {showTaninos && (
                      <SelectField label="Taninos" value={taninos} onChange={setTaninos} options={TANINOS_OPTIONS} placeholder="—" />
                    )}
                    <SelectField label="Evolução" value={potEvol} onChange={setPotEvol} options={POT_EVOL_OPTIONS} placeholder="—" />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div>
                      <FieldLabel>Notas de degustação</FieldLabel>
                      <textarea value={resenha} onChange={(e) => setResenha(e.target.value)}
                        placeholder="Aromas, paladar, impressão geral…"
                        rows={3} style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5, padding: "10px 14px" }} />
                    </div>
                    <div>
                      <FieldLabel>Identidade do avaliador (opcional)</FieldLabel>
                      <input value={sourceName} onChange={(e) => setSourceName(e.target.value)}
                        placeholder="Ex: João Silva, WSET Level 3 · Sommelier - Restaurante X"
                        style={inputStyle} />
                    </div>
                  </div>
                </div>
              )}

              {error && <p style={{ margin: 0, fontSize: 13, color: "#e74c3c" }}>{error}</p>}

              <button
                onClick={handleSubmit}
                disabled={saving || !nome.trim() || !produtor.trim()}
                style={{
                  padding: "14px 0", borderRadius: 12, border: "none",
                  backgroundColor: saving || !nome.trim() || !produtor.trim() ? "#ccc" : GOLD,
                  color: WHITE, fontWeight: 800, fontSize: 15, marginTop: 4,
                  cursor: saving || !nome.trim() || !produtor.trim() ? "not-allowed" : "pointer",
                  fontFamily: "inherit",
                }}
              >
                {saving ? "Cadastrando…" : "✓ Cadastrar na Pontuação de Vinhos"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
