import { useTranslation, useLocation, Avatar, ConnectBtn, type SuggestedProfile } from "./DemoRuntime";
const GOLD = "#c9a84c", NAVY = "#0d1b2a", WHITE = "#ffffff", BORDER = "#e8e8e3", MUTED = "#7a8494";
export function SuggestionsPanel({ suggestions, onConnect, onFollow, viewingAsCompany }: {
  suggestions: SuggestedProfile[];
  onConnect: (id: string) => void;
  onFollow?: (id: string, isCurrentlyFollowing: boolean) => void;
  viewingAsCompany?: boolean;
}) {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  if (!suggestions.length) return null;
  const goTo = (s: SuggestedProfile) => setLocation(s.is_company ? `/app/empresa/${s.id}` : `/app/usuario/${s.id}`);
  return (
    <div style={{
      backgroundColor: WHITE,
      border: `1px solid ${BORDER}`,
      borderRadius: 14,
      padding: "16px",
      marginBottom: 14,
    }}>
      <h3 style={{ fontSize: 15, fontWeight: 800, color: NAVY, marginBottom: 14, margin: "0 0 14px" }}>
        {t("feed_people_you_know")}
      </h3>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {suggestions.map((s) => (
          <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div onClick={() => goTo(s)} style={{ cursor: "pointer", flexShrink: 0 }}>
              <Avatar src={s.avatar_url} name={s.full_name} size={44} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div onClick={() => goTo(s)} style={{ fontSize: 14, fontWeight: 700, color: NAVY, lineHeight: 1.3, cursor: "pointer" }}>{s.full_name}</div>
              {s.headline && <div style={{ fontSize: 12, color: MUTED, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: 1 }}>{s.headline}</div>}
              {s.company_match ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 10, fontWeight: 700, color: "#1a56db", background: "#1a56db15", borderRadius: 6, padding: "1px 6px", marginTop: 2 }}>
                  {t("feed_same_company")}
                </span>
              ) : s.match_score > 0 ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 10, fontWeight: 700, color: GOLD, background: `${GOLD}18`, borderRadius: 6, padding: "1px 6px", marginTop: 2 }}>
                  {s.match_score > 1 ? t("feed_areas_match_plural", { n: s.match_score }) : t("feed_areas_match", { n: s.match_score })}
                </span>
              ) : null}
            </div>
            <ConnectBtn profile={s} onConnect={onConnect} onFollow={onFollow} viewingAsCompany={viewingAsCompany} />
          </div>
        ))}
      </div>
    </div>
  );
}
