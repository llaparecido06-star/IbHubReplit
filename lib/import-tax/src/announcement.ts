/** Non-sensitive UI preferences only. Never use user metadata for authorization. */
export const CALCULATOR_NOTICE_KEYS = {
  popup: "ibhub_import_calculator_popup_seen",
  banner: "ibhub_import_calculator_banner_dismissed",
} as const;
export const CALCULATOR_NOTICE_QUERY = "import-calculator";
export const CALCULATOR_FEATURE = "Calculadora de importação pós-reforma";
export type NoticeFlags = { popup: boolean; banner: boolean };
export type NoticeSnapshot = { showPopup: boolean; showBanner: boolean; error: string | null };
export interface CalculatorNoticeApi {
  read(): Promise<NoticeFlags>;
  write(flags: Partial<NoticeFlags>): Promise<void>;
}
const acknowledged = new Map<string, NoticeFlags>();
export function calculatorNoticePeriod(hasFeature: (key: string) => boolean, isAdmin = false) {
  if (!isAdmin && !hasFeature(CALCULATOR_FEATURE)) return null;
  if (isAdmin || hasFeature("mercado:idealbi") || hasFeature("mercado:ano")) return "ano";
  if (hasFeature("mercado:trimestre")) return "trimestre";
  if (hasFeature("mercado:mes")) return "mes";
  return "ano";
}
export function createCalculatorNoticeApi(options: {
  url: string; publicKey: string; token: string; userId: string; fetcher?: typeof fetch;
}): CalculatorNoticeApi {
  const request = async (flags?: Partial<NoticeFlags>) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const data: Record<string, boolean> = {};
      if (flags?.popup) data[CALCULATOR_NOTICE_KEYS.popup] = true;
      if (flags?.banner) data[CALCULATOR_NOTICE_KEYS.banner] = true;
      // Bind every request to this account's captured token, not a mutable auth session.
      const response = await (options.fetcher ?? fetch)(`${options.url}/auth/v1/user`, {
        method: flags ? "PUT" : "GET", signal: controller.signal,
        headers: { apikey: options.publicKey, Authorization: `Bearer ${options.token}`, "Content-Type": "application/json" },
        ...(flags ? { body: JSON.stringify({ data }) } : {}),
      });
      if (!response.ok) throw new Error("notice_request_failed");
      const user = await response.json();
      if (user.id !== options.userId) throw new Error("notice_account_mismatch");
      return {
        popup: user.user_metadata?.[CALCULATOR_NOTICE_KEYS.popup] === true,
        banner: user.user_metadata?.[CALCULATOR_NOTICE_KEYS.banner] === true,
      };
    } finally { clearTimeout(timer); }
  };
  return {
    read: () => request(),
    write: async flags => {
      const saved = await request(flags);
      if ((flags.popup && !saved.popup) || (flags.banner && !saved.banner)) throw new Error("notice_not_saved");
    },
  };
}
export function createCalculatorNoticeController(userId: string, api: CalculatorNoticeApi) {
  let snapshot: NoticeSnapshot = { showPopup: false, showBanner: false, error: null };
  const listeners = new Set<() => void>();
  let loading: Promise<void> | null = null;
  const pending: Partial<NoticeFlags> = {};
  const emit = (patch: Partial<NoticeSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach(listener => listener());
  };
  const remember = (flags: Partial<NoticeFlags>) => {
    const previous = acknowledged.get(userId) ?? { popup: false, banner: false };
    acknowledged.set(userId, { popup: previous.popup || !!flags.popup, banner: previous.banner || !!flags.banner });
  };
  const save = async (flags: Partial<NoticeFlags>) => {
    Object.assign(pending, flags);
    remember(flags);
    try {
      await api.write(flags);
      for (const key of Object.keys(flags) as (keyof NoticeFlags)[]) delete pending[key];
      emit({ error: null });
    } catch {
      emit({ error: "Não foi possível salvar sua preferência. Tente novamente para não repetir o aviso em outro aparelho." });
    }
  };
  const load = () => {
    if (loading) return loading;
    loading = (async () => {
      try {
        const remote = await api.read();
        const local = acknowledged.get(userId) ?? { popup: false, banner: false };
        const popupSeen = remote.popup || local.popup;
        const bannerDismissed = remote.banner || local.banner;
        remember(remote);
        emit({ showPopup: !popupSeen, showBanner: !bannerDismissed, error: null });
        // Acknowledged on presentation, not on every login; banner has its own dismissal.
        // Reconcile uncertain writes before retrying, and batch acknowledgements once.
        if (remote.popup) delete pending.popup;
        if (remote.banner) delete pending.banner;
        if (!popupSeen || (local.popup && !remote.popup)) pending.popup = true;
        if (local.banner && !remote.banner) pending.banner = true;
        if (Object.keys(pending).length) await save({ ...pending });
      } catch {
        emit({ error: "Não foi possível carregar o aviso da calculadora. Tente novamente." });
      }
    })().finally(() => { loading = null; });
    return loading;
  };
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    load,
    closePopup: () => { emit({ showPopup: false }); },
    dismissBanner: () => { emit({ showBanner: false }); void save({ banner: true }); },
  };
}
