import { useTranslation } from "react-i18next";
import { useLocation } from "wouter";
import { Building2 } from "lucide-react";
import { usePendingCorporateInvitations } from "@/hooks/usePendingCorporateInvitations";

const GOLD = "#c9a84c", NAVY = "#0d1b2a", WHITE = "#ffffff", BORDER = "#e8e8e3", MUTED = "#7a8494";

/** Personal-mode only. Navigates to the invitations page; never accepts. */
export function CorporateInvitationBanner({ userId }: { userId?: string | null }) {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const { items, error, refresh } = usePendingCorporateInvitations(userId);

  if (items.length > 0) {
    return (
      <button
        type="button"
        onClick={() => setLocation("/convites-corporativos")}
        style={{ display: "flex", gap: 12, alignItems: "flex-start", width: "100%", textAlign: "left", marginTop: 14, padding: "14px 16px", background: `${GOLD}14`, border: `1px solid ${GOLD}55`, borderRadius: 14, cursor: "pointer", fontFamily: "inherit" }}
      >
        <span style={{ width: 36, height: 36, borderRadius: "50%", background: GOLD, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Building2 size={18} color={WHITE} />
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 14, fontWeight: 800, color: NAVY }}>{t("corp_banner_title")}</span>
          <span style={{ display: "block", fontSize: 13, color: MUTED, lineHeight: 1.45, margin: "2px 0 8px" }}>{t("corp_banner_body")}</span>
          <span style={{ fontSize: 13, fontWeight: 700, color: GOLD }}>{t("corp_banner_cta")}</span>
        </span>
      </button>
    );
  }
  if (error) {
    return (
      <div style={{ marginTop: 10, padding: "8px 4px", display: "flex", gap: 8, alignItems: "center", fontSize: 12, color: MUTED, borderTop: `1px solid ${BORDER}` }}>
        <span>{t("corp_banner_error")}</span>
        <button type="button" onClick={() => void refresh()} style={{ background: "none", border: "none", padding: 0, color: GOLD, fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>{t("corp_banner_retry")}</button>
      </div>
    );
  }
  return null;
}
