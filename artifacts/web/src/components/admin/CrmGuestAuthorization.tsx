import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAdminAccess } from "@/context/AdminAccessContext";
import { authorizeGuestOwner, fetchGuestProgram, setGuestProgram } from "@/services/individualGuest";
import { guestErrorKey, uuidv4 } from "@/services/individualGuestTypes";
import { guestText, guestDate } from "@/i18n/guestText";

function admErr(e: unknown): string {
  const k = guestErrorKey(e);
  return k === "conflict" ? "adm_conflict" : k === "denied" || k === "not_found" ? k : "adm_error";
}

type Source = "new_individual" | "courtesy_explicit";

export function CrmGuestAuthorization({ userId }: { userId: string }) {
  const { i18n } = useTranslation();
  const L = i18n.language;
  const tx = (k: string, v?: Record<string, string | number>) => guestText(L, k, v);
  const { hasPermission } = useAdminAccess();
  // Nominal capabilities only: never inferred from the account having the benefit.
  const allowed = hasPermission("admin.crm_companies") && hasPermission("finance.manage");
  const [program, setProgram] = useState<{ enabled: boolean; opened_at: string | null } | null>(null);
  const [fetchFailed, setFetchFailed] = useState(false);
  const [source, setSource] = useState<Source>("new_individual");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ key: string; error: boolean } | null>(null);
  const keys = useRef<Record<string, string>>({});
  const lock = useRef(false);

  const load = useCallback(async () => {
    setFetchFailed(false);
    try { setProgram(await fetchGuestProgram()); } catch { setProgram(null); setFetchFailed(true); }
  }, []);
  useEffect(() => { if (allowed) void load(); }, [allowed, load]);
  if (!allowed) return null;

  // Same key is reused for an identical retried operation until it succeeds.
  const keyFor = (sig: string) => (keys.current[sig] ??= uuidv4());

  async function toggle() {
    if (!program || lock.current) return;
    const next = !program.enabled;
    if (!window.confirm(tx(next ? "adm_enable_confirm" : "adm_disable_confirm"))) return;
    lock.current = true; setBusy(true); setMsg(null);
    const sig = `program:${next}`;
    try {
      const r = await setGuestProgram(next, keyFor(sig));
      delete keys.current[sig];
      setProgram({ enabled: r.enabled, opened_at: r.opened_at });
    } catch (e) { setMsg({ key: admErr(e), error: true }); } finally { lock.current = false; setBusy(false); }
  }

  async function authorize() {
    const reference = ref.trim();
    if (!program?.enabled || !reference || lock.current) return;
    if (!window.confirm(tx("adm_authorize_confirm"))) return;
    lock.current = true; setBusy(true); setMsg(null);
    const sig = `auth:${userId}:${source}:${reference}`;
    try {
      await authorizeGuestOwner({ owner_user_id: userId, eligibility_source: source, source_reference: reference }, keyFor(sig));
      delete keys.current[sig];
      setRef(""); setMsg({ key: "adm_authorized", error: false });
    } catch (e) { setMsg({ key: admErr(e), error: true }); } finally { lock.current = false; setBusy(false); }
  }

  const field = "mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-[#0d1b2a] disabled:opacity-50";
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="crm-guest-authorization">
      <h3 className="mb-3 text-sm font-bold text-[#0d1b2a]">{tx("adm_title")}</h3>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-slate-600">
        <span className="font-semibold">{tx("adm_program")}:</span>
        <span data-testid="guest-program-state" className="font-bold text-[#0d1b2a]">{program ? tx(program.enabled ? "adm_on" : "adm_off") : tx("loading")}</span>
        {program?.enabled && program.opened_at && <span>{tx("adm_opened", { date: guestDate(L, program.opened_at) })}</span>}
        <button type="button" data-testid="guest-program-toggle" onClick={() => void toggle()} disabled={!program || busy}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0d1b2a] disabled:opacity-50">
          {program?.enabled ? tx("adm_disable") : tx("adm_enable")}
        </button>
        {fetchFailed && <button type="button" onClick={() => void load()} className="text-xs font-bold text-[#8a6d20] underline">{tx("retry")}</button>}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[180px] flex-1 text-xs font-semibold text-slate-600">{tx("adm_source")}
          <select data-testid="guest-source" value={source} onChange={e => setSource(e.target.value as Source)} disabled={busy} className={field}>
            <option value="new_individual">{tx("adm_src_new")}</option>
            <option value="courtesy_explicit">{tx("adm_src_courtesy")}</option>
          </select>
        </label>
        <label className="min-w-[180px] flex-1 text-xs font-semibold text-slate-600">{tx("adm_ref")}
          <input data-testid="guest-reference" value={ref} onChange={e => setRef(e.target.value)} maxLength={120} disabled={busy} autoComplete="off" className={field} />
        </label>
        <button type="button" data-testid="guest-authorize" onClick={() => void authorize()} disabled={busy || !program?.enabled || !ref.trim()}
          className="rounded-lg bg-[#c9a84c] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{tx("adm_authorize")}</button>
      </div>
      <p className="mt-2 text-xs text-slate-500">{tx("adm_ref_hint")}{program && !program.enabled ? ` ${tx("adm_needs_program")}` : ""}</p>
      {msg && <p role={msg.error ? "alert" : "status"} className={`mt-2 text-xs ${msg.error ? "text-red-700" : "text-emerald-700"}`}>{tx(msg.key)}</p>}
    </section>
  );
}
