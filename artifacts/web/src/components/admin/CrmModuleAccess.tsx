import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAdminAccess } from "@/context/AdminAccessContext";
import { getUserModuleAccess, setUserModuleAccess, type MarketModule, type AdminUser } from "@/services/adminApi";
import { CrmAccessHistory } from "./CrmAccessHistory";

export function CrmModuleAccess({ user, onMarketAiChange, iaSaving }: {
  user: AdminUser; onMarketAiChange: () => void; iaSaving: boolean;
}) {
  const { t } = useTranslation();
  const { hasPermission } = useAdminAccess();
  const [grants, setGrants] = useState<MarketModule[] | null>(null);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState<MarketModule | null>(null);
  const lock = useRef(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const load = async () => {
    setError(false);
    try { setGrants(await getUserModuleAccess(user.id)); }
    catch { setError(true); }
  };
  useEffect(() => {
    let active = true;
    getUserModuleAccess(user.id).then(value => { if (active) setGrants(value); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [user.id]);
  const change = async (module: MarketModule) => {
    if (lock.current || !grants) return;
    lock.current = true;
    setSaving(module);
    setError(false);
    try {
      const enabled = !grants.includes(module);
      await setUserModuleAccess(user.id, module, enabled);
      // Reload authoritative state after the mutation, including repeat/retry.
      setGrants(await getUserModuleAccess(user.id));
    } catch { setGrants(null); setError(true); }
    finally { lock.current = false; setSaving(null); setHistoryRevision(value => value + 1); }
  };
  const rows = [
    { key: "ia", label: t("crm_access_ai"), granted: user.market_ai_access_granted, permission: "admin.market_ai" },
    { key: "market", label: t("crm_access_market"), granted: grants?.includes("market"), permission: "admin.market" },
    { key: "presentations", label: t("crm_access_presentations"), granted: grants?.includes("presentations"), permission: "admin.presentation_slides" },
  ] as const;
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="mb-2 text-sm font-bold text-[#0d1b2a]">{t("crm_access_title")}</h3>
      <p className="mb-3 text-xs leading-relaxed text-slate-500">{t("crm_access_hint")}</p>
      {error && <p role="alert" className="mb-3 text-xs text-red-700">
        {t("crm_access_error")} <button type="button" onClick={load} className="underline">{t("adm_registration_email_retry")}</button>
      </p>}
      <div className="divide-y divide-slate-100">
        {rows.map(row => {
          const waiting = row.key === "ia" ? iaSaving : saving === row.key;
          const unavailable = row.key !== "ia" && grants === null;
          return (
            <div key={row.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div><div className="text-sm font-semibold text-[#0d1b2a]">{row.label}</div>
                <div className="mt-1 text-xs text-slate-500">{user.is_admin ? t("crm_access_admin")
                  : unavailable ? t("adm_loading") : row.granted ? t("crm_access_granted") : t("crm_access_default")}</div>
              </div>
              <button type="button" disabled={user.is_admin || !hasPermission(row.permission) || unavailable || saving !== null || iaSaving}
                onClick={() => row.key === "ia" ? onMarketAiChange() : change(row.key)}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50 ${row.granted ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>
                {waiting ? t("adm_saving") : row.granted ? t("crm_access_remove") : t("crm_access_grant")}
              </button>
            </div>
          );
        })}
      </div>
      <CrmAccessHistory userId={user.id}
        revision={`${historyRevision}:${user.market_ai_access_granted}:${iaSaving}`} />
    </section>
  );
}
