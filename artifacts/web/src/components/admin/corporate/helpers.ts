import type { CorporatePlanId, CorporateTerms } from "@/services/corporateContracts";

const planNames: Record<string, string> = {};
export function registerPlanNames(list: { id: string; name: string }[]) { for (const p of list) planNames[p.id] = p.name; }
export const planLabel = (id: string) => planNames[id] ?? id;
export const intervalLabel = (i: string) => (i === "year" ? "ano" : "mês");

export interface FormState {
  company_name: string; financial_contact_name: string; financial_contact_email: string;
  plan_id: CorporatePlanId | ""; seat_count: string; unit_price: string; discount: string;
  billing_interval: "month" | "year"; starts_at: string; ends_at: string; commercial_terms: string;
}
export const emptyForm = (): FormState => ({
  company_name: "", financial_contact_name: "", financial_contact_email: "", plan_id: "",
  seat_count: "", unit_price: "", discount: "0", billing_interval: "month",
  starts_at: "", ends_at: "", commercial_terms: "",
});

const pad = (n: number) => String(n).padStart(2, "0");
export function isoToLocal(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const centsToInput = (c: number) => `${Math.floor(c / 100)},${pad(c % 100)}`;
export function bpsToInput(b: number) {
  const f = b % 100;
  return `${Math.floor(b / 100)}${f ? "," + pad(f).replace(/0$/, "") : ""}`;
}
export function formFromTerms(t: CorporateTerms): FormState {
  return {
    company_name: t.company_name, financial_contact_name: t.financial_contact_name,
    financial_contact_email: t.financial_contact_email, plan_id: t.plan_id,
    seat_count: String(t.seat_count), unit_price: centsToInput(t.unit_price_cents),
    discount: bpsToInput(t.discount_bps), billing_interval: t.billing_interval,
    starts_at: isoToLocal(t.starts_at), ends_at: isoToLocal(t.ends_at),
    commercial_terms: t.commercial_terms ?? "",
  };
}

export const MAX_UNIT_CENTS = 100_000_000;
/** Strict pt-BR money: "1.234,56", "1234,5", "1234", or plain "149.90". Zero allowed. */
export function parseMoneyToCents(raw: string): number | null {
  const s = raw.trim().replace(/^R\$\s*/, "");
  let m: RegExpMatchArray | null;
  let whole: string, frac = "";
  if ((m = s.match(/^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/))) { whole = m[1].replace(/\./g, ""); frac = m[2] ?? ""; }
  else if ((m = s.match(/^(\d+)\.(\d{1,2})$/))) { whole = m[1]; frac = m[2]; }
  else return null;
  if (whole.length > 10) return null;
  const c = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(c) && c >= 0 && c <= MAX_UNIT_CENTS ? c : null;
}
export function parseBps(raw: string): number | null {
  const m = raw.trim().match(/^(\d{1,3})(?:[.,](\d{1,2}))?\s*%?$/);
  if (!m) return null;
  const b = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return b >= 0 && b <= 10000 ? b : null;
}

/** gross = seats*unit; total = floor((gross*(10000-bps)+5000)/10000), exact with BigInt. */
export function calcTotals(seats: number, unitCents: number, bps: number) {
  const gross = BigInt(seats) * BigInt(unitCents);
  const total = (gross * BigInt(10000 - bps) + 5000n) / 10000n;
  return { gross, total };
}
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export function fmtCents(c: number | bigint) {
  const n = BigInt(c);
  const neg = n < 0n; const a = neg ? -n : n;
  const whole = (a / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg ? "-" : ""}R$ ${whole},${pad(Number(a % 100n))}`;
}
export const fmtMoneyApprox = (n: number) => brl.format(n);
export function fmtDateTime(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}
export const fmtBps = (b: number) => `${bpsToInput(b)}%`;

export type FormErrors = Partial<Record<keyof FormState, string>>;
export function validateForm(f: FormState): { errors: FormErrors; terms?: CorporateTerms } {
  const e: FormErrors = {};
  const company = f.company_name.trim();
  if (!company) e.company_name = "Informe o nome da empresa.";
  else if (company.length < 2 || company.length > 200) e.company_name = "Entre 2 e 200 caracteres.";
  const contact = f.financial_contact_name.trim();
  if (contact.length < 2 || contact.length > 200) e.financial_contact_name = "Entre 2 e 200 caracteres.";
  const email = f.financial_contact_email.trim();
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.financial_contact_email = "E-mail inválido.";
  if (!f.plan_id) e.plan_id = "Escolha um plano.";
  const seats = /^\d+$/.test(f.seat_count.trim()) ? Number(f.seat_count.trim()) : NaN;
  if (!(seats >= 1 && seats <= 1000)) e.seat_count = "Inteiro entre 1 e 1000.";
  const unit = parseMoneyToCents(f.unit_price);
  if (unit === null) e.unit_price = "Valor em reais, ex.: 149,90 (0 a 1.000.000,00), sem sinal ou notação científica.";
  const bps = parseBps(f.discount);
  if (bps === null) e.discount = "Percentual de 0 a 100, até 2 casas.";
  const s = new Date(f.starts_at), en = new Date(f.ends_at);
  if (!f.starts_at || Number.isNaN(s.getTime())) e.starts_at = "Informe o início.";
  if (!f.ends_at || Number.isNaN(en.getTime())) e.ends_at = "Informe o fim.";
  else if (!e.starts_at && en <= s) e.ends_at = "O fim deve ser posterior ao início.";
  if (f.commercial_terms.trim().length > 2000) e.commercial_terms = "Máximo de 2000 caracteres.";
  if (Object.keys(e).length || unit === null || bps === null || !f.plan_id) return { errors: e };
  return {
    errors: e,
    terms: {
      company_name: company, financial_contact_name: contact, financial_contact_email: email,
      plan_id: f.plan_id, seat_count: seats, unit_price_cents: unit, discount_bps: bps,
      billing_interval: f.billing_interval, starts_at: s.toISOString(), ends_at: en.toISOString(),
      commercial_terms: f.commercial_terms.trim(),
    },
  };
}

// ---- pending (possibly ambiguous) mutation persistence ----
export interface PendingAttempt {
  kind: "create" | "revise" | "activate"; contractId?: string; expectedVersion?: number;
  terms: CorporateTerms; key: string; at: string; ambiguous?: boolean;
}
const skey = (uid: string) => `ibhub.corporate.pending.${uid}`;
export function loadPending(uid: string): PendingAttempt | null {
  try { const r = sessionStorage.getItem(skey(uid)); return r ? JSON.parse(r) as PendingAttempt : null; } catch { return null; }
}
/** Returns false when the payload could not be persisted (caller must NOT send). */
export function savePending(uid: string, p: PendingAttempt): boolean {
  try {
    sessionStorage.setItem(skey(uid), JSON.stringify(p));
    return sessionStorage.getItem(skey(uid)) !== null;
  } catch { return false; }
}
export function clearPending(uid: string) { try { sessionStorage.removeItem(skey(uid)); } catch { /* noop */ } }
export const DEFINITIVE_STATUSES = [400, 401, 403, 404, 409, 413, 422];
