/**
 * AddWineToHubModal
 * Modal for adding a wine to the Pontuação de Vinhos hub.
 *
 * Flow:
 *  1. User types the EAN (barcode) and presses "Verificar"
 *  2a. EAN found  → shows existing wine info + "Ver vinho" button
 *  2b. EAN not found → shows full wine form
 *  3. Submit → POST /wines → navigates to the new (or existing) wine detail page
 */

import React, { useState } from "react";
import { useLocation } from "wouter";
import { createWine, lookupWineByEan, submitWineReview, Wine } from "@/services/wineHub";
import { useAuth } from "@/context/AuthContext";

const GOLD  = "#c9a84c";
const NAVY  = "#0d1b2a";
const MUTED = "#7a8494";

const TIPO_OPTIONS = ["Vinho", "Espumante", "Champagne"];
const COR_OPTIONS  = ["Tinto", "Branco", "Rosé"];

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "10px 14px",
  border: "1px solid #e8eaed", borderRadius: 10, fontSize: 14,
  outline: "none", backgroundColor: "#fff",
  boxSizing: "border-box", fontFamily: "inherit",
};

const eanInputStyle: React.CSSProperties = {
  ...inputStyle,
  border: `1.5px solid ${GOLD}`,
  fontWeight: 700,
  letterSpacing: 1,
};

interface Props {
  onClose: () => void;
  onSaved: (wine: Wine) => void;
}

export function AddWineToHubModal({ onClose, onSaved }: Props) {
  const [, setLocation] = useLocation();

  // Stage: "ean" (step 1) | "found" (existing wine) | "form" (new wine)
  const [stage, setStage] = useState<"ean" | "found" | "form">("ean");

  const [ean, setEan]               = useState("");
  const [checking, setChecking]     = useState(false);
  const [existingWine, setExistingWine] = useState<Wine | null>(null);

  const { session } = useAuth();

  // Form fields (stage "form")
  const [nome, setNome]             = useState("");
  const [produtor, setProdutor]     = useState("");
  const [safra, setSafra]           = useState("");
  const [tipo, setTipo]             = useState("");
  const [cor, setCor]               = useState("");
  const [pais, setPais]             = useState("");
  const [regiao, setRegiao]         = useState("");
  const [denominacao, setDenominacao] = useState("");
  const [uva, setUva]               = useState("");
  const [preco, setPreco]           = useState("");
  // Optional inline review
  const [nota, setNota]             = useState("");
  const [resenha, setResenha]       = useState("");
  const [saving, setSaving]         = useState(false);
  const [error, setError]           = useState<string | null>(null);

  const eanClean = ean.trim().replace(/\s/g, "");

  // ── Step 1: check EAN ──────────────────────────────────────────────────────
  const handleCheckEan = async () => {
    if (!eanClean) { setError("Informe o EAN / código de barras."); return; }
    setError(null);
    setChecking(true);
    const found = await lookupWineByEan(eanClean);
    setChecking(false);
    if (found) {
      setExistingWine(found);
      setStage("found");
    } else {
      setStage("form");
    }
  };

  // ── Step 2b: create new wine ───────────────────────────────────────────────
  const handleSubmit = async () => {
    if (!nome.trim()) { setError("Informe o nome do vinho."); return; }
    if (!produtor.trim()) { setError("Informe o produtor."); return; }
    setError(null);
    setSaving(true);
    const result = await createWine({
      nome: nome.trim(),
      produtor: produtor.trim(),
      safra: safra.trim() || undefined,
      tipo: tipo || undefined,
      cor: (tipo === "Vinho" && cor) ? cor : undefined,
      pais: pais.trim() || undefined,
      regiao: regiao.trim() || undefined,
      denominacao: denominacao.trim() || undefined,
      uva: uva.trim() || undefined,
      preco_real: preco.trim() || undefined,
      ean: eanClean,
    });
    if (!result) { setSaving(false); setError("Erro ao cadastrar o vinho. Tente novamente."); return; }

    // Optionally submit review if nota was provided
    const notaInt = parseInt(nota, 10);
    if (!isNaN(notaInt) && notaInt >= 0 && notaInt <= 100 && session) {
      await submitWineReview(result.wine.id, notaInt, resenha.trim() || undefined);
    }

    setSaving(false);
    onSaved(result.wine);
    setLocation(`/app/vinhos/${result.wine.id}`);
    onClose();
  };

  return (
    <div
      style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.45)", zIndex: 1100, display: "flex", alignItems: "center", justifyContent: "center", padding: "24px 16px" }}
      onClick={onClose}
    >
      <div
        style={{ backgroundColor: "#fff", borderRadius: 22, width: "100%", maxWidth: 560, maxHeight: "90vh", overflowY: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ padding: "22px 24px 14px", borderBottom: "1px solid #e8eaed", position: "sticky", top: 0, backgroundColor: "#fff", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: NAVY }}>
              {stage === "found" ? "🍷 Vinho já cadastrado" : "🍷 Adicionar à Pontuação"}
            </h2>
            {stage === "ean" && (
              <p style={{ margin: "3px 0 0", fontSize: 12, color: MUTED }}>
                O EAN identifica o vinho — vinhos já cadastrados não são duplicados
              </p>
            )}
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, color: "#aaa", lineHeight: 1 }}>✕</button>
        </div>

        <div style={{ padding: "20px 24px 36px", display: "flex", flexDirection: "column", gap: 14 }}>

          {/* ── Stage: EAN input ── */}
          {stage === "ean" && (
            <>
              <label style={{ fontSize: 13, fontWeight: 700, color: NAVY }}>
                EAN / Código de Barras <span style={{ color: GOLD }}>*</span>
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  value={ean}
                  onChange={(e) => { setEan(e.target.value); setError(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") handleCheckEan(); }}
                  placeholder="Ex: 7898147980000"
                  inputMode="numeric"
                  autoFocus
                  style={{ ...eanInputStyle, flex: 1 }}
                />
                <button
                  onClick={handleCheckEan}
                  disabled={checking || !ean.trim()}
                  style={{
                    padding: "10px 20px", borderRadius: 10, border: "none",
                    background: ean.trim() ? NAVY : "#e0e0e0",
                    color: ean.trim() ? "#fff" : "#aaa",
                    fontWeight: 700, fontSize: 14, cursor: ean.trim() ? "pointer" : "not-allowed",
                    whiteSpace: "nowrap", fontFamily: "inherit",
                  }}
                >
                  {checking ? "…" : "Verificar"}
                </button>
              </div>
              {error && <p style={{ margin: 0, fontSize: 13, color: "#e74c3c" }}>{error}</p>}
              <p style={{ margin: 0, fontSize: 12, color: MUTED }}>
                Encontre o código de barras no rótulo ou contra-rótulo do vinho.
              </p>
            </>
          )}

          {/* ── Stage: wine already exists ── */}
          {stage === "found" && existingWine && (
            <>
              <div style={{
                background: GOLD + "14", border: `1.5px solid ${GOLD}44`,
                borderRadius: 12, padding: "16px 18px",
              }}>
                <p style={{ margin: "0 0 4px", fontSize: 12, color: MUTED, fontWeight: 600 }}>
                  EAN {eanClean}
                </p>
                <p style={{ margin: "0 0 2px", fontSize: 16, fontWeight: 900, color: NAVY }}>
                  {existingWine.nome}
                </p>
                <p style={{ margin: 0, fontSize: 13, color: MUTED }}>
                  {existingWine.produtor}
                  {existingWine.safra ? ` · ${existingWine.safra}` : ""}
                  {existingWine.pais ? ` · ${existingWine.pais}` : ""}
                </p>
              </div>
              <p style={{ margin: 0, fontSize: 13, color: MUTED }}>
                Este vinho já está na base de dados. Você pode avaliar ou ver as avaliações existentes.
              </p>
              <div style={{ display: "flex", gap: 10 }}>
                <button
                  onClick={() => { setLocation(`/app/vinhos/${existingWine.id}`); onClose(); }}
                  style={{
                    flex: 1, padding: "13px 0", borderRadius: 12, border: "none",
                    background: NAVY, color: "#fff", fontWeight: 800, fontSize: 15,
                    cursor: "pointer", fontFamily: "inherit",
                  }}
                >
                  Ver ficha do vinho →
                </button>
                <button
                  onClick={() => { setStage("ean"); setEan(""); setExistingWine(null); }}
                  style={{
                    padding: "13px 18px", borderRadius: 12, border: `1px solid #e8eaed`,
                    background: "#fff", color: MUTED, fontWeight: 600, fontSize: 14,
                    cursor: "pointer", fontFamily: "inherit",
                  }}
                >
                  Outro EAN
                </button>
              </div>
            </>
          )}

          {/* ── Stage: form for new wine ── */}
          {stage === "form" && (
            <>
              {/* EAN recap */}
              <div style={{ background: "#f0fdf4", border: "1px solid #86efac", borderRadius: 10, padding: "10px 14px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: 13, color: "#166534", fontWeight: 600 }}>
                  ✅ EAN {eanClean} — vinho não cadastrado
                </span>
                <button
                  onClick={() => { setStage("ean"); setError(null); }}
                  style={{ background: "none", border: "none", cursor: "pointer", fontSize: 12, color: "#166534", fontWeight: 700, padding: 0, fontFamily: "inherit" }}
                >
                  Alterar
                </button>
              </div>

              <small style={{ color: GOLD, fontSize: 11 }}>* Campos obrigatórios</small>

              <input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Nome do vinho *"
                style={{ ...inputStyle, border: `1.5px solid ${GOLD}` }}
                autoFocus
              />

              <input
                value={produtor}
                onChange={(e) => setProdutor(e.target.value)}
                placeholder="Produtor *"
                style={{ ...inputStyle, border: `1.5px solid ${GOLD}` }}
              />

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input
                  value={safra}
                  onChange={(e) => setSafra(e.target.value)}
                  placeholder="Safra (ex: 2021)"
                  inputMode="numeric"
                  style={inputStyle}
                />
                <select
                  value={tipo}
                  onChange={(e) => { setTipo(e.target.value); if (e.target.value !== "Vinho") setCor(""); }}
                  style={{ ...inputStyle, color: tipo ? NAVY : MUTED }}
                >
                  <option value="">Tipo de vinho</option>
                  {TIPO_OPTIONS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              {/* Cor — só exibida quando tipo=Vinho */}
              {tipo === "Vinho" && (
                <select
                  value={cor}
                  onChange={(e) => setCor(e.target.value)}
                  style={{ ...inputStyle, color: cor ? NAVY : MUTED }}
                >
                  <option value="">Cor do vinho</option>
                  {COR_OPTIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              )}

              <input
                value={uva}
                onChange={(e) => setUva(e.target.value)}
                placeholder="Uva(s) — ex: Cabernet Sauvignon, Merlot"
                style={inputStyle}
              />

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input
                  value={pais}
                  onChange={(e) => setPais(e.target.value)}
                  placeholder="País"
                  style={inputStyle}
                />
                <input
                  value={regiao}
                  onChange={(e) => setRegiao(e.target.value)}
                  placeholder="Região"
                  style={inputStyle}
                />
              </div>

              <input
                value={denominacao}
                onChange={(e) => setDenominacao(e.target.value)}
                placeholder="Denominação de Origem — ex: Douro DOC, Bordeaux AOC"
                style={inputStyle}
              />

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input
                  value={preco}
                  onChange={(e) => setPreco(e.target.value)}
                  placeholder="Valor da garrafa (R$)"
                  inputMode="decimal"
                  style={inputStyle}
                />
                <div />
              </div>

              {/* Optional review section */}
              {session && (
                <>
                  <div style={{ borderTop: "1px solid #e8eaed", paddingTop: 14, marginTop: 2 }}>
                    <p style={{ margin: "0 0 12px", fontSize: 13, fontWeight: 700, color: NAVY }}>
                      ⭐ Sua avaliação <span style={{ fontWeight: 400, color: MUTED }}>(opcional)</span>
                    </p>
                    <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 10 }}>
                      <label style={{ fontSize: 13, color: MUTED, fontWeight: 600, whiteSpace: "nowrap" }}>
                        Nota (0–100)
                      </label>
                      <input
                        type="number" min={0} max={100}
                        value={nota}
                        onChange={(e) => setNota(e.target.value)}
                        placeholder="ex: 92"
                        style={{ ...inputStyle, width: 80 }}
                      />
                    </div>
                    <textarea
                      value={resenha}
                      onChange={(e) => setResenha(e.target.value)}
                      placeholder="Notas de degustação — aromas, paladar, impressão geral…"
                      rows={3}
                      style={{
                        ...inputStyle, resize: "vertical",
                        lineHeight: 1.5, padding: "10px 14px",
                      }}
                    />
                  </div>
                </>
              )}

              {error && <p style={{ margin: 0, fontSize: 13, color: "#e74c3c" }}>{error}</p>}

              <button
                onClick={handleSubmit}
                disabled={saving || !nome.trim() || !produtor.trim()}
                style={{
                  padding: "14px 0", borderRadius: 12, border: "none",
                  backgroundColor: saving || !nome.trim() || !produtor.trim() ? "#ccc" : GOLD,
                  color: "#fff", fontWeight: 800, fontSize: 15,
                  cursor: saving || !nome.trim() || !produtor.trim() ? "not-allowed" : "pointer",
                  marginTop: 4, fontFamily: "inherit",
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
