import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAdminAccess } from "@/context/AdminAccessContext";
import { getUserAccessHistory, type AccessAuditEvent, type AccessAuditModule } from "@/services/adminApi";

const modules = [
  { key: "market_ai", permission: "admin.market_ai", label: "crm_access_ai" },
  { key: "market", permission: "admin.market", label: "crm_access_market" },
  { key: "presentations", permission: "admin.presentation_slides", label: "crm_access_presentations" },
] as const;

export function CrmAccessHistory({ userId, revision }: { userId: string; revision: string }) {
  const { t, i18n } = useTranslation();
  const { hasPermission } = useAdminAccess();
  const allowed = modules.filter(module => hasPermission("admin.crm_users") && hasPermission(module.permission));
  const [selected, setSelected] = useState<AccessAuditModule>("market_ai");
  const module = allowed.find(item => item.key === selected)?.key ?? allowed[0]?.key;
  const [events, setEvents] = useState<AccessAuditEvent[] | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const sequence = useRef(0);
  const pending = useRef(false);
  const load = useCallback(async (before?: number) => {
    if (!module) return;
    const request = ++sequence.current;
    pending.current = true;
    setLoading(true);
    setError(false);
    try {
      const data = await getUserAccessHistory(userId, module, before);
      if (request !== sequence.current) return;
      setEvents(previous => before === undefined ? data.events : [...(previous ?? []), ...data.events]);
      setCursor(data.next_cursor);
    } catch {
      if (request !== sequence.current) return;
      // Never present an outage as an empty history.
      setError(true);
      if (before === undefined) { setEvents(null); setCursor(null); }
    } finally {
      if (request === sequence.current) { pending.current = false; setLoading(false); }
    }
  }, [userId, module]);
  useEffect(() => {
    setEvents(null); setCursor(null);
    void load();
    return () => { sequence.current++; pending.current = false; };
  }, [load, revision]);
  // Other administrators can change these grants while the CRM stays open.
  useEffect(() => {
    const refresh = () => { if (!pending.current) void load(); };
    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", refresh); };
  }, [load]);
  if (!module) return null;
  return <div className="mt-4 border-t border-slate-200 pt-4">
    <h4 className="text-sm font-bold text-[#0d1b2a]">{t("crm_history_title")}</h4>
    <p className="my-2 text-xs text-slate-500">{t("crm_history_hint")}</p>
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <label className="text-xs" htmlFor={`history-module-${userId}`}>{t("crm_history_module")}</label>
      <select id={`history-module-${userId}`} value={module}
        onChange={event => setSelected(event.target.value as AccessAuditModule)}
        className="max-w-full rounded-lg border border-slate-200 p-2 text-xs">
        {allowed.map(item => <option key={item.key} value={item.key}>{t(item.label)}</option>)}
      </select>
      <button type="button" disabled={loading} onClick={() => void load()}
        className="rounded-lg border border-slate-200 p-2 text-xs disabled:opacity-50">{t("crm_history_refresh")}</button>
    </div>
    {error && <p role="alert" className="mb-2 text-xs text-red-700">{t("crm_history_error")}</p>}
    {loading && <p role="status" className="mb-2 text-xs text-slate-500">{t("adm_loading")}</p>}
    {events?.length === 0 && <p className="text-xs text-slate-500">{t("crm_history_empty")}</p>}
    {!!events?.length && <ol className="space-y-2">
      {events.map(event => <li key={event.id} className="rounded-lg bg-slate-50 p-3 text-xs">
        <div className="flex flex-wrap justify-between gap-1 font-semibold">
          <span>{t(event.action === "grant" ? "crm_history_grant" : "crm_history_revoke")} · {t(modules.find(item => item.key === event.module)!.label)}</span>
          <time dateTime={event.occurred_at}>{new Date(event.occurred_at).toLocaleString(i18n.language)}</time>
        </div>
        {!event.changed && <p className="mt-1 text-slate-500">{t("crm_history_unchanged")}</p>}
        <p className="mt-1 break-all text-slate-600">{t("crm_history_actor")}: <code>{event.actor_id}</code></p>
      </li>)}
    </ol>}
    {cursor !== null && <button type="button" disabled={loading}
      onClick={() => { if (!pending.current) void load(cursor); }}
      className="mt-3 rounded-lg border border-slate-200 p-2 text-xs disabled:opacity-50">{t("crm_history_more")}</button>}
  </div>;
}
