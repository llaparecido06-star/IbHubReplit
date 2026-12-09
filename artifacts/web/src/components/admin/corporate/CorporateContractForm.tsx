import { useEffect, useMemo, useRef, useState } from "react";
import type { CorporateCatalog, CorporateTerms } from "@/services/corporateContracts";
import {
  calcTotals, fmtBps, fmtCents, fmtDateTime, intervalLabel, planLabel,
  validateForm, type FormErrors, type FormState,
} from "./helpers";
import { Banner, BORDER, Field, MUTED, NAVY, btn, card, inputStyle } from "./ui";

export function TermsSummary({ terms }: { terms: CorporateTerms }) {
  const { gross, total } = calcTotals(terms.seat_count, terms.unit_price_cents, terms.discount_bps);
  const rows: [string, string][] = [
    ["Empresa", terms.company_name], ["Contato financeiro", `${terms.financial_contact_name} <${terms.financial_contact_email}>`],
    ["Plano", planLabel(terms.plan_id)], ["Licenças", String(terms.seat_count)],
    [`Preço por licença / ${intervalLabel(terms.billing_interval)}`, fmtCents(terms.unit_price_cents)],
    ["Bruto", fmtCents(gross)], ["Desconto", fmtBps(terms.discount_bps)],
    [`Total / ${intervalLabel(terms.billing_interval)}`, fmtCents(total)],
    ["Início", fmtDateTime(terms.starts_at)], ["Fim", fmtDateTime(terms.ends_at)],
    ["Condições", terms.commercial_terms || "—"],
  ];
  return (
    <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "minmax(120px,200px) 1fr", gap: "6px 12px", fontSize: 13 }}>
      {rows.map(([k, v]) => (<div key={k} style={{ display: "contents" }}><dt style={{ color: MUTED }}>{k}</dt><dd style={{ margin: 0, fontWeight: 600, color: NAVY, overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>{v}</dd></div>))}
    </dl>
  );
}

export const DRAFT_NOTICE = "Rascunho: sem cobrança e sem liberação. Nenhum benefício é ativado, nenhum crédito é gerado e as empresas legadas não são alteradas.";

interface Props {
  initial: FormState; mode: "create" | "edit"; baseVersion?: number; currentVersion?: number;
  busy: boolean; sendError: string | null; conflict: boolean;
  onSubmit: (terms: CorporateTerms) => void; onCancel: () => void; onDirty: (d: boolean) => void;
  onReloadCurrent?: () => void;
  catalog: CorporateCatalog | null; catalogError: boolean; onRetryCatalog: () => void;
  savedPlan?: CorporateCatalog[number];
}

export function CorporateContractForm({ initial, mode, baseVersion, currentVersion, busy, sendError, conflict, onSubmit, onCancel, onDirty, onReloadCurrent, catalog, catalogError, onRetryCatalog, savedPlan }: Props) {
  const [f, setF] = useState<FormState>(initial);
  const [step, setStep] = useState<"edit" | "confirm">("edit");
  const [errors, setErrors] = useState<FormErrors>({});
  const initialJson = useRef(JSON.stringify(initial));
  const dirty = JSON.stringify(f) !== initialJson.current;
  const onDirtyRef = useRef(onDirty);
  onDirtyRef.current = onDirty;
  useEffect(() => { onDirtyRef.current(dirty); }, [dirty]);
  useEffect(() => () => onDirtyRef.current(false), []);

  const stale = mode === "edit" && baseVersion !== undefined && currentVersion !== undefined && currentVersion !== baseVersion;
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF(p => ({ ...p, [k]: v }));
  const live = useMemo(() => validateForm(f), [f]);
  const preview = useMemo(() => {
    const t = live.terms;
    return t ? calcTotals(t.seat_count, t.unit_price_cents, t.discount_bps) : null;
  }, [live]);

  const review = () => {
    const r = validateForm(f);
    setErrors(r.errors);
    if (r.terms) setStep("confirm");
  };
  const options = useMemo(() => {
    const l = [...(catalog ?? [])];
    if (mode === "edit" && savedPlan && !l.some(p => p.id === savedPlan.id)) l.push(savedPlan);
    return l;
  }, [catalog, savedPlan, mode]);
  const outOfCatalog = !!savedPlan && !!catalog && !catalog.some(p => p.id === savedPlan.id);
  const selected = options.find(p => p.id === f.plan_id);
  const dis = busy || stale || !catalog;
  const inp = (id: keyof FormState, extra: object = {}) => ({
    id: `cc-${id}`, className: "cc-in", disabled: dis, value: f[id] as string,
    style: inputStyle(!!errors[id]), "aria-invalid": !!errors[id],
    onChange: (e: { target: { value: string } }) => set(id, e.target.value as never), ...extra,
  });

  if (step === "confirm" && live.terms) {
    return (
      <section style={card} aria-label="Confirmação">
        <h2 style={{ fontSize: 16, margin: "0 0 4px", color: NAVY }}>Confirmar {mode === "create" ? "criação do rascunho" : `revisão (base v${baseVersion})`}</h2>
        <p style={{ fontSize: 12, color: MUTED, margin: "0 0 12px" }}>Revise todas as condições antes de enviar. Esta ação gera uma {mode === "create" ? "primeira" : "nova"} revisão imutável.</p>
        <TermsSummary terms={live.terms} />
        <div style={{ margin: "14px 0" }}><Banner tone="info">{DRAFT_NOTICE}</Banner></div>
        {sendError && <div style={{ marginBottom: 12 }}><Banner tone="error">{sendError}</Banner></div>}
        {conflict && onReloadCurrent && <div style={{ marginBottom: 12 }}><button type="button" className="cc-btn" style={btn("primary")} onClick={onReloadCurrent} disabled={busy}>Atualizar contrato atual</button></div>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="cc-btn" style={btn()} disabled={busy} onClick={() => setStep("edit")}>Voltar e editar</button>
          <button type="button" className="cc-btn" style={btn("primary")} disabled={busy || conflict} onClick={() => live.terms && onSubmit(live.terms)}>{busy ? "Enviando..." : "Confirmar e enviar"}</button>
        </div>
      </section>
    );
  }

  return (
    <form style={card} onSubmit={e => { e.preventDefault(); review(); }} aria-label={mode === "create" ? "Novo rascunho" : "Revisar condições"} noValidate>
      <h2 style={{ fontSize: 16, margin: "0 0 4px", color: NAVY }}>{mode === "create" ? "Novo rascunho de contrato" : `Revisar condições (a partir da v${baseVersion})`}</h2>
      <p style={{ fontSize: 12, color: MUTED, margin: "0 0 14px" }}>{DRAFT_NOTICE}</p>
      {stale && (
        <div style={{ marginBottom: 12 }}><Banner tone="warn">O contrato foi atualizado para a v{currentVersion} enquanto você editava (base v{baseVersion}). Seus campos foram preservados, mas o envio está bloqueado.
          {onReloadCurrent && <> <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px", marginLeft: 6 }} onClick={onReloadCurrent}>Descartar edição e carregar versão atual</button></>}</Banner></div>
      )}
      {catalogError && <div style={{ marginBottom: 12 }}><Banner tone="error">Não foi possível carregar o catálogo de planos. <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px", marginLeft: 6 }} onClick={onRetryCatalog}>Tentar novamente</button></Banner></div>}
      <div className="cc-form-grid">
        <Field id="cc-company_name" label="Empresa" error={errors.company_name}><input {...inp("company_name")} maxLength={200} autoComplete="off" /></Field>
        <Field id="cc-plan_id" label="Plano" error={errors.plan_id} hint="Novo contrato ou troca de plano captura o catálogo vigente. Revisões no mesmo plano preservam o snapshot contratado.">
          <select {...inp("plan_id")}><option value="">{catalog ? "Selecione" : "Carregando catálogo..."}</option>{options.map(p => <option key={p.id} value={p.id} disabled={outOfCatalog && p.id === savedPlan?.id && p.id !== initial.plan_id}>{p.name}{outOfCatalog && p.id === savedPlan?.id ? " (fora do catálogo atual)" : ""}</option>)}</select>
        </Field>
        <Field id="cc-financial_contact_name" label="Contato financeiro" error={errors.financial_contact_name}><input {...inp("financial_contact_name")} autoComplete="off" /></Field>
        <Field id="cc-financial_contact_email" label="E-mail financeiro" error={errors.financial_contact_email}><input {...inp("financial_contact_email")} type="email" autoComplete="off" /></Field>
        <Field id="cc-seat_count" label="Licenças (1 a 1000)" error={errors.seat_count}><input {...inp("seat_count")} inputMode="numeric" /></Field>
        <Field id="cc-billing_interval" label="Periodicidade">
          <select {...inp("billing_interval")}><option value="month">Mensal</option><option value="year">Anual</option></select>
        </Field>
        <Field id="cc-unit_price" label={`Preço por licença / ${intervalLabel(f.billing_interval)} (R$)`} error={errors.unit_price} hint="Valor negociado por licença em cada período de cobrança, sem multiplicação automática.">
          <input aria-label="0,00" {...inp("unit_price")} inputMode="decimal" placeholder="0,00" />
        </Field>
        <Field id="cc-discount" label="Desconto (%)" error={errors.discount} hint="Ex.: 10,25 equivale a 1025 pontos-base.">
          <input {...inp("discount")} inputMode="decimal" />
        </Field>
        <Field id="cc-starts_at" label="Início" error={errors.starts_at}><input {...inp("starts_at")} type="datetime-local" /></Field>
        <Field id="cc-ends_at" label="Fim" error={errors.ends_at}><input {...inp("ends_at")} type="datetime-local" /></Field>
      </div>
      {selected && (
        <div style={{ marginTop: 12, padding: "10px 12px", border: `1px dashed ${BORDER}`, borderRadius: 8, fontSize: 12 }}>
          <strong>Catálogo atual (prévia, não salvo):</strong> {selected.name} · {selected.ai_search_credits} buscas IA · {selected.reveal_credits} revelações por licença · entrega {selected.delivery_strategy}
          {selected.features.length > 0 && <> · {selected.features.join(", ")}</>}
          {savedPlan && savedPlan.id === selected.id && JSON.stringify(savedPlan) !== JSON.stringify(selected) && <div style={{ color: "#7a5b0b", marginTop: 4 }}>O catálogo atual difere do snapshot contratado. Uma revisão no mesmo plano preserva as cotas e os benefícios já salvos, mostrados no detalhe do contrato.</div>}
        </div>
      )}
      <div style={{ marginTop: 12 }}>
        <Field id="cc-commercial_terms" label={`Condições adicionais (${f.commercial_terms.length}/2000)`} error={errors.commercial_terms} hint="Não inclua senhas ou credenciais.">
          <textarea {...inp("commercial_terms")} rows={4} maxLength={2000} style={{ ...inputStyle(!!errors.commercial_terms), resize: "vertical" }} />
        </Field>
      </div>
      {preview && live.terms && (
        <div style={{ marginTop: 12, padding: "10px 12px", background: "#f7f5ee", border: `1px solid ${BORDER}`, borderRadius: 8, fontSize: 13 }} aria-live="polite">
          Bruto {fmtCents(preview.gross)} · Total por {intervalLabel(live.terms.billing_interval)} <strong>{fmtCents(preview.total)}</strong> ({fmtBps(live.terms.discount_bps)} de desconto)
        </div>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
        <button type="button" className="cc-btn" style={btn()} disabled={busy} onClick={onCancel}>Cancelar</button>
        <button type="submit" className="cc-btn" style={btn("primary")} disabled={dis}>Revisar e confirmar</button>
      </div>
    </form>
  );
}
