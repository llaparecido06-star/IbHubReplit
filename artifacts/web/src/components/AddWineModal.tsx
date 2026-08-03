/**
 * AddWineModal — shared modal for adding a wine to the personal cellar.
 * Used by both AdegaPage and WineHubPage.
 */
import React, { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { addWineEntry, updateWineEntry, WineEntry } from "@/services/api";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";

type WineStatus = "adega" | "consumido" | "presenteado" | "wishlist";

export const STATUS_OPTIONS: { key: WineStatus; label: string }[] = [
  { key: "adega",       label: "Na Adega"     },
  { key: "consumido",   label: "Consumido"    },
  { key: "presenteado", label: "Presenteado"  },
  { key: "wishlist",    label: "Wishlist"     },
];

export const emptyWineForm = () => ({
  name:          "",
  producer:      "",
  vintage:       "",
  region:        "",
  country:       "",
  grape:         "",
  ean:           "",
  qty:           "1",
  price:         "",
  buy_date:      "",
  drink_by:      "",
  storage:       "",
  notes:         "",
  aroma:         "",
  sabor:         "",
  harmonizacao:  "",
  score_100:     "" as string,
  rating:        0,
  status:        "adega" as WineStatus,
  is_private:    true,
});

function StarRating({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div style={{ display: "flex", gap: 4 }}>
      {[1, 2, 3, 4, 5].map((s) => (
        <span
          key={s}
          onClick={() => onChange(s)}
          style={{ fontSize: 22, cursor: "pointer", color: s <= value ? GOLD : "#e8eaed" }}
        >★</span>
      ))}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "10px 14px",
  border: "1px solid #e8eaed", borderRadius: 10,
  fontSize: 14, outline: "none",
  backgroundColor: "#fff", boxSizing: "border-box",
  fontFamily: "inherit",
};
const reqInputStyle: React.CSSProperties = { ...inputStyle, border: `1px solid ${GOLD}` };

function parseDateBR(str: string): string | null {
  if (!str.trim()) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(str.trim())) return str.trim();
  const parts = str.trim().split("/");
  if (parts.length === 3) {
    const [d, m, y] = parts;
    if (d && m && y && y.length === 4) return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  return null;
}

interface Props {
  /** Pre-filled wine to edit; null for new entry */
  editingWine?: WineEntry | null;
  onClose: () => void;
  /** Called with the saved/updated entry after success */
  onSaved: (entry: WineEntry) => void;
}

export function AddWineModal({ editingWine = null, onClose, onSaved }: Props) {
  const { user } = useAuth();

  const [form, setForm] = useState(() =>
    editingWine
      ? {
          name:         editingWine.name,
          producer:     editingWine.producer     ?? "",
          vintage:      editingWine.vintage      ?? "",
          region:       editingWine.region       ?? "",
          country:      editingWine.country      ?? "",
          grape:        editingWine.grape        ?? "",
          ean:          editingWine.ean          ?? "",
          qty:          String(editingWine.qty),
          price:        editingWine.price != null ? String(editingWine.price) : "",
          buy_date:     editingWine.buy_date  ? editingWine.buy_date.split("T")[0]  : "",
          drink_by:     editingWine.drink_by  ? editingWine.drink_by.split("T")[0]  : "",
          storage:      editingWine.storage      ?? "",
          notes:        editingWine.notes        ?? "",
          aroma:        editingWine.aroma        ?? "",
          sabor:        editingWine.sabor        ?? "",
          harmonizacao: editingWine.harmonizacao ?? "",
          score_100:    editingWine.score_100 != null ? String(editingWine.score_100) : "",
          rating:       editingWine.rating,
          status:       editingWine.status as WineStatus,
          is_private:   editingWine.is_private,
        }
      : emptyWineForm()
  );

  const [saving, setSaving] = useState(false);

  const canSave =
    form.name.trim().length > 0 &&
    form.grape.trim().length > 0 &&
    form.vintage.trim().length > 0 &&
    form.ean.trim().length > 0;

  const handleSave = async () => {
    if (!form.name.trim())    { alert("Informe o nome do vinho."); return; }
    if (!form.grape.trim())   { alert("Informe a uva/casta do vinho."); return; }
    if (!form.vintage.trim()) { alert("Informe a safra do vinho."); return; }
    if (!form.ean.trim())     { alert("Informe o EAN/código de barras do vinho."); return; }
    if (!user?.id) return;

    const buyDate = parseDateBR(form.buy_date);
    const drinkBy = parseDateBR(form.drink_by);
    if (form.buy_date.trim() && !buyDate) { alert("Data de compra inválida. Use dd/mm/aaaa."); return; }
    if (form.drink_by.trim() && !drinkBy) { alert("'Beber até' inválido. Use dd/mm/aaaa."); return; }

    setSaving(true);
    try {
      if (editingWine) {
        const patch: Partial<WineEntry> = {
          name: form.name.trim(), producer: form.producer.trim() || null,
          vintage: form.vintage.trim() || null, region: form.region.trim() || null,
          country: form.country.trim() || null, grape: form.grape.trim() || null,
          ean: form.ean.trim() || null, qty: Math.max(1, parseInt(form.qty) || 1),
          price: form.price.trim() ? parseFloat(form.price.replace(",", ".")) : null,
          buy_date: buyDate, drink_by: drinkBy, storage: form.storage.trim() || null,
          notes: form.notes.trim() || null, aroma: form.aroma.trim() || null,
          sabor: form.sabor.trim() || null, harmonizacao: form.harmonizacao.trim() || null,
          score_100: form.score_100 ? Math.max(0, Math.min(100, parseInt(form.score_100) || 0)) : null,
          rating: form.rating, status: form.status, is_private: form.is_private,
        };
        const ok = await updateWineEntry(editingWine.id, patch);
        if (ok) { onSaved({ ...editingWine, ...patch } as WineEntry); onClose(); }
        else alert("Não foi possível atualizar o vinho. Tente novamente.");
      } else {
        const entry = await addWineEntry({
          user_id: user.id,
          name: form.name.trim(), producer: form.producer.trim() || null,
          vintage: form.vintage.trim() || null, region: form.region.trim() || null,
          country: form.country.trim() || null, grape: form.grape.trim() || null,
          ean: form.ean.trim() || null, qty: Math.max(1, parseInt(form.qty) || 1),
          price: form.price.trim() ? parseFloat(form.price.replace(",", ".")) : null,
          buy_date: buyDate, drink_by: drinkBy, storage: form.storage.trim() || null,
          notes: form.notes.trim() || null, aroma: form.aroma.trim() || null,
          sabor: form.sabor.trim() || null, harmonizacao: form.harmonizacao.trim() || null,
          score_100: form.score_100 ? Math.max(0, Math.min(100, parseInt(form.score_100) || 0)) : null,
          rating: form.rating, status: form.status, is_private: form.is_private,
        });
        if (entry) { onSaved(entry); onClose(); }
        else alert("Não foi possível salvar o vinho. Tente novamente.");
      }
    } catch {
      alert("Erro inesperado. Tente novamente.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed", inset: 0,
        backgroundColor: "rgba(0,0,0,0.45)",
        zIndex: 1000, display: "flex",
        alignItems: "flex-end", justifyContent: "center",
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: "#fff", borderRadius: "22px 22px 0 0",
          width: "100%", maxWidth: 700,
          maxHeight: "90vh", overflowY: "auto",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky header */}
        <div style={{
          padding: "24px 28px", borderBottom: "1px solid #e8eaed",
          display: "flex", justifyContent: "space-between", alignItems: "center",
          position: "sticky", top: 0, backgroundColor: "#fff",
        }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: NAVY }}>
            {editingWine ? "Editar Vinho" : "Adicionar à minha adega"}
          </h2>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, color: "#aaa" }}>✕</button>
        </div>

        {/* Form body */}
        <div style={{ padding: "24px 28px 40px", display: "flex", flexDirection: "column", gap: 12 }}>
          <small style={{ color: GOLD, fontSize: 11 }}>* Campos obrigatórios</small>

          <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder="Nome do vinho *" style={reqInputStyle} />

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <input value={form.grape} onChange={(e) => setForm((f) => ({ ...f, grape: e.target.value }))}
              placeholder="Uva/Casta *" style={reqInputStyle} />
            <input value={form.vintage} onChange={(e) => setForm((f) => ({ ...f, vintage: e.target.value }))}
              placeholder="Safra *" style={reqInputStyle} />
          </div>

          <input value={form.ean} onChange={(e) => setForm((f) => ({ ...f, ean: e.target.value }))}
            placeholder="EAN / Código de Barras *" style={reqInputStyle} />

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <input value={form.producer} onChange={(e) => setForm((f) => ({ ...f, producer: e.target.value }))}
              placeholder="Produtor" style={inputStyle} />
            <input value={form.country} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
              placeholder="País" style={inputStyle} />
          </div>

          <input value={form.region} onChange={(e) => setForm((f) => ({ ...f, region: e.target.value }))}
            placeholder="Região" style={inputStyle} />

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <input value={form.qty} onChange={(e) => setForm((f) => ({ ...f, qty: e.target.value }))}
              placeholder="Quantidade" type="number" style={inputStyle} />
            <input value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
              placeholder="Preço de compra (R$)" style={inputStyle} />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, color: "#8a93a2", display: "block", marginBottom: 4 }}>Data de compra</label>
              <input value={form.buy_date} onChange={(e) => setForm((f) => ({ ...f, buy_date: e.target.value }))}
                placeholder="dd/mm/aaaa" style={inputStyle} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#8a93a2", display: "block", marginBottom: 4 }}>Beber até</label>
              <input value={form.drink_by} onChange={(e) => setForm((f) => ({ ...f, drink_by: e.target.value }))}
                placeholder="dd/mm/aaaa" style={inputStyle} />
            </div>
          </div>

          <input value={form.storage} onChange={(e) => setForm((f) => ({ ...f, storage: e.target.value }))}
            placeholder="Local de armazenamento" style={inputStyle} />

          <textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            placeholder="Notas de degustação" rows={3}
            style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />

          {/* Sensorial */}
          <div style={{ borderTop: "1px solid #e8eaed", paddingTop: 12, marginTop: 4 }}>
            <label style={{ fontSize: 13, fontWeight: 700, color: NAVY, display: "block", marginBottom: 10 }}>
              Avaliação Sensorial
            </label>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <input value={form.aroma} onChange={(e) => setForm((f) => ({ ...f, aroma: e.target.value }))}
                placeholder="Aroma (ex: frutado, floral, amadeirado)" style={inputStyle} />
              <input value={form.sabor} onChange={(e) => setForm((f) => ({ ...f, sabor: e.target.value }))}
                placeholder="Sabor / Paladar (ex: encorpado, taninos macios)" style={inputStyle} />
              <input value={form.harmonizacao} onChange={(e) => setForm((f) => ({ ...f, harmonizacao: e.target.value }))}
                placeholder="Harmonização (ex: carnes vermelhas, queijos)" style={inputStyle} />
              <input value={form.score_100}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, "").slice(0, 3);
                  setForm((f) => ({ ...f, score_100: v }));
                }}
                placeholder="Pontuação 0–100" inputMode="numeric" style={inputStyle} />
            </div>
          </div>

          {/* Star rating */}
          <div>
            <label style={{ fontSize: 13, fontWeight: 600, color: NAVY, display: "block", marginBottom: 8 }}>Avaliação:</label>
            <StarRating value={form.rating} onChange={(v) => setForm((f) => ({ ...f, rating: v }))} />
          </div>

          {/* Status */}
          <div>
            <label style={{ fontSize: 13, fontWeight: 600, color: NAVY, display: "block", marginBottom: 8 }}>Status:</label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {STATUS_OPTIONS.map((s) => (
                <button key={s.key} onClick={() => setForm((f) => ({ ...f, status: s.key }))}
                  style={{
                    padding: "6px 14px", borderRadius: 20, fontSize: 13, cursor: "pointer",
                    border: `1px solid ${form.status === s.key ? GOLD : "#e8eaed"}`,
                    backgroundColor: form.status === s.key ? GOLD : "#fff",
                    color: form.status === s.key ? "#fff" : "#555",
                    fontWeight: form.status === s.key ? 700 : 500,
                  }}
                >{s.label}</button>
              ))}
            </div>
          </div>

          {/* Privacy toggle */}
          <button onClick={() => setForm((f) => ({ ...f, is_private: !f.is_private }))}
            style={{ display: "flex", alignItems: "center", gap: 8, background: "none", border: "none", cursor: "pointer", fontSize: 13, color: "#555" }}>
            {form.is_private ? "🔒" : "👁️"}
            {form.is_private ? "Apenas para você" : "Visível para conexões"}
          </button>

          {/* Submit */}
          <button
            onClick={handleSave}
            disabled={saving || !canSave}
            style={{
              padding: "14px 0", borderRadius: 12,
              fontSize: 15, fontWeight: 800,
              border: "none", cursor: saving || !canSave ? "not-allowed" : "pointer",
              backgroundColor: saving || !canSave ? "#ccc" : GOLD,
              color: "#fff", marginTop: 8,
              opacity: !canSave ? 0.7 : 1,
            }}
          >
            {saving ? "Salvando..." : editingWine ? "✓ Atualizar Vinho" : "✓ Salvar na Adega"}
          </button>
        </div>
      </div>
    </div>
  );
}
