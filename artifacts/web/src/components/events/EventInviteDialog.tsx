import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { CAMPAIGN_URL } from "@/lib/eventInvite/core";
import { getInviteCopy } from "@/lib/eventInvite/copy";

const GOLD = "#D1A859";
const NAVY = "#0d1b2a";

export function EventInviteDialog({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  const { i18n } = useTranslation();
  const c = getInviteCopy(i18n.language);
  return (
    <Dialog open={open} onOpenChange={o => { if (!o) onDismiss(); }}>
      <DialogContent
        aria-label={c.label}
        data-testid="dialog-event-invite"
        className="max-h-[90dvh] overflow-y-auto border-0 p-0 sm:max-w-md"
        style={{ background: NAVY, color: "#fff" }}
      >
        <div style={{ padding: "32px 28px 24px", borderTop: `4px solid ${GOLD}` }}>
          <div style={{ color: GOLD, fontSize: 12, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 10 }}>{c.eyebrow}</div>
          <DialogTitle style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.2, color: "#fff", marginBottom: 12 }}>{c.title}</DialogTitle>
          <DialogDescription style={{ fontSize: 15, lineHeight: 1.55, color: "#d6dbe3", marginBottom: 14 }}>{c.body}</DialogDescription>
          <div style={{ fontSize: 15, fontWeight: 700, color: GOLD, marginBottom: 22 }} data-testid="text-event-invite-when">{c.when}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <a
              href={CAMPAIGN_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onDismiss}
              data-testid="link-event-invite-cta"
              style={{ background: GOLD, color: NAVY, fontWeight: 800, fontSize: 15, textAlign: "center", padding: "13px 16px", borderRadius: 10, textDecoration: "none" }}
            >
              {c.cta}
            </a>
            <button
              type="button"
              onClick={onDismiss}
              data-testid="button-event-invite-dismiss"
              style={{ background: "transparent", color: "#d6dbe3", border: "1px solid rgba(255,255,255,0.25)", borderRadius: 10, padding: "11px 16px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
            >
              {c.dismiss}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
