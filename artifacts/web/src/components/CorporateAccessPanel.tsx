import { useTranslation } from "react-i18next";
import { useCorporateAccess } from "@/hooks/useCorporateAccess";
import { corporateText } from "@/i18n/corporateText";

const NAVY = "#0d1b2a", MUTED = "#7a8494", BORDER = "#e8e8e3", GOLD = "#c9a84c";

/** Read-only corporate membership. No financial contacts or prices are ever shown. */
export function CorporateAccessPanel() {
  const { i18n } = useTranslation();
  const { membership: m, loading, unavailable, refresh } = useCorporateAccess();
  const t = (k: string) => corporateText(i18n.language, k);
  const fmt = (iso: string) => new Date(iso).toLocaleDateString(i18n.language);
  if (!m) {
    if (loading) return null;
    if (!unavailable) return null;
    return (
      <section data-testid="panel-corporate-access" style={{ border: `1px solid ${BORDER}`, borderRadius: 12, padding: 14, background: "#fff", marginBottom: 14, fontSize: 13, color: MUTED }}>
        {t("unavailable")} <button type="button" data-testid="button-retry-corporate" onClick={() => void refresh()} style={{ marginLeft: 6, cursor: "pointer" }}>{t("retry")}</button>
      </section>
    );
  }
  const bar = (label: string, w: { credits_remaining: number; credits_total: number }, id: string) => (
    <div data-testid={`status-corporate-${id}`} style={{ marginTop: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: NAVY, fontWeight: 700 }}>
        <span>{label}</span><span>{w.credits_remaining} {t("of")} {w.credits_total}</span>
      </div>
      <div style={{ height: 6, borderRadius: 3, background: BORDER, marginTop: 4 }}>
        <div style={{ height: 6, borderRadius: 3, background: GOLD, width: `${w.credits_total > 0 ? Math.max(0, Math.min(100, (w.credits_remaining / w.credits_total) * 100)) : 0}%` }} />
      </div>
    </div>
  );
  return (
    <section data-testid="panel-corporate-access" aria-label={t("title")} style={{ border: `1px solid ${BORDER}`, borderRadius: 12, padding: 16, background: "#fff", marginBottom: 14 }}>
      <h2 style={{ fontSize: 16, color: NAVY, margin: "0 0 4px" }}>{t("title")}</h2>
      <p style={{ fontSize: 12, color: MUTED, margin: "0 0 10px" }}>{t("intro")}</p>
      <div style={{ fontSize: 13, color: NAVY, lineHeight: 1.6 }}>
        <div><strong>{t("company")}:</strong> <span data-testid="text-corporate-company">{m.company_name}</span></div>
        <div><strong>{t("plan")}:</strong> {m.plan_name} · {t("seat")} {m.seat_number}</div>
        <div><strong>{t("cycle")}:</strong> {fmt(m.cycle_start)} – {fmt(m.expires_at)}</div>
      </div>
      {bar(t("ai"), m.ai, "ai")}
      {bar(t("reveal"), m.reveal, "reveal")}
    </section>
  );
}
