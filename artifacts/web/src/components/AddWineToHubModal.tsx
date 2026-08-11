/**
 * AddWineToHubModal
 * 3-step wizard for adding a wine to the Pontuação de Vinhos hub.
 *
 * Flow:
 *  EAN lookup → if found: show card + navigate
 *               if not found: Step 1 Ficha Básica → Step 2 Vinificação → Step 3 Análise Sensorial
 */

import React, { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { createWine, lookupWineByEan, submitWineReview, Wine } from "@/services/wineHub";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";

/** True when the viewport is narrow (mobile web). */
function useIsMobile() {
  const [mobile, setMobile] = useState(() => window.innerWidth < 640);
  useEffect(() => {
    const h = () => setMobile(window.innerWidth < 640);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
  return mobile;
}

interface CompanyOption {
  id: string;
  name: string;
  avatar_url: string | null;
}

// ── Tokens ────────────────────────────────────────────────────────────────────
const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const MUTED  = "#7a8494";
const WHITE  = "#ffffff";
const BORDER = "#e8eaed";
const BG     = "#f7f7f5";

// ── Static options ────────────────────────────────────────────────────────────
const TIPO_OPTIONS      = ["Vinho", "Espumante", "Champagne"];
const COR_OPTIONS       = ["Tinto", "Branco", "Rosé", "Laranja"];
const DOÇURA_OPTIONS    = ["Nature", "Extra Brut", "Brut", "Seco", "Demi-Sec", "Doce"];
const BARRICA_TIPOS     = ["Carvalho Francês", "Carvalho Americano", "Misto", "Inox", "Acácia"];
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

const selectStyle: React.CSSProperties = { ...inputStyle, cursor: "pointer" };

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

// ── Step progress bar ─────────────────────────────────────────────────────────
const STEPS = [
  { label: "Ficha Básica" },
  { label: "Vinificação" },
  { label: "Análise" },
];

function StepProgress({ current }: { current: 1 | 2 | 3 }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 0, margin: "0 0 18px" }}>
      {STEPS.map((s, i) => {
        const num   = i + 1;
        const done  = num < current;
        const active = num === current;
        return (
          <React.Fragment key={num}>
            {/* connector */}
            {i > 0 && (
              <div style={{ flex: 1, height: 2, backgroundColor: done ? GOLD : BORDER, margin: "0 2px" }} />
            )}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
              <div
                style={{
                  width: 30, height: 30, borderRadius: "50%",
                  background: done ? GOLD : active ? NAVY : WHITE,
                  border: `2px solid ${done || active ? (done ? GOLD : NAVY) : BORDER}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 13, fontWeight: 800,
                  color: done || active ? WHITE : MUTED,
                  transition: "all 0.2s",
                }}
              >
                {done ? "✓" : num}
              </div>
              <span style={{
                fontSize: 10, fontWeight: active ? 800 : 500,
                color: active ? NAVY : done ? GOLD : MUTED,
                letterSpacing: 0.3, whiteSpace: "nowrap",
              }}>
                {s.label}
              </span>
            </div>
          </React.Fragment>
        );
      })}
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
  const { session, profile } = useAuth();
  const isMobile = useIsMobile();

  // Stage / step
  const [stage, setStage]               = useState<"ean" | "found" | "form">("ean");
  const [step, setStep]                 = useState<1 | 2 | 3>(1);
  const [ean, setEan]                   = useState("");
  const [checking, setChecking]         = useState(false);
  const [existingWine, setExistingWine] = useState<Wine | null>(null);

  // ── Step 1: Ficha Básica ──────────────────────────────────────────────────
  const [nome, setNome]               = useState("");
  const [produtor, setProdutor]       = useState("");
  const [safra, setSafra]             = useState("");
  const [tipo, setTipo]               = useState("");
  const [cor, setCor]                 = useState("");
  const [uva, setUva]                 = useState("");
  const [pais, setPais]               = useState("");
  const [regiao, setRegiao]           = useState("");
  const [denominacao, setDenominacao] = useState("");

  // ── Step 2: Vinificação ───────────────────────────────────────────────────
  const [preco, setPreco]               = useState("");
  const [teorAlc, setTeorAlc]           = useState("");
  const [importadorF, setImportadorF]   = useState("");
  const [barrica, setBarrica]           = useState(false);
  const [barricaMeses, setBarricaMeses] = useState("");
  const [barricaTipo, setBarricaTipo]   = useState("");
  const [nivelDoçura, setNivelDoçura]   = useState("");
  const [potGuarda, setPotGuarda]       = useState("");
  const [tempServico, setTempServico]   = useState("");
  const [harmonizacao, setHarmonizacao] = useState("");

  // ── Step 3: Análise Sensorial ─────────────────────────────────────────────
  const [nota, setNota]         = useState("");
  const [corpo, setCorpo]       = useState("");
  const [acidez, setAcidez]     = useState("");
  const [taninos, setTaninos]   = useState("");
  const [potEvol, setPotEvol]   = useState("");
  const [resenha, setResenha]   = useState("");
  // evaluator identity: "profile" | "company:<id>" | "source"
  const [evalMode, setEvalMode]     = useState<string>("profile");
  const [sourceName, setSourceName] = useState("");

  // Companies owned by the user
  const [userCompanies, setUserCompanies]         = useState<CompanyOption[]>([]);
  const [loadingCompanies, setLoadingCompanies]   = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState<string | null>(null);

  // Fetch user's company pages once we have a session
  useEffect(() => {
    if (!session?.user?.id) return;
    setLoadingCompanies(true);
    supabase
      .from("company_pages")
      .select("id, name, avatar_url")
      .eq("owner_id", session.user.id)
      .order("name")
      .then(({ data }) => {
        setUserCompanies((data ?? []) as CompanyOption[]);
        setLoadingCompanies(false);
      });
  }, [session?.user?.id]);

  const eanClean    = ean.trim().replace(/\s/g, "");
  const showTaninos = tipo === "Vinho" && (cor === "Tinto" || cor === "Laranja");

  // ── Handlers ─────────────────────────────────────────────────────────────
  const handleCheckEan = async () => {
    if (!eanClean) { setError("Informe o EAN / código de barras."); return; }
    setError(null);
    setChecking(true);
    const found = await lookupWineByEan(eanClean);
    setChecking(false);
    if (found) { setExistingWine(found); setStage("found"); }
    else { setStage("form"); setStep(1); }
  };

  const handleNext = () => {
    if (step === 1) {
      if (!nome.trim()) { setError("Informe o nome do vinho."); return; }
      if (!produtor.trim()) { setError("Informe o produtor."); return; }
      setError(null);
      setStep(2);
    } else if (step === 2) {
      setError(null);
      setStep(3);
    }
  };

  const handleBack = () => {
    if (step === 2) setStep(1);
    else if (step === 3) setStep(2);
    setError(null);
  };

  const handleSubmit = async () => {
    if (!nome.trim()) { setError("Informe o nome do vinho."); setStep(1); return; }
    if (!produtor.trim()) { setError("Informe o produtor."); setStep(1); return; }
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
      // "profile" → let API resolve name from profile (pass nothing)
      // "company:<id>" → pass the matched company name as source_name
      // "source" → pass the typed text
      let resolvedSource: string | undefined;
      if (evalMode === "source") {
        resolvedSource = sourceName.trim() || undefined;
      } else if (evalMode.startsWith("company:")) {
        const cid = evalMode.slice("company:".length);
        resolvedSource = userCompanies.find((c) => c.id === cid)?.name;
      }
      await submitWineReview(result.wine.id, notaInt, {
        resenha: resenha.trim() || undefined,
        source_name: resolvedSource,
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
      style={{
        position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.45)", zIndex: 1100,
        display: "flex",
        alignItems: isMobile ? "flex-end" : "center",
        justifyContent: "center",
        padding: isMobile ? 0 : "24px 16px",
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: WHITE, width: "100%", overflowY: "auto",
          ...(isMobile
            ? { borderRadius: "22px 22px 0 0", maxHeight: "96dvh" }
            : { borderRadius: 22, maxWidth: 580, maxHeight: "92vh" }),
        }}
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

          {/* ── Stage: form (3-step wizard) ── */}
          {stage === "form" && (
            <>
              {/* EAN recap */}
              <div style={{ background: "#f0fdf4", border: "1px solid #86efac", borderRadius: 10, padding: "10px 14px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: 13, color: "#166534", fontWeight: 600 }}>✅ EAN {eanClean} — vinho não cadastrado</span>
                <button onClick={() => { setStage("ean"); setError(null); setStep(1); }} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 12, color: "#166534", fontWeight: 700, padding: 0, fontFamily: "inherit" }}>Alterar</button>
              </div>

              {/* ── Progress ── */}
              <StepProgress current={step} />

              {/* ────────────── STEP 1: Ficha Básica ────────────── */}
              {step === 1 && (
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
                </div>
              )}

              {/* ────────────── STEP 2: Vinificação ────────────── */}
              {step === 2 && (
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
                      {([false, true] as const).map((v) => (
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

              {/* ────────────── STEP 3: Análise Sensorial ────────────── */}
              {step === 3 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {session ? (
                    <>
                      <p style={{ margin: 0, fontSize: 13, color: MUTED }}>
                        Todos os campos são opcionais — preencha o que quiser.
                      </p>

                      {/* Nota */}
                      <div style={{ display: "flex", flexDirection: "column" }}>
                        <FieldLabel>Nota (0–100)</FieldLabel>
                        <input
                          type="number" min={0} max={100} value={nota}
                          onChange={(e) => setNota(e.target.value)} placeholder="92"
                          style={{ ...inputStyle, width: 90, fontWeight: 700, textAlign: "center" }}
                        />
                      </div>

                      {/* Sensory dropdowns */}
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <SelectField label="Corpo" value={corpo} onChange={setCorpo} options={CORPO_OPTIONS} />
                        <SelectField label="Acidez" value={acidez} onChange={setAcidez} options={ACIDEZ_OPTIONS} />
                        {showTaninos && (
                          <SelectField label="Taninos" value={taninos} onChange={setTaninos} options={TANINOS_OPTIONS} />
                        )}
                        <SelectField label="Potencial de evolução" value={potEvol} onChange={setPotEvol} options={POT_EVOL_OPTIONS} />
                      </div>

                      {/* Tasting notes */}
                      <div style={{ display: "flex", flexDirection: "column" }}>
                        <FieldLabel>Notas de degustação</FieldLabel>
                        <textarea
                          value={resenha} onChange={(e) => setResenha(e.target.value)}
                          placeholder="Aromas, paladar, impressão geral…"
                          rows={3}
                          style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5, padding: "10px 14px" }}
                        />
                      </div>

                      {/* ── Evaluator identity ── */}
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        <FieldLabel>Identidade do avaliador</FieldLabel>

                        {/* Tab bar — 3 options */}
                        <div style={{ display: "flex", gap: 6, background: BG, padding: 4, borderRadius: 10 }}>
                          {/* Meu perfil */}
                          <button
                            onClick={() => setEvalMode("profile")}
                            style={{
                              flex: 1, padding: "8px 4px", border: "none", borderRadius: 8,
                              cursor: "pointer", fontFamily: "inherit", fontSize: 12,
                              fontWeight: evalMode === "profile" ? 800 : 500,
                              background: evalMode === "profile" ? WHITE : "transparent",
                              color: evalMode === "profile" ? NAVY : MUTED,
                              boxShadow: evalMode === "profile" ? "0 1px 4px rgba(0,0,0,0.08)" : "none",
                              transition: "all 0.15s", whiteSpace: "nowrap",
                            }}
                          >
                            👤 Meu perfil
                          </button>

                          {/* Minha empresa — shown even while loading, disabled until loaded */}
                          <button
                            onClick={() => {
                              if (loadingCompanies) return;
                              if (userCompanies.length === 1) {
                                setEvalMode(`company:${userCompanies[0].id}`);
                              } else if (userCompanies.length > 1) {
                                // select first if none chosen yet
                                if (!evalMode.startsWith("company:")) setEvalMode(`company:${userCompanies[0].id}`);
                              }
                            }}
                            disabled={loadingCompanies || userCompanies.length === 0}
                            title={userCompanies.length === 0 && !loadingCompanies ? "Você não administra nenhuma empresa" : undefined}
                            style={{
                              flex: 1, padding: "8px 4px", border: "none", borderRadius: 8,
                              cursor: loadingCompanies || userCompanies.length === 0 ? "not-allowed" : "pointer",
                              fontFamily: "inherit", fontSize: 12,
                              fontWeight: evalMode.startsWith("company:") ? 800 : 500,
                              background: evalMode.startsWith("company:") ? WHITE : "transparent",
                              color: evalMode.startsWith("company:") ? NAVY : (userCompanies.length === 0 ? "#ccc" : MUTED),
                              boxShadow: evalMode.startsWith("company:") ? "0 1px 4px rgba(0,0,0,0.08)" : "none",
                              transition: "all 0.15s", whiteSpace: "nowrap",
                              opacity: loadingCompanies ? 0.5 : 1,
                            }}
                          >
                            🏢 Empresa
                          </button>

                          {/* Fonte externa */}
                          <button
                            onClick={() => setEvalMode("source")}
                            style={{
                              flex: 1, padding: "8px 4px", border: "none", borderRadius: 8,
                              cursor: "pointer", fontFamily: "inherit", fontSize: 12,
                              fontWeight: evalMode === "source" ? 800 : 500,
                              background: evalMode === "source" ? WHITE : "transparent",
                              color: evalMode === "source" ? NAVY : MUTED,
                              boxShadow: evalMode === "source" ? "0 1px 4px rgba(0,0,0,0.08)" : "none",
                              transition: "all 0.15s", whiteSpace: "nowrap",
                            }}
                          >
                            📰 Fonte externa
                          </button>
                        </div>

                        {/* ── Preview cards ── */}

                        {/* Meu perfil */}
                        {evalMode === "profile" && (
                          <div style={{ background: BG, borderRadius: 10, padding: "10px 14px", display: "flex", alignItems: "center", gap: 10 }}>
                            {(profile as any)?.avatar_url ? (
                              <img src={(profile as any).avatar_url} alt="" style={{ width: 32, height: 32, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                            ) : (
                              <div style={{ width: 32, height: 32, borderRadius: "50%", background: NAVY, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, color: WHITE, fontWeight: 700, flexShrink: 0 }}>
                                {(profile as any)?.full_name?.charAt(0)?.toUpperCase() ?? (profile as any)?.username?.charAt(0)?.toUpperCase() ?? "?"}
                              </div>
                            )}
                            <div>
                              <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: NAVY }}>
                                {(profile as any)?.full_name || (profile as any)?.username || "Meu perfil"}
                              </p>
                              <p style={{ margin: 0, fontSize: 11, color: MUTED }}>Avaliação vinculada ao seu perfil pessoal</p>
                            </div>
                          </div>
                        )}

                        {/* Empresa — selector when user owns multiple, card when one selected */}
                        {evalMode.startsWith("company:") && userCompanies.length > 0 && (() => {
                          const selectedId = evalMode.slice("company:".length);
                          const selected   = userCompanies.find((c) => c.id === selectedId) ?? userCompanies[0];
                          return (
                            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                              {userCompanies.length > 1 && (
                                <select
                                  value={selected.id}
                                  onChange={(e) => setEvalMode(`company:${e.target.value}`)}
                                  style={{ ...selectStyle }}
                                >
                                  {userCompanies.map((c) => (
                                    <option key={c.id} value={c.id}>{c.name}</option>
                                  ))}
                                </select>
                              )}
                              <div style={{ background: BG, borderRadius: 10, padding: "10px 14px", display: "flex", alignItems: "center", gap: 10 }}>
                                {selected.avatar_url ? (
                                  <img src={selected.avatar_url} alt="" style={{ width: 32, height: 32, borderRadius: 8, objectFit: "cover", flexShrink: 0 }} />
                                ) : (
                                  <div style={{ width: 32, height: 32, borderRadius: 8, background: GOLD + "33", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, flexShrink: 0 }}>🏢</div>
                                )}
                                <div>
                                  <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: NAVY }}>{selected.name}</p>
                                  <p style={{ margin: 0, fontSize: 11, color: MUTED }}>Avaliação vinculada a esta empresa</p>
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Fonte externa */}
                        {evalMode === "source" && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                            <input
                              value={sourceName}
                              onChange={(e) => setSourceName(e.target.value)}
                              placeholder="Ex: Revista Adega, Wine Spectator, Robert Parker…"
                              style={inputStyle}
                              autoFocus
                            />
                            <p style={{ margin: 0, fontSize: 11, color: MUTED }}>
                              Útil para registrar pontuações de publicações e críticos renomados.
                            </p>
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div style={{ background: BG, borderRadius: 12, padding: "18px 16px", textAlign: "center" }}>
                      <p style={{ margin: "0 0 4px", fontSize: 14, fontWeight: 700, color: NAVY }}>
                        Faça login para avaliar
                      </p>
                      <p style={{ margin: 0, fontSize: 13, color: MUTED }}>
                        O vinho será cadastrado sem avaliação sensorial.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* ── Error ── */}
              {error && <p style={{ margin: 0, fontSize: 13, color: "#e74c3c" }}>{error}</p>}

              {/* ── Navigation buttons ── */}
              <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
                {step > 1 && (
                  <button
                    onClick={handleBack}
                    style={{
                      padding: "13px 20px", borderRadius: 12,
                      border: `1px solid ${BORDER}`, background: WHITE,
                      color: MUTED, fontWeight: 600, fontSize: 14,
                      cursor: "pointer", fontFamily: "inherit",
                    }}
                  >
                    ← Anterior
                  </button>
                )}

                {step < 3 ? (
                  <button
                    onClick={handleNext}
                    style={{
                      flex: 1, padding: "13px 0", borderRadius: 12, border: "none",
                      background: step === 1 && (!nome.trim() || !produtor.trim()) ? "#ccc" : NAVY,
                      color: WHITE, fontWeight: 800, fontSize: 15,
                      cursor: step === 1 && (!nome.trim() || !produtor.trim()) ? "not-allowed" : "pointer",
                      fontFamily: "inherit",
                    }}
                    disabled={step === 1 && (!nome.trim() || !produtor.trim())}
                  >
                    Próximo →
                  </button>
                ) : (
                  <button
                    onClick={handleSubmit}
                    disabled={saving}
                    style={{
                      flex: 1, padding: "13px 0", borderRadius: 12, border: "none",
                      backgroundColor: saving ? "#ccc" : GOLD,
                      color: WHITE, fontWeight: 800, fontSize: 15,
                      cursor: saving ? "not-allowed" : "pointer",
                      fontFamily: "inherit",
                    }}
                  >
                    {saving ? "Cadastrando…" : "✓ Cadastrar nas Avaliações de Vinhos"}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
