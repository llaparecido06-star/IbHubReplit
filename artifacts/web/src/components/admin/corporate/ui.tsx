import type { CSSProperties, ReactNode } from "react";

export const NAVY = "#0d1b2a";
export const GOLD = "#c9a84c";
export const BORDER = "#e5e7eb";
export const MUTED = "#6b7585";
export const WINE = "#722f37";

export const card: CSSProperties = { background: "#fff", border: `1px solid ${BORDER}`, borderRadius: 12, padding: 16 };
export const inputStyle = (bad?: boolean): CSSProperties => ({
  width: "100%", padding: "9px 11px", borderRadius: 8, fontSize: 13, fontFamily: "inherit",
  border: `1.5px solid ${bad ? "#c0392b" : BORDER}`, background: "#fff", color: NAVY,
});
export const btn = (kind: "primary" | "ghost" | "danger" = "ghost"): CSSProperties => ({
  padding: "9px 16px", borderRadius: 8, fontSize: 13, fontWeight: 700, fontFamily: "inherit",
  cursor: "pointer", border: kind === "ghost" ? `1px solid ${BORDER}` : "none",
  background: kind === "primary" ? GOLD : kind === "danger" ? WINE : "#fff",
  color: kind === "primary" ? NAVY : kind === "danger" ? "#fff" : NAVY,
});

export const CORPORATE_CSS = `
.cc-grid{display:grid;grid-template-columns:minmax(280px,360px) 1fr;gap:16px;align-items:start}
.cc-form-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.cc-btn{transition:opacity .15s,transform .15s,background .15s}
.cc-btn:hover:not(:disabled){opacity:.88}
.cc-btn:active:not(:disabled){transform:translateY(1px)}
.cc-btn:disabled{opacity:.5;cursor:not-allowed}
.cc-row{transition:background .15s,border-color .15s}
.cc-row:hover{background:#faf8f1}
.cc-in:focus,.cc-btn:focus-visible,.cc-row:focus-visible{outline:2px solid ${GOLD};outline-offset:1px}
@keyframes cc-pulse{0%,100%{opacity:.5}50%{opacity:1}}
.cc-skel{background:#e9ebef;border-radius:6px;animation:cc-pulse 1.2s ease-in-out infinite}
@media(max-width:860px){.cc-grid{grid-template-columns:1fr}.cc-form-grid{grid-template-columns:1fr}}
`;

export function Field({ label, error, hint, id, children }: { label: string; error?: string; hint?: string; id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} style={{ display: "block", fontSize: 11, fontWeight: 800, letterSpacing: 0.4, color: MUTED, marginBottom: 5, textTransform: "uppercase" }}>{label}</label>
      {children}
      {hint && !error && <div style={{ fontSize: 11, color: MUTED, marginTop: 4 }}>{hint}</div>}
      {error && <div role="alert" style={{ fontSize: 12, color: "#c0392b", marginTop: 4 }}>{error}</div>}
    </div>
  );
}

export function Banner({ tone, children, role }: { tone: "error" | "warn" | "ok" | "info"; children: ReactNode; role?: "alert" | "status" }) {
  const c = { error: ["#fff5f5", "#f0b4b4", "#a82a2a"], warn: ["#fff9eb", "#e8d08a", "#7a5b0b"], ok: ["#f0faf4", "#a8dcb9", "#1d6b3a"], info: ["#f3f6fa", "#cfd8e3", NAVY] }[tone];
  return <div role={role ?? (tone === "error" ? "alert" : "status")} style={{ background: c[0], border: `1px solid ${c[1]}`, color: c[2], borderRadius: 10, padding: "10px 14px", fontSize: 13, lineHeight: 1.45 }}>{children}</div>;
}

export function Chip({ children, color = MUTED }: { children: ReactNode; color?: string }) {
  return <span style={{ fontSize: 10, fontWeight: 800, color, background: color + "18", padding: "2px 8px", borderRadius: 20, whiteSpace: "nowrap", textTransform: "uppercase", letterSpacing: 0.3 }}>{children}</span>;
}
