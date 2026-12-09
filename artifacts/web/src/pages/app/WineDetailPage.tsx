import { useTranslation } from "react-i18next";
import { fmtDate, fmtNumber } from "@/lib/formatLocale";
import React, { useEffect, useState } from "react";
import { useParams, useLocation } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import {
  fetchWineById,
  submitWineReview,
  deleteMyWineReview,
  Wine,
  WineReview,
  WineScore,
} from "@/services/wineHub";
import { Icon } from "@/components/ui/Icon";

// ── Design tokens ─────────────────────────────────────────────────────────────
const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const WHITE  = "#ffffff";
const BG     = "#f5f5f0";
const BORDER = "#e8e8e3";
const MUTED  = "#7a8494";

const FLAG_MAP: Record<string, string> = {
  "Brasil": "🇧🇷", "France": "🇫🇷", "França": "🇫🇷",
  "Italy": "🇮🇹", "Itália": "🇮🇹", "Spain": "🇪🇸", "Espanha": "🇪🇸",
  "Portugal": "🇵🇹", "Argentina": "🇦🇷", "Chile": "🇨🇱",
  "USA": "🇺🇸", "EUA": "🇺🇸", "Germany": "🇩🇪", "Alemanha": "🇩🇪",
  "Australia": "🇦🇺", "Austrália": "🇦🇺", "South Africa": "🇿🇦", "África do Sul": "🇿🇦",
  "Uruguay": "🇺🇾", "Uruguai": "🇺🇾",
};
function flag(c?: string | null) { return c ? (FLAG_MAP[c] ?? "🌐") : ""; }

function timeAgo(iso: string, lang = "pt") {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (d === 0) return "hoje";
  if (d === 1) return "ontem";
  if (d < 30) return `${d}d atrás`;
  return fmtDate(iso, { day: "2-digit", month: "short", year: "numeric" }, lang);
}

// ── ScorePill ─────────────────────────────────────────────────────────────────
function ScorePill({ score }: { score: WineScore }) {
  const nota = score.is_official ? score.nota : score.avg;
  if (nota == null) return null;
  if (score.is_official) {
    return (
      <span style={{
        display: "inline-flex", alignItems: "center", gap: 5,
        background: GOLD + "1a", border: `1px solid ${GOLD}66`,
        borderRadius: 10, padding: "5px 12px", fontSize: 13, fontWeight: 800, color: NAVY,
      }}>
        🏅 <span style={{ color: GOLD, fontSize: 16 }}>{Math.round(nota)}</span>
        <span style={{ fontSize: 11, fontWeight: 400, color: MUTED }}>/100 · {score.source}</span>
      </span>
    );
  }
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5,
      background: "#f0f0f0", border: `1px solid ${BORDER}`,
      borderRadius: 10, padding: "5px 12px", fontSize: 13, fontWeight: 700, color: MUTED,
    }}>
      👥 <span>{Math.round(nota)}</span>
      <span style={{ fontSize: 11, fontWeight: 400 }}>/100 · {score.count} avaliação{score.count !== 1 ? "ões" : ""}</span>
    </span>
  );
}

// ── Avatar ────────────────────────────────────────────────────────────────────
function Avt({ src, name, size = 36 }: { src?: string | null; name: string; size?: number }) {
  if (src) return <img src={src} alt={name} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover" }} />;
  const initials = name.split(" ").slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <div style={{
      width: size, height: size, borderRadius: "50%",
      background: GOLD + "30", color: NAVY, fontWeight: 800,
      fontSize: size * 0.38, display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      {initials}
    </div>
  );
}

// ── Sensory options ────────────────────────────────────────────────────────────
const CORPO_OPTS   = ["Leve", "Médio", "Encorpado"];
const ACIDEZ_OPTS  = ["Baixa", "Média", "Alta"];
const TANINOS_OPTS = ["Baixo", "Médio", "Alto"];
const POTEVOL_OPTS = ["Pronto para beber", "No pico", "Pode evoluir", "Em declínio"];

function SensoryBadge({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <span style={{
      display: "inline-flex", flexDirection: "column", alignItems: "center",
      background: WHITE, border: `1px solid ${BORDER}`,
      borderRadius: 8, padding: "4px 10px", minWidth: 64,
    }}>
      <span style={{ fontSize: 10, color: MUTED, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.4 }}>{label}</span>
      <span style={{ fontSize: 12, color: NAVY, fontWeight: 800, marginTop: 1 }}>{value}</span>
    </span>
  );
}

// ── ReviewForm ────────────────────────────────────────────────────────────────
function ReviewForm({
  wineId,
  existing,
  onSaved,
  onDeleted,
  wineTipo,
  wineCor,
}: {
  wineId: string;
  existing: WineReview | null;
  onSaved: (r: WineReview) => void;
  onDeleted: () => void;
  wineTipo?: string | null;
  wineCor?: string | null;
}) {
  const [nota, setNota]       = useState(existing ? String(existing.nota) : "");
  const [corpo, setCorpo]     = useState(existing?.corpo ?? "");
  const [acidez, setAcidez]   = useState(existing?.acidez ?? "");
  const [taninos, setTaninos] = useState(existing?.taninos ?? "");
  const [potEvol, setPotEvol] = useState(existing?.potencial_evolucao ?? "");
  const [resenha, setResenha] = useState(existing?.resenha ?? "");
  const [saving, setSaving]   = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing]   = useState(!existing);

  const showTaninos = wineTipo === "Vinho" && (wineCor === "Tinto" || wineCor === "Laranja");

  const selStyle: React.CSSProperties = {
    flex: 1, padding: "8px 10px", border: `1px solid ${BORDER}`, borderRadius: 8,
    fontSize: 13, fontFamily: "inherit", color: NAVY, outline: "none", background: WHITE, cursor: "pointer",
  };

  const handleSave = async () => {
    const n = parseInt(nota, 10);
    if (isNaN(n) || n < 0 || n > 100) { alert("Informe uma nota entre 0 e 100."); return; }
    setSaving(true);
    const result = await submitWineReview(wineId, n, {
      resenha: resenha.trim() || undefined,
      corpo: corpo || undefined,
      acidez: acidez || undefined,
      taninos: showTaninos && taninos ? taninos : undefined,
      potencial_evolucao: potEvol || undefined,
    });
    if (result) { onSaved(result); setEditing(false); }
    else alert("Erro ao salvar avaliação. Tente novamente.");
    setSaving(false);
  };

  const handleCancel = () => {
    setNota(String(existing!.nota));
    setCorpo(existing!.corpo ?? "");
    setAcidez(existing!.acidez ?? "");
    setTaninos(existing!.taninos ?? "");
    setPotEvol(existing!.potencial_evolucao ?? "");
    setResenha(existing!.resenha ?? "");
    setEditing(false);
  };

  // ── View mode ──────────────────────────────────────────────────────────────
  if (existing && !editing) {
    return (
      <div style={{ background: BG, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 16, marginTop: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div style={{ fontWeight: 700, color: NAVY, fontSize: 14 }}>
            <Icon name="check" size={16} style={{ marginRight: 6 }} />Sua avaliação — <span style={{ color: GOLD }}>{existing.nota}/100</span>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => setEditing(true)}
              style={{ padding: "5px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", border: `1px solid ${BORDER}`, background: WHITE, color: NAVY }}>
              <Icon name="pencil" size={16} style={{ marginRight: 6 }} />Editar
            </button>
            <button
              onClick={async () => {
                if (!confirm("Excluir sua avaliação?")) return;
                setDeleting(true);
                const ok = await deleteMyWineReview(wineId);
                if (ok) onDeleted();
                setDeleting(false);
              }}
              disabled={deleting}
              style={{ padding: "5px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", border: "1px solid #dc2626", background: WHITE, color: "#dc2626" }}>
              {deleting ? "…" : "🗑️"}
            </button>
          </div>
        </div>
        {/* Sensory badges */}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: existing.resenha ? 10 : 0 }}>
          <SensoryBadge label="Corpo" value={existing.corpo} />
          <SensoryBadge label="Acidez" value={existing.acidez} />
          {existing.taninos && <SensoryBadge label="Taninos" value={existing.taninos} />}
          <SensoryBadge label="Evolução" value={existing.potencial_evolucao} />
        </div>
        {existing.resenha && <p style={{ margin: 0, fontSize: 13, color: NAVY, lineHeight: 1.5 }}>{existing.resenha}</p>}
      </div>
    );
  }

  // ── Edit mode ──────────────────────────────────────────────────────────────
  return (
    <div style={{ background: BG, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 16, marginTop: 16 }}>
      <div style={{ fontWeight: 800, color: NAVY, fontSize: 14, marginBottom: 14 }}>
        {existing ? "✏️ Editar avaliação" : "⭐ Análise Sensorial"}
      </div>

      {/* Nota */}
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 14 }}>
        <label style={{ fontSize: 13, color: MUTED, fontWeight: 600, whiteSpace: "nowrap" }}>Nota (0–100)</label>
        <input aria-label="0–100" type="number" min={0} max={100} value={nota}
          onChange={(e) => setNota(e.target.value)}
          style={{ width: 72, padding: "7px 10px", border: `1px solid ${BORDER}`, borderRadius: 8, fontSize: 15, fontWeight: 800, fontFamily: "inherit", color: NAVY, outline: "none", background: WHITE, textAlign: "center" }}
          placeholder="0–100" />
      </div>

      {/* Sensory selects */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: MUTED, marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.4 }}>Corpo</div>
          <select value={corpo} onChange={(e) => setCorpo(e.target.value)} style={{ ...selStyle, color: corpo ? NAVY : MUTED }}>
            <option value="">—</option>
            {CORPO_OPTS.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: MUTED, marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.4 }}>Acidez</div>
          <select value={acidez} onChange={(e) => setAcidez(e.target.value)} style={{ ...selStyle, color: acidez ? NAVY : MUTED }}>
            <option value="">—</option>
            {ACIDEZ_OPTS.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
        {showTaninos && (
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: MUTED, marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.4 }}>Taninos</div>
            <select value={taninos} onChange={(e) => setTaninos(e.target.value)} style={{ ...selStyle, color: taninos ? NAVY : MUTED }}>
              <option value="">—</option>
              {TANINOS_OPTS.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
        )}
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: MUTED, marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.4 }}>Evolução</div>
          <select value={potEvol} onChange={(e) => setPotEvol(e.target.value)} style={{ ...selStyle, color: potEvol ? NAVY : MUTED }}>
            <option value="">—</option>
            {POTEVOL_OPTS.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
      </div>

      {/* Resenha */}
      <textarea aria-label="Notas de degustação — aromas, paladar, retrogusto…" value={resenha} onChange={(e) => setResenha(e.target.value)}
        placeholder="Notas de degustação — aromas, paladar, retrogusto…"
        rows={3}
        style={{ width: "100%", padding: "10px 12px", border: `1px solid ${BORDER}`, borderRadius: 8, fontSize: 13, fontFamily: "inherit", color: NAVY, outline: "none", background: WHITE, resize: "vertical", boxSizing: "border-box" }} />

      <div style={{ display: "flex", gap: 8, marginTop: 10, justifyContent: "flex-end" }}>
        {existing && (
          <button onClick={handleCancel}
            style={{ padding: "8px 18px", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer", border: `1px solid ${BORDER}`, background: WHITE, color: MUTED }}>
            Cancelar
          </button>
        )}
        <button onClick={handleSave} disabled={saving || !nota}
          style={{ padding: "8px 22px", borderRadius: 8, fontSize: 13, fontWeight: 800, cursor: "pointer", border: "none", background: GOLD, color: WHITE, opacity: (saving || !nota) ? 0.6 : 1 }}>
          {saving ? "Salvando…" : "💾 Salvar"}
        </button>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function WineDetailPage() {
  const { t, i18n } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { user, session } = useAuth();

  const [wine, setWine]       = useState<Wine | null>(null);
  const [reviews, setReviews] = useState<WineReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [importerCompanyId, setImporterCompanyId] = useState<string | null>(null);
  const [showRateModal, setShowRateModal] = useState(false);

  // Load wine + reviews
  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchWineById(id).then((data) => {
      if (data) {
        setWine({ ...data.wine, scores: data.wine.scores ?? [] });
        setReviews(data.reviews);
        // Look up importer company page
        if (data.wine.importador) {
          supabase
            .from("company_pages")
            .select("id")
            .ilike("name", `%${data.wine.importador}%`)
            .limit(1)
            .maybeSingle()
            .then(({ data: cpData }) => {
              if (cpData?.id) setImporterCompanyId(cpData.id);
            });
        }
      }
      setLoading(false);
    });
  }, [id]);

  const myReview = session
    ? reviews.find((r) => !r.is_official && r.reviewer_id === user?.id) ?? null
    : null;

  const officialReviews = reviews.filter((r) => r.is_official);
  const communityReviews = reviews.filter((r) => !r.is_official);

  if (loading) {
    return (
      <AppShell>
        <div style={{ textAlign: "center", padding: 80, color: MUTED }}><Icon name="hourglass" size={16} style={{ marginRight: 6 }} />Carregando…</div>
      </AppShell>
    );
  }

  if (!wine) {
    return (
      <AppShell>
        <div style={{ textAlign: "center", padding: 80 }}>
          <div style={{ fontSize: 40 }}>🍷</div>
          <p style={{ fontWeight: 700, color: NAVY }}>{t("wine_pg_not_found")}</p>
          <button
            onClick={() => setLocation("/app/vinhos")}
            style={{ marginTop: 12, padding: "10px 24px", borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer", border: "none", background: NAVY, color: WHITE }}
          >
            ← Voltar ao hub
          </button>
        </div>
      </AppShell>
    );
  }

  const topScore = wine.scores.find((s) => s.is_official)?.nota;

  return (
    <AppShell>
      <div style={{ maxWidth: 720, margin: "0 auto", padding: "0 0 80px" }}>

        {/* ── Back ── */}
        <div style={{ padding: "16px 24px 0" }}>
          <button
            onClick={() => setLocation("/app/vinhos")}
            style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, fontSize: 13, fontWeight: 600, padding: 0, display: "flex", alignItems: "center", gap: 5 }}
          >
            ← Avaliações de Vinhos
          </button>
        </div>

        {/* ── Wine Header ── */}
        <div style={{ background: WHITE, margin: "12px 24px 0", borderRadius: 16, border: `1px solid ${BORDER}`, padding: 24 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <div style={{ flex: 1 }}>
              <h1 style={{ margin: "0 0 4px", fontSize: 22, fontWeight: 900, color: NAVY }}>
                {wine.nome}
              </h1>
              <p style={{ margin: "0 0 12px", fontSize: 14, color: MUTED }}>
                {wine.produtor}{wine.safra ? ` · ${wine.safra}` : ""}
              </p>

              {/* Meta pills */}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
                {wine.pais && (
                  <span style={{ fontSize: 14 }}>
                    {flag(wine.pais)} <span style={{ fontSize: 12, color: MUTED }}>{wine.pais}{wine.regiao ? ` · ${wine.regiao}` : ""}</span>
                  </span>
                )}
                {wine.tipo && (
                  <span style={{ fontSize: 12, fontWeight: 700, color: GOLD, background: GOLD + "18", borderRadius: 6, padding: "3px 8px" }}>
                    {wine.tipo}{wine.cor ? ` · ${wine.cor}` : ""}
                  </span>
                )}
                {wine.denominacao && (
                  <span style={{ fontSize: 12, color: MUTED, fontStyle: "italic" }}><Icon name="clipboard" size={16} style={{ marginRight: 6 }} />{wine.denominacao}</span>
                )}
                {wine.uva && (
                  <span style={{ fontSize: 12, color: MUTED }}><Icon name="grape" size={16} style={{ marginRight: 6 }} />{wine.uva}</span>
                )}
                {wine.teor_alcoolico && (
                  <span style={{ fontSize: 12, color: MUTED }}>🍾 {wine.teor_alcoolico}</span>
                )}
                {wine.preco_real != null && (
                  <span style={{ fontSize: 12, color: MUTED }}>
                    R$ {fmtNumber(wine.preco_real, { minimumFractionDigits: 2 }, i18n.language)}
                  </span>
                )}
              </div>

              {/* Scores */}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {wine.scores.map((s) => <ScorePill key={s.source} score={s} />)}
              </div>

              {/* {t("wine_pg_rate_btn")} CTA */}
              {session && (
                <div style={{ marginTop: 14 }}>
                  <button
                    onClick={() => setShowRateModal(true)}
                    style={{
                      padding: "9px 20px", borderRadius: 10, fontSize: 13, fontWeight: 800,
                      cursor: "pointer", border: "none", fontFamily: "inherit",
                      background: myReview ? GOLD : NAVY,
                      color: WHITE,
                    }}
                  >
                    {myReview ? `✅ Minha nota: ${myReview.nota}/100` : `⭐ ${t("wine_pg_rate_btn")} este vinho`}
                  </button>
                </div>
              )}
            </div>

            {topScore != null && (
              <div style={{
                minWidth: 72, textAlign: "center", background: GOLD, borderRadius: 14,
                padding: "10px 14px", flexShrink: 0,
              }}>
                <div style={{ fontSize: 28, fontWeight: 900, color: WHITE, lineHeight: 1 }}>
                  {Math.round(topScore)}
                </div>
                <div style={{ fontSize: 10, color: WHITE + "cc", fontWeight: 600, marginTop: 2 }}>pts</div>
              </div>
            )}
          </div>

          {/* Technical data grid */}
          {(wine.amadurecimento || wine.nivel_doçura || wine.potencial_guarda || wine.temperatura_servico || wine.harmonizacao) && (
            <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${BORDER}` }}>
              <p style={{ margin: "0 0 10px", fontSize: 11, fontWeight: 800, color: MUTED, textTransform: "uppercase", letterSpacing: 0.8 }}>
                Dados Técnicos
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 20px" }}>
                {wine.amadurecimento && (
                  <div><span style={{ fontSize: 11, color: MUTED }}>🪵 Amadurecimento</span><br/>
                    <span style={{ fontSize: 13, color: NAVY, fontWeight: 600 }}>{wine.amadurecimento}</span></div>
                )}
                {wine.nivel_doçura && (
                  <div><span style={{ fontSize: 11, color: MUTED }}>🍬 Nível de doçura</span><br/>
                    <span style={{ fontSize: 13, color: NAVY, fontWeight: 600 }}>{wine.nivel_doçura}</span></div>
                )}
                {wine.potencial_guarda && (
                  <div><span style={{ fontSize: 11, color: MUTED }}><Icon name="hourglass" size={16} style={{ marginRight: 6 }} />Potencial de guarda</span><br/>
                    <span style={{ fontSize: 13, color: NAVY, fontWeight: 600 }}>{wine.potencial_guarda}</span></div>
                )}
                {wine.temperatura_servico && (
                  <div><span style={{ fontSize: 11, color: MUTED }}>🌡️ Temperatura de serviço</span><br/>
                    <span style={{ fontSize: 13, color: NAVY, fontWeight: 600 }}>{wine.temperatura_servico}</span></div>
                )}
                {wine.harmonizacao && (
                  <div style={{ gridColumn: "1 / -1" }}><span style={{ fontSize: 11, color: MUTED }}>🍽️ Harmonização</span><br/>
                    <span style={{ fontSize: 13, color: NAVY, fontWeight: 600 }}>{wine.harmonizacao}</span></div>
                )}
              </div>
            </div>
          )}

          {/* Importer row */}
          {wine.importador && (
            <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${BORDER}`, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
              <span style={{ fontSize: 13, color: MUTED }}><Icon name="building" size={16} style={{ marginRight: 6 }} />Importado por <strong style={{ color: NAVY }}>{wine.importador}</strong></span>
              {importerCompanyId && (
                <button
                  onClick={() => setLocation(`/app/empresa/${importerCompanyId}`)}
                  style={{
                    padding: "8px 18px", borderRadius: 10, fontSize: 13, fontWeight: 700,
                    cursor: "pointer", border: `1px solid ${GOLD}`, background: GOLD + "12",
                    color: NAVY,
                  }}
                >
                  Ver empresa no ibhub →
                </button>
              )}
            </div>
          )}
        </div>

        {/* ── Official Evaluations ── */}
        {officialReviews.length > 0 && (
          <div style={{ margin: "20px 24px 0" }}>
            <h2 style={{ fontSize: 14, fontWeight: 800, color: MUTED, textTransform: "uppercase", letterSpacing: 0.8, margin: "0 0 12px" }}>
              <Icon name="medal" size={16} style={{ marginRight: 6 }} />Avaliações Oficiais
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {officialReviews.map((rev) => (
                <div key={rev.id} style={{ background: WHITE, border: `1px solid ${GOLD}44`, borderRadius: 14, padding: 18 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                    <div>
                      <span style={{ fontWeight: 800, fontSize: 14, color: NAVY }}><Icon name="medal" size={16} style={{ marginRight: 6 }} />{rev.source}</span>
                      {rev.tasting_date && (
                        <span style={{ fontSize: 11, color: MUTED, marginLeft: 8 }}>
                          {fmtDate(rev.tasting_date, { year: "numeric", month: "short" }, i18n.language)}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 24, fontWeight: 900, color: GOLD }}>{rev.nota}<span style={{ fontSize: 12, color: MUTED, fontWeight: 400 }}>/100</span></div>
                  </div>
                  {rev.resenha && (
                    <p style={{ margin: "0 0 8px", fontSize: 13, color: NAVY, lineHeight: 1.6 }}>{rev.resenha}</p>
                  )}
                  {rev.source_url && (
                    <a href={rev.source_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: GOLD, textDecoration: "none", fontWeight: 600 }}>
                      Leia a resenha completa →
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Community Reviews ── */}
        <div style={{ margin: "24px 24px 0" }}>
          <h2 style={{ fontSize: 14, fontWeight: 800, color: MUTED, textTransform: "uppercase", letterSpacing: 0.8, margin: "0 0 12px" }}>
            <Icon name="users" size={16} style={{ marginRight: 6 }} />Avaliações da Comunidade
            {communityReviews.length > 0 && (
              <span style={{ fontSize: 13, color: MUTED, fontWeight: 400, textTransform: "none", letterSpacing: 0, marginLeft: 6 }}>
                ({communityReviews.length})
              </span>
            )}
          </h2>

          {/* CTA nudge — full form is in the header modal */}
          {!session && (
            <div style={{ background: BG, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 16, textAlign: "center", marginBottom: 16 }}>
              <p style={{ margin: 0, fontSize: 13, color: MUTED }}>
                <a href="/login" style={{ color: GOLD, fontWeight: 700 }}>Entre na sua conta</a> para avaliar este vinho.
              </p>
            </div>
          )}
          {session && !myReview && (
            <div style={{ background: BG, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 14, textAlign: "center", marginBottom: 16 }}>
              <p style={{ margin: 0, fontSize: 13, color: MUTED }}>
                Use o botão <strong style={{ color: NAVY }}><Icon name="star" size={16} style={{ marginRight: 6 }} />{t("wine_pg_rate_btn")} este vinho</strong> acima para registrar sua nota.
              </p>
            </div>
          )}

          {/* Community list */}
          {communityReviews.length === 0 ? (
            <p style={{ fontSize: 13, color: MUTED, textAlign: "center", padding: "24px 0" }}>
              Nenhuma avaliação da comunidade ainda. Seja o primeiro!
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 16 }}>
              {communityReviews.map((rev) => (
                <div key={rev.id} style={{ background: WHITE, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 14 }}>
                  <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 6 }}>
                    <Avt src={rev.reviewer?.avatar_url} name={rev.reviewer?.full_name ?? "?"} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 13, color: NAVY }}>{rev.reviewer?.full_name ?? "Usuário"}</div>
                      <div style={{ fontSize: 11, color: MUTED }}>{timeAgo(rev.created_at, i18n.language)}</div>
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 900, color: NAVY }}>
                      {rev.nota}<span style={{ fontSize: 11, color: MUTED, fontWeight: 400 }}>/100</span>
                    </div>
                  </div>
                  {rev.resenha && (
                    <p style={{ margin: 0, fontSize: 13, color: NAVY, lineHeight: 1.5 }}>{rev.resenha}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

      {/* ── Rate Modal ── */}
      {showRateModal && wine && (
        <div
          onClick={() => setShowRateModal(false)}
          style={{
            position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.45)",
            zIndex: 1100, display: "flex", alignItems: "center", justifyContent: "center",
            padding: "24px 16px",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: WHITE, borderRadius: 22, width: "100%",
              maxWidth: 500, maxHeight: "90vh", overflowY: "auto", padding: 24,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: NAVY }}>
                {myReview ? t("wine_pg_edit_review") : `⭐ ${t("wine_pg_rate_btn")} este vinho`}
              </h2>
              <button
                onClick={() => setShowRateModal(false)}
                style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, color: MUTED, padding: "0 4px" }}
              >
                ×
              </button>
            </div>
            <p style={{ margin: "0 0 4px", fontSize: 13, color: MUTED }}>
              {wine.nome} — {wine.produtor}
            </p>
            <ReviewForm
              wineId={wine.id}
              existing={myReview}
              wineTipo={wine.tipo}
              wineCor={wine.cor}
              onSaved={(saved) => {
                setReviews((prev) => {
                  const without = prev.filter((r) => r.id !== saved.id);
                  return [saved, ...without];
                });
                setShowRateModal(false);
              }}
              onDeleted={() => {
                setReviews((prev) => prev.filter((r) => r.reviewer_id !== user?.id));
                setShowRateModal(false);
              }}
            />
          </div>
        </div>
      )}
    </AppShell>
  );
}
