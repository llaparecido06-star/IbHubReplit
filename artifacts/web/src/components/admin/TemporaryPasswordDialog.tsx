import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { setUserPassword } from "@/services/adminApi";

interface Props {
  user: { id: string; full_name: string | null; email: string | null };
  onClose: () => void;
}

export function TemporaryPasswordDialog({ user, onClose }: Props) {
  const { t } = useTranslation();
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState(false);
  const sending = useRef(false);
  const valid = password.length >= 6 && password.length <= 128 && password === repeat && confirmed;
  const clear = () => { setPassword(""); setRepeat(""); setConfirmed(false); };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid || sending.current || success) return;
    sending.current = true;
    setPending(true);
    setError(false);
    // Clear both input fields before awaiting; never retain the password in
    // success messages, localStorage, query caches, logs or the CRM user list.
    const request = setUserPassword(user.id, password);
    clear();
    try {
      const result = await request;
      setSuccess(result.success);
      setError(!result.success);
    } catch {
      setError(true);
    } finally {
      sending.current = false;
      setPending(false);
    }
  };

  return (
    <Dialog open onOpenChange={open => { if (!open && !pending) { clear(); onClose(); } }}>
      <DialogContent className="max-w-md rounded-xl bg-white text-[#0d1b2a]"
        onEscapeKeyDown={event => { if (pending) event.preventDefault(); }}
        onPointerDownOutside={event => { if (pending) event.preventDefault(); }}>
        <DialogTitle>{t("adm_temp_title")}</DialogTitle>
        <DialogDescription>{t("adm_temp_description")}</DialogDescription>
        <p className="break-words text-sm font-semibold">{user.full_name ?? user.email}</p>
        {success ? (
          <>
            <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{t("adm_temp_success")}</p>
            <button type="button" onClick={onClose} className="rounded-lg bg-[#0d1b2a] p-3 text-sm font-bold text-white">{t("adm_temp_close")}</button>
          </>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4" autoComplete="off">
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{t("adm_temp_error")}</p>}
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t("adm_temp_password")}
              <input type="password" name="temporary-password" autoComplete="new-password"
                value={password} onChange={event => setPassword(event.target.value)}
                required minLength={6} maxLength={128} disabled={pending}
                aria-describedby="temporary-password-hint"
                className="rounded-lg border border-slate-300 p-3 font-normal" autoFocus />
            </label>
            <p id="temporary-password-hint" className="text-xs text-slate-600">{t("adm_temp_hint")}</p>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t("adm_temp_repeat")}
              <input type="password" name="repeat-temporary-password" autoComplete="new-password"
                value={repeat} onChange={event => setRepeat(event.target.value)}
                required minLength={6} maxLength={128} disabled={pending}
                className="rounded-lg border border-slate-300 p-3 font-normal" />
            </label>
            {repeat && password !== repeat && <p role="alert" className="text-sm text-red-700">{t("adm_temp_mismatch")}</p>}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={confirmed} disabled={pending}
                onChange={event => setConfirmed(event.target.checked)} className="mt-1" />
              {t("adm_temp_confirm")}
            </label>
            <div className="flex gap-2">
              <button type="button" disabled={pending} onClick={() => { clear(); onClose(); }}
                className="flex-1 rounded-lg border border-slate-300 p-3 text-sm disabled:opacity-50">{t("adm_cancel")}</button>
              <button type="submit" disabled={!valid || pending}
                className="flex-1 rounded-lg bg-[#0d1b2a] p-3 text-sm font-bold text-white disabled:opacity-50">
                {pending ? t("adm_saving") : t("adm_temp_title")}
              </button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
