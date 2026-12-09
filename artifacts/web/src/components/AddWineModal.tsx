/**
 * AddWineModal — shared modal for adding a wine to the personal cellar.
 * Used by both AdegaPage and WineHubPage.
 */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import { addWineEntry, updateWineEntry, WineEntry } from "@/services/api";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";

type WineStatus = "adega" | "consumido" | "presenteado" | "wishlist";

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
  const { t } = useTranslation();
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

  // Status options inside component so t() works
  const STATUS_OPTIONS: { key: WineStatus; label: string }[] = [
    { key: "adega",       label: t("add_wine_status_adega")      },
    { key: "consumido",   label: t("add_wine_status_consumido")  },
    { key: "presenteado", label: t("add_wine_status_presenteado")},
    { key: "wishlist",    label: t("add_wine_status_wishlist")   },
  ];

  const canSave =
    form.name.trim().length > 0 &&
    form.grape.trim().length > 0 &&
    form.vintage.trim().length > 0 &&
    form.ean.trim().length > 0;

  const handleSave = async () => {
    if (!form.name.trim())    { alert(t("add_wine_err_name")); return; }
    if (!form.grape.trim())   { alert(t("add_wine_err_grape")); return; }
    if (!form.vintage.trim()) { alert(t("add_wine_err_vintage")); return; }
    if (!form.ean.trim())     { alert(t("add_wine_err_ean")); return; }
    if (!user?.id) return;

    const buyDate = parseDateBR(form.buy_date);
    const drinkBy = parseDateBR(form.drink_by);
    if (form.buy_date.trim() && !buyDate) { alert(t("add_wine_err_buy_date")); return; }
    if (form.drink_by.trim() && !drinkBy) { alert(t("add_wine_err_drink_by")); return; }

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
        else alert(t("add_wine_err_update"));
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
        else alert(t("add_wine_err_save"));
      }
    } catch {
      alert(t("add_wine_err_unexpected"));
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
            {editingWine ? t("add_wine_title_edit") : t("add_wine_title_add")}
          </h2>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, color: "#aaa" }}>✕</button>
        </div>

        {/* Form body */}
        <div style={{ padding: "24px 28px 40px", display: "flex", flexDirection: "column", gap: 12 }}>
          <small style={{ color: GOLD, fontSize: 11 }}>{t("add_wine_required_fields")}</small>

          <input aria-label={t("add_wine_ph_name")} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            placeholder={t("add_wine_ph_name")} style={reqInputStyle} />

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <input aria-label={t("add_wine_ph_grape")} value={form.grape} onChange={(e) => setForm((f) => ({ ...f, grape: e.target.value }))}
              placeholder={t("add_wine_ph_grape")} style={reqInputStyle} />
            <input aria-label={t("add_wine_ph_vintage")} value={form.vintage} onChange={(e) => setForm((f) => ({ ...f, vintage: e.target.value }))}
              placeholder={t("add_wine_ph_vintage")} style={reqInputStyle} />
          </div>

          <input aria-label={t("add_wine_ph_ean")} value={form.ean} onChange={(e) => setForm((f) => ({ ...f, ean: e.target.value }))}
            placeholder={t("add_wine_ph_ean")} style={reqInputStyle} />

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <input aria-label={t("add_wine_ph_producer")} value={form.producer} onChange={(e) => setForm((f) => ({ ...f, producer: e.target.value }))}
              placeholder={t("add_wine_ph_producer")} style={inputStyle} />
            <input aria-label={t("add_wine_ph_country")} value={form.country} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
              placeholder={t("add_wine_ph_country")} style={inputStyle} />
          </div>

          <input aria-label={t("add_wine_ph_region")} value={form.region} onChange={(e) => setForm((f) => ({ ...f, region: e.target.value }))}
            placeholder={t("add_wine_ph_region")} style={inputStyle} />

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <input aria-label={t("add_wine_ph_qty")} value={form.qty} onChange={(e) => setForm((f) => ({ ...f, qty: e.target.value }))}
              placeholder={t("add_wine_ph_qty")} type="number" style={inputStyle} />
            <input aria-label={t("add_wine_ph_price")} value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
              placeholder={t("add_wine_ph_price")} style={inputStyle} />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, color: "#8a93a2", display: "block", marginBottom: 4 }}>{t("add_wine_label_buy_date")}</label>
              <input aria-label={t("add_wine_ph_date")} value={form.buy_date} onChange={(e) => setForm((f) => ({ ...f, buy_date: e.target.value }))}
                placeholder={t("add_wine_ph_date")} style={inputStyle} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "#8a93a2", display: "block", marginBottom: 4 }}>{t("add_wine_label_drink_by")}</label>
              <input aria-label={t("add_wine_ph_date")} value={form.drink_by} onChange={(e) => setForm((f) => ({ ...f, drink_by: e.target.value }))}
                placeholder={t("add_wine_ph_date")} style={inputStyle} />
            </div>
          </div>

          <input aria-label={t("add_wine_ph_storage")} value={form.storage} onChange={(e) => setForm((f) => ({ ...f, storage: e.target.value }))}
            placeholder={t("add_wine_ph_storage")} style={inputStyle} />

          <textarea aria-label={t("add_wine_ph_notes")} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            placeholder={t("add_wine_ph_notes")} rows={3}
            style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }} />

          {/* Sensorial */}
          <div style={{ borderTop: "1px solid #e8eaed", paddingTop: 12, marginTop: 4 }}>
            <label style={{ fontSize: 13, fontWeight: 700, color: NAVY, display: "block", marginBottom: 10 }}>
              {t("add_wine_label_sensorial")}
            </label>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <input aria-label={t("add_wine_ph_aroma")} value={form.aroma} onChange={(e) => setForm((f) => ({ ...f, aroma: e.target.value }))}
                placeholder={t("add_wine_ph_aroma")} style={inputStyle} />
              <input aria-label={t("add_wine_ph_sabor")} value={form.sabor} onChange={(e) => setForm((f) => ({ ...f, sabor: e.target.value }))}
                placeholder={t("add_wine_ph_sabor")} style={inputStyle} />
              <input aria-label={t("add_wine_ph_harmonizacao")} value={form.harmonizacao} onChange={(e) => setForm((f) => ({ ...f, harmonizacao: e.target.value }))}
                placeholder={t("add_wine_ph_harmonizacao")} style={inputStyle} />
              <input aria-label={t("add_wine_ph_score")} value={form.score_100}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, "").slice(0, 3);
                  setForm((f) => ({ ...f, score_100: v }));
                }}
                placeholder={t("add_wine_ph_score")} inputMode="numeric" style={inputStyle} />
            </div>
          </div>

          {/* Star rating */}
          <div>
            <label style={{ fontSize: 13, fontWeight: 600, color: NAVY, display: "block", marginBottom: 8 }}>{t("add_wine_label_rating")}</label>
            <StarRating value={form.rating} onChange={(v) => setForm((f) => ({ ...f, rating: v }))} />
          </div>

          {/* Status */}
          <div>
            <label style={{ fontSize: 13, fontWeight: 600, color: NAVY, display: "block", marginBottom: 8 }}>{t("add_wine_label_status")}</label>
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
            {form.is_private ? t("add_wine_private") : t("add_wine_public")}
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
            {saving ? t("add_wine_btn_saving") : editingWine ? t("add_wine_btn_update") : t("add_wine_btn_save")}
          </button>
        </div>
      </div>
    </div>
  );
}

// Re-export STATUS_OPTIONS for consumers that need the raw keys
export const STATUS_OPTIONS: { key: WineStatus; label: string }[] = [
  { key: "adega",       label: "Na Adega"     },
  { key: "consumido",   label: "Consumido"    },
  { key: "presenteado", label: "Presenteado"  },
  { key: "wishlist",    label: "Wishlist"     },
];
