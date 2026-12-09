import { useTranslation } from "react-i18next";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { getCachedSession } from "@/lib/supabase";
import i18n from "@/i18n";
import { fmtDateTime } from "@/lib/formatLocale";

const lang = i18n.language;

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const DARK = "#111827";
const BORDER = "#2a2f3a";
const MUTED = "#9aa0a8";

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined) ??
  `${window.location.origin.replace(/:\d+$/, "")}/api`;

// Column mapping from Revista Adega TSV export
const COLUMNS = [
  "Nome",
  "Produtor",
  "Safra",
  "Região",
  "País",
  "Data de Degustação",
  "Link",
  "Nota",
  "Resenha",
  "Teor Alcoólico",
  "Tipo",
  "Importador",
  "Preço Real",
];

function parseTsvCsv(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (!lines.length) return [];
  const first = lines[0];
  const delim = first.includes("\t") ? "\t" : first.includes(";") ? ";" : ",";
  return lines.map((l) => l.split(delim).map((c) => c.trim()));
}

interface ImportResult {
  wines_inserted: number;
  wines_updated: number;
  reviews_inserted: number;
  skipped: number;
}

interface DeleteResult {
  reviews_deleted: number;
  wines_deleted: number;
}

interface HistoryEntry {
  source: string;
  review_count: number;
  wine_count: number;
  latest: string;
}

export default function WineImportPage() {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState("Revista Adega");
  const [preview, setPreview] = useState<string[][]>([]);
  const [headerRow, setHeaderRow] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // History state
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [deleteSource, setDeleteSource] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    setFile(f);
    setResult(null);
    setError(null);
    setPreview([]);
    setHeaderRow([]);

    if (!f) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      const rows = parseTsvCsv(text);
      if (!rows.length) return;
      setHeaderRow(rows[0]);
      setPreview(rows.slice(1, 6)); // first 5 data rows
    };
    reader.readAsText(f, "utf-8");
  };

  const handleSubmit = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const session = await getCachedSession();
      const formData = new FormData();
      formData.append("file", file);
      formData.append("source", source);

      const res = await fetch(`${API_BASE}/wines/import`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
        body: formData,
      });

      const body = await res.json() as ImportResult & { error?: string };
      if (!res.ok) {
        setError(body.error ?? `Erro ${res.status}`);
      } else {
        setResult(body);
      }
    } catch (e) {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const session = await getCachedSession();
      const res = await fetch(`${API_BASE}/wines/import/history`, {
        headers: { Authorization: `Bearer ${session?.access_token ?? ""}` },
      });
      if (res.ok) {
        const body = await res.json() as { history: { source: string; review_count: number; wine_count: number; latest: string }[] };
        setHistory(body.history ?? []);
      }
    } catch { /* silent */ } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  const handleDelete = async (src: string) => {
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      const session = await getCachedSession();
      const res = await fetch(`${API_BASE}/wines/import`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({ source: src }),
      });
      const body = await res.json() as DeleteResult & { error?: string };
      if (!res.ok) setDeleteError(body.error ?? `Erro ${res.status}`);
      else { setDeleteSource(null); await loadHistory(); }
    } catch {
      setDeleteError("Erro de conexão. Tente novamente.");
    } finally {
      setDeleteLoading(false);
    }
  };

  const totalColumns = Math.max(COLUMNS.length, headerRow.length);
  const displayHeaders = headerRow.length ? headerRow : COLUMNS;

  return (
    <AdminShell>
      <div style={{ padding: "32px 24px", maxWidth: 1100, margin: "0 auto" }}>
        {/* Header */}
        <div style={{ marginBottom: 32 }}>
          <h1 style={{ color: GOLD, fontSize: 24, fontWeight: 800, letterSpacing: "-0.5px", margin: "0 0 6px" }}>
            {t("adm_wine_import_title")}
          </h1>
          <p style={{ color: MUTED, fontSize: 14, margin: 0 }}>
            {t("adm_wine_import_desc")}
          </p>
        </div>

        {/* Config card */}
        <div style={{ background: DARK, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 24, marginBottom: 24 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-end" }}>
            {/* Source label */}
            <div style={{ flex: "0 0 260px" }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: GOLD, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 8 }}>
                {t("adm_source_label")}
              </label>
              <input aria-label="Ex: Revista Adega"
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Ex: Revista Adega"
                style={{
                  width: "100%", boxSizing: "border-box",
                  background: "#0a0c10", border: `1px solid ${BORDER}`, borderRadius: 8,
                  color: "#fff", fontSize: 14, padding: "10px 14px", outline: "none",
                }}
              />
            </div>

            {/* File input */}
            <div style={{ flex: "1 1 280px" }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: GOLD, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 8 }}>
                {t("adm_file_label")}
              </label>
              <div
                onClick={() => fileInputRef.current?.click()}
                style={{
                  cursor: "pointer",
                  background: "#0a0c10", border: `1.5px dashed ${BORDER}`, borderRadius: 8,
                  padding: "10px 14px", color: file ? "#fff" : MUTED, fontSize: 14,
                  display: "flex", alignItems: "center", gap: 10,
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={GOLD} strokeWidth="1.8">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="17 8 12 3 7 8"/>
                  <line x1="12" y1="3" x2="12" y2="15"/>
                </svg>
                {file ? file.name : t("adm_click_to_select")}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".tsv,.csv,.txt"
                onChange={handleFileChange}
                style={{ display: "none" }}
              />
            </div>

            {/* Submit */}
            <button
              onClick={handleSubmit}
              disabled={!file || loading}
              style={{
                flexShrink: 0,
                background: !file || loading ? "#3a3520" : `linear-gradient(135deg, ${GOLD} 0%, #e0b84a 100%)`,
                color: !file || loading ? "#6a5018" : "#0a0800",
                border: "none", borderRadius: 10, padding: "11px 28px",
                fontSize: 13, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase",
                cursor: !file || loading ? "not-allowed" : "pointer",
                boxShadow: !file || loading ? "none" : "0 4px 18px rgba(201,168,76,0.3)",
              }}
            >
              {loading ? t("adm_importing") : t("adm_import_btn")}
            </button>
          </div>

          {/* Column reference */}
          <div style={{ marginTop: 20 }}>
            <p style={{ color: MUTED, fontSize: 12, margin: "0 0 8px" }}>
              {t("adm_expected_columns")}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {COLUMNS.map((col, i) => (
                <span key={i} style={{ background: "#0a0c10", border: `1px solid ${BORDER}`, borderRadius: 6, padding: "3px 10px", fontSize: 11, color: MUTED }}>
                  {i + 1}. {col}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div style={{ background: "#1a0a0a", border: "1px solid #6b2020", borderRadius: 10, padding: "14px 18px", marginBottom: 20 }}>
            <p style={{ color: "#e05252", fontSize: 14, margin: 0 }}>⚠ {error}</p>
          </div>
        )}

        {/* Result */}
        {result && (
          <div style={{ background: "#0a1a0a", border: "1px solid #1a4d1a", borderRadius: 10, padding: "20px 24px", marginBottom: 20, display: "flex", gap: 32, flexWrap: "wrap" }}>
            <ResultStat label="Vinhos inseridos"   value={result.wines_inserted}   color="#4ade80" />
            <ResultStat label="Vinhos atualizados" value={result.wines_updated}    color={GOLD} />
            <ResultStat label="Avaliações salvas"  value={result.reviews_inserted} color="#60a5fa" />
            <ResultStat label="Linhas ignoradas"   value={result.skipped}          color="#f87171" />
          </div>
        )}

        {/* Preview table */}
        {preview.length > 0 && (
          <div style={{ background: DARK, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 20 }}>
            <p style={{ color: GOLD, fontSize: 13, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", margin: "0 0 14px" }}>
              Prévia — primeiras {preview.length} linhas
            </p>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                <thead>
                  <tr>
                    {displayHeaders.slice(0, totalColumns).map((h, i) => (
                      <th key={i} style={{ textAlign: "left", padding: "8px 12px", color: GOLD, fontWeight: 700, borderBottom: `1px solid ${BORDER}`, whiteSpace: "nowrap" }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.map((row, ri) => (
                    <tr key={ri} style={{ background: ri % 2 === 0 ? "transparent" : "#0a0c10" }}>
                      {Array.from({ length: totalColumns }, (_, ci) => (
                        <td key={ci} style={{ padding: "7px 12px", color: MUTED, borderBottom: `1px solid ${BORDER}20`, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {row[ci] ?? ""}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Histórico de importações ── */}
        <div style={{ marginTop: 48, borderTop: `1px solid ${BORDER}`, paddingTop: 32 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
            <div>
              <h2 style={{ color: GOLD, fontSize: 16, fontWeight: 800, margin: "0 0 4px" }}>
                📋 Histórico de importações
              </h2>
              <p style={{ color: MUTED, fontSize: 13, margin: 0 }}>
                Todas as fontes oficiais importadas via admin. Clique em 🗑️ para remover uma importação.
              </p>
            </div>
            <button
              onClick={loadHistory}
              disabled={historyLoading}
              style={{ background: "none", border: `1px solid ${BORDER}`, borderRadius: 8, color: MUTED, fontSize: 12, padding: "6px 14px", cursor: "pointer" }}
            >
              {historyLoading ? "…" : "↻ Atualizar"}
            </button>
          </div>

          {deleteError && (
            <div style={{ background: "#1a0a0a", border: "1px solid #6b2020", borderRadius: 8, padding: "12px 16px", marginBottom: 16 }}>
              <p style={{ color: "#e05252", fontSize: 13, margin: 0 }}>⚠ {deleteError}</p>
            </div>
          )}

          {historyLoading && !history.length ? (
            <p style={{ color: MUTED, fontSize: 13, textAlign: "center", padding: 32 }}>Carregando…</p>
          ) : !history.length ? (
            <div style={{ background: DARK, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 32, textAlign: "center" }}>
              <p style={{ color: MUTED, fontSize: 14, margin: 0 }}>Nenhuma importação oficial registrada.</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {history.map((entry) => (
                <div
                  key={entry.source}
                  style={{ background: DARK, border: `1px solid ${BORDER}`, borderRadius: 12, padding: "16px 20px", display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}
                >
                  {/* Source name */}
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <div style={{ fontWeight: 800, fontSize: 15, color: "#fff", marginBottom: 2 }}>🏅 {entry.source}</div>
                    <div style={{ fontSize: 11, color: MUTED }}>
                      Última importação: {fmtDateTime(entry.latest, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }, lang)}
                    </div>
                  </div>

                  {/* Stats */}
                  <div style={{ display: "flex", gap: 24 }}>
                    <div style={{ textAlign: "center" }}>
                      <div style={{ fontSize: 20, fontWeight: 900, color: GOLD }}>{entry.wine_count}</div>
                      <div style={{ fontSize: 11, color: MUTED }}>vinhos</div>
                    </div>
                    <div style={{ textAlign: "center" }}>
                      <div style={{ fontSize: 20, fontWeight: 900, color: "#60a5fa" }}>{entry.review_count}</div>
                      <div style={{ fontSize: 11, color: MUTED }}>avaliações</div>
                    </div>
                  </div>

                  {/* Delete action */}
                  {deleteSource === entry.source ? (
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <span style={{ fontSize: 12, color: "#e05252", fontWeight: 600 }}>Confirmar?</span>
                      <button
                        onClick={() => handleDelete(entry.source)}
                        disabled={deleteLoading}
                        style={{ background: "#7a2020", color: "#fff", border: "none", borderRadius: 7, padding: "7px 16px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                      >
                        {deleteLoading ? "…" : "✓ Sim"}
                      </button>
                      <button
                        onClick={() => { setDeleteSource(null); setDeleteError(null); }}
                        style={{ background: "transparent", color: MUTED, border: `1px solid ${BORDER}`, borderRadius: 7, padding: "7px 12px", fontSize: 12, cursor: "pointer" }}
                      >
                        Não
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => { setDeleteSource(entry.source); setDeleteError(null); }}
                      title={`Apagar "${entry.source}"`}
                      style={{ background: "#2a0a0a", color: "#e05252", border: "1px solid #4a1f1f", borderRadius: 8, padding: "8px 14px", fontSize: 13, cursor: "pointer" }}
                    >
                      🗑️
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}

function ResultStat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <div style={{ fontSize: 28, fontWeight: 800, color, lineHeight: 1 }}>{value}</div>
      <div style={{ fontSize: 12, color: MUTED, marginTop: 4 }}>{label}</div>
    </div>
  );
}
