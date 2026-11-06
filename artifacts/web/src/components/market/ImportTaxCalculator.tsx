import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle, ChevronDown, Info, BarChart3, ArrowRight, SlidersHorizontal, TriangleAlert,
} from "lucide-react";
import {
  FIELDS, SECTIONS, CONTEXT_FIELDS, COST_REFERENCE_NOTE,
  createCalculatorForm, icmsHelp, calculateComparison, formatMoney, COST_RULES, applyCostMode, executiveSummary,
  type CalculatorForm, type LinkedCostKey, type FieldKey, type Scenario,
} from "@workspace/import-tax";
import {
  TAX_TONE as T, SETTINGS, isSettingPending, applySetting, safeCompare, fmtPct, fmtRate,
} from "@workspace/import-tax";

type FieldDef = (typeof FIELDS)[number];
const CORE = FIELDS.filter(f => f.section === "core");
const LINKED_KEYS = new Set<string>(COST_RULES.map(r => r.key));
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${formatMoney(Math.abs(n))}`;
const ADV_SECTIONS = ["costs", "today", "reform", "credits", "sale", "ttd"] as const;

function NumField({ def, value, onChange, help, issue, currency }: {
  def: FieldDef; value: string; onChange: (v: string) => void; help?: string; issue?: string; currency?: ReactNode;
}) {
  const id = `itc-${def.key}`;
  const hint = help ?? ("hint" in def ? def.hint : undefined);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <label htmlFor={id} style={{ fontSize: 12, fontWeight: 700, color: T.navy }}>{def.label}</label>
      <div style={{ display: "flex", gap: 6 }}>
        <input id={id} value={value} onChange={e => onChange(e.target.value)} inputMode="decimal" autoComplete="off"
          aria-invalid={!!issue} aria-describedby={[hint && `${id}-help`, issue && `${id}-error`].filter(Boolean).join(" ") || undefined} data-testid={`input-${def.key}`}
          className="itc-input" style={issue ? { borderColor: T.amberLine, background: "#fffcf3" } : undefined} />
        {currency}
      </div>
      {hint && (
        <span id={`${id}-help`} style={{ fontSize: 11.5, color: T.muted, lineHeight: 1.4 }}>{hint}</span>
      )}
      {issue && (
        <span id={`${id}-error`} role="status" style={{ display: "flex", gap: 5, fontSize: 11.5, color: T.amber, lineHeight: 1.4 }}>
          <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} /> {issue}
        </span>
      )}
    </div>
  );
}

function ScenarioDetail({ s }: { s: Scenario }) {
  const line = (l: { label: string; base: number; rate: number; amount: number }, i: number) => (
    <tr key={i}><td>{l.label}</td><td>{formatMoney(l.base)}</td><td>{fmtRate(l.rate)}</td><td>{formatMoney(l.amount)}</td></tr>
  );
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: T.navy, marginBottom: 6 }}>{s.label} · {s.year}</div>
      <table className="itc-table">
        <thead><tr><th>Tributo na importação</th><th>Base</th><th>Alíq.</th><th>Valor</th></tr></thead>
        <tbody>{s.taxes.length ? s.taxes.map(line) : <tr><td colSpan={4} className="itc-pending-cell">Pendente</td></tr>}</tbody>
      </table>
      <table className="itc-table">
        <thead><tr><th>Tributo na venda</th><th>Base</th><th>Alíq.</th><th>Valor</th></tr></thead>
        <tbody>{s.salesTaxes.length ? s.salesTaxes.map(line) : <tr><td colSpan={4} className="itc-pending-cell">Pendente</td></tr>}</tbody>
      </table>
      <table className="itc-table">
        <thead><tr><th colSpan={2}>Memória</th></tr></thead>
        <tbody>
          {s.trace.map((t, i) => <tr key={i}><td>{t.label}</td><td style={{ textAlign: "right" }}>{formatMoney(t.amount)}</td></tr>)}
          <tr><td>Desembolso</td><td style={{ textAlign: "right" }}>{formatMoney(s.cash)}</td></tr>
          <tr><td>Créditos elegíveis</td><td style={{ textAlign: "right" }}>{formatMoney(s.credits)}</td></tr>
          <tr><td>Custo líquido</td><td style={{ textAlign: "right" }}>{formatMoney(s.netCost)}</td></tr>
        </tbody>
      </table>
    </div>
  );
}

export default function ImportTaxCalculator({ openRequest }: { openRequest?: string } = {}) {
  const [form, setForm] = useState<CalculatorForm>(() => createCalculatorForm());
  const [advanced, setAdvanced] = useState(false);
  const [details, setDetails] = useState(false);
  const { result, error } = useMemo(() => safeCompare(() => calculateComparison(form)), [form]);

  const setField = (k: FieldKey, v: string) => setForm(f => ({ ...f, fields: { ...f.fields, [k]: v } }));
  const issueFor = (k: FieldKey) => result?.issues.find(i => i.field === k)?.message;
  const generalIssues = result?.issues ?? [];
  const pendingSettings = SETTINGS.filter(s => isSettingPending(form, s.key));
  const [confirmPending, setConfirmPending] = useState<number | null>(null);
  const resultsRef = useRef<HTMLElement>(null);
  const navTarget = useRef<null | "results" | { id: string }>(null);
  const [navTick, setNavTick] = useState(0);
  const smooth = () => (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth") as ScrollBehavior;
  // Runs only after an explicit user action (navTick), once the layout has committed.
  useEffect(() => {
    const target = navTarget.current;
    if (!target) return;
    navTarget.current = null;
    const raf = requestAnimationFrame(() => {
      const el = target === "results" ? resultsRef.current : document.getElementById(target.id);
      if (!el) return;
      el.scrollIntoView({ behavior: smooth(), block: "start" });
      el.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [navTick]);
  const [calcOpen, setCalcOpen] = useState(false);
  useEffect(() => {
    if (openRequest) { setCalcOpen(true); navigate({ id: "itc-toggle-calc" }); }
  }, [openRequest]);
  const collapseFromBottom = () => { setCalcOpen(false); navigate({ id: "itc-toggle-calc" }); };
  const navigate = (target: "results" | { id: string }) => { navTarget.current = target; setNavTick(n => n + 1); };
  const openAdvanced = () => { setAdvanced(true); navigate({ id: "itc-advanced" }); };
  const confirm = () => {
    const check = safeCompare(() => calculateComparison({ ...form, reviewed: true }));
    const blocking = check.result?.issues.filter(i => i.scope !== "review") ?? [];
    const count = check.error ? 1 : blocking.length || pendingSettings.length;
    if (count > 0) {
      setConfirmPending(count);
      const coreField = blocking.find(i => i.field && CORE.some(c => c.key === i.field))?.field;
      if (!coreField) setAdvanced(true);
      navigate({ id: coreField ? `itc-${coreField}` : "itc-confirm-pending" });
      return;
    }
    setConfirmPending(null);
    setForm(f => ({ ...f, reviewed: true }));
    setAdvanced(false);
    navigate("results");
  };

  const currencyToggle = (
    <div role="radiogroup" aria-label="Moeda do frete" className="itc-seg">
      {(["USD", "BRL"] as const).map(c => (
        <button key={c} type="button" role="radio" aria-checked={form.freightCurrency === c}
          data-testid={`button-freight-${c}`} onClick={() => setForm(f => ({ ...f, freightCurrency: c }))}
          className={form.freightCurrency === c ? "on" : ""}>{c}</button>
      ))}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} data-testid="import-tax-calculator">
      <style>{CSS}</style>
      <div className="itc-head">
        <span className="itc-head-rings" aria-hidden="true" />
        <div className="itc-head-icon" aria-hidden="true"><BarChart3 size={26} strokeWidth={2.2} /></div>
        <div style={{ flex: 1, minWidth: 220, position: "relative" }}>
          <div className="itc-head-eyebrow">Hoje 2026 vs cenário 2027</div>
          <h2 id="itc-head-title" style={{ margin: "3px 0 0", fontSize: 22, fontWeight: 800, color: "#f5f0e8", letterSpacing: "-0.01em", lineHeight: 1.2 }}>Calculadora de importação</h2>
          <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "#c8cfd9", lineHeight: 1.45, maxWidth: 520 }}>Compare o custo atual com o cenário da reforma e veja o impacto no preço final.</p>
          <ol className="itc-head-steps" aria-label="Etapas da simulação">
            {["Custos da carga", "Tributos", "Preço final"].map((l, i) => (
              <li key={l}><span>{i + 1}</span>{l}</li>
            ))}
          </ol>
        </div>
        <button type="button" id="itc-toggle-calc" className="itc-head-btn" aria-expanded={calcOpen} aria-controls="itc-calc-content"
          onClick={() => setCalcOpen(o => !o)} data-testid="button-toggle-calculator">
          {calcOpen ? "Recolher calculadora" : "Simular minha importação"}
          <ChevronDown size={15} style={{ transform: calcOpen ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
        </button>
      </div>
      <div id="itc-calc-content" className="itc-content" hidden={!calcOpen} aria-labelledby="itc-head-title" data-testid="section-calculator-content">
      <section className="itc-card" data-testid="section-calculator">
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: T.navy }}>Calculadora de importação</h3>
          <span style={{ fontSize: 11.5, color: T.muted }}>Recalcula a cada digitação · valores vazios ficam pendentes, nunca zero</span>
        </div>

        <div className="itc-grid">
          {CORE.map(def => (
            <NumField key={def.key} def={def} value={form.fields[def.key]} onChange={v => setField(def.key, v)}
              issue={issueFor(def.key)}
              help={def.key === "icms" ? icmsHelp(form.icmsMode) : def.key === "freight" ? `Total da carga em ${form.freightCurrency}. Zero precisa ser informado.` : undefined}
              currency={def.key === "freight" ? currencyToggle : undefined} />
          ))}
        </div>

        <button type="button" onClick={() => setAdvanced(a => !a)} aria-expanded={advanced} aria-controls="itc-advanced"
          className="itc-toggle" data-testid="button-toggle-advanced">
          <SlidersHorizontal size={14} /> Ajustar detalhes
          <ChevronDown size={15} style={{ marginLeft: "auto", transform: advanced ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
        </button>
        {advanced && (
          <div id="itc-advanced" className="itc-fade" style={{ display: "flex", flexDirection: "column", gap: 18, paddingTop: 14 }}>
            <div className="itc-grid">
              {SETTINGS.map(s => (
                <div key={s.key} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <label htmlFor={`itc-set-${s.key}`} style={{ fontSize: 12, fontWeight: 700, color: T.navy }}>{s.label}</label>
                  <select id={`itc-set-${s.key}`} value={form[s.key]} className="itc-input" data-testid={`select-${s.key}`}
                    style={isSettingPending(form, s.key) ? { borderColor: T.amberLine, background: "#fffcf3" } : undefined}
                    onChange={e => setForm(f => applySetting(f, s.key, e.target.value))}>
                    {s.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
              ))}
            </div>
            {ADV_SECTIONS.filter(sec => sec !== "ttd" || form.regime === "ttd").map(sec => (
              <fieldset key={sec} style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="itc-legend">{SECTIONS[sec]}</legend>
                {sec === "costs" && <p style={{ fontSize: 12, color: T.muted, margin: "0 0 12px" }}>{COST_REFERENCE_NOTE}</p>}
                {sec === "costs" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 14 }}>
                    {COST_RULES.map(rule => {
                      const mode = form.costModes[rule.key];
                      const line = result?.costs.find(c => c.key === rule.key);
                      const def = FIELDS.find(f => f.key === rule.key)!;
                      return (
                        <div key={rule.key} className="itc-cost" data-testid={`cost-${rule.key}`}>
                          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                            <strong style={{ fontSize: 13, color: T.navy, flex: 1, minWidth: 160 }}>{rule.label}</strong>
                            <select value={mode} className="itc-input" style={{ flex: "0 0 auto", height: 34, fontSize: 12.5 }}
                              aria-label={`Modo de ${rule.label}`} data-testid={`select-cost-${rule.key}`}
                              onChange={e => setForm(f => applyCostMode(f, rule.key as LinkedCostKey, e.target.value as "linked" | "manual"))}>
                              <option value="linked">Vinculado</option>
                              <option value="manual">Total contratado</option>
                            </select>
                          </div>
                          {mode === "linked" ? (
                            <>
                              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
                                <span style={{ color: T.muted }}>{line?.formula ?? rule.formula}</span>
                                <span className={line?.value == null ? "itc-pending-cell" : ""} style={{ fontWeight: 800, color: T.navy, fontVariantNumeric: "tabular-nums" }} data-testid={`text-cost-${rule.key}`}>
                                  {line?.value == null ? "Pendente" : `${line.currency === "USD" ? "US$ " + line.value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : formatMoney(line.value)} estimado`}
                                </span>
                              </div>
                              <div className="itc-grid">
                                {rule.inputs.map(k => {
                                  const d = FIELDS.find(f => f.key === k)!;
                                  return <NumField key={k} def={d} value={form.fields[k]} onChange={v => setField(k, v)} issue={issueFor(k)} />;
                                })}
                              </div>
                            </>
                          ) : (
                            <div className="itc-grid">
                              <NumField def={def} value={form.fields[rule.key]} onChange={v => setField(rule.key, v)} issue={issueFor(rule.key)} />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="itc-grid">
                  {FIELDS.filter(f => f.section === sec && !LINKED_KEYS.has(f.key)).map(def => (
                    <NumField key={def.key} def={def} value={form.fields[def.key]} onChange={v => setField(def.key, v)}
                      issue={issueFor(def.key)}
                      help={def.key === "markup" ? (form.pricingMode === "markup" ? "Acréscimo sobre o custo: custo × (1 + %)." : "Margem sobre faturamento sem tributos por fora. Divisor: 1 − margem − tributos por dentro − comissão.") : undefined} />
                  ))}
                </div>
              </fieldset>
            ))}
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="itc-legend">Origem e enquadramento do II</legend>
              <p style={{ fontSize: 12, color: T.muted }}>Contexto da sua decisão, sem consulta automática de NCM, acordo comercial ou elegibilidade.</p>
              <div className="itc-grid">
                {CONTEXT_FIELDS.map(field => <div key={field.key}>
                  <label htmlFor={`itc-context-${field.key}`} style={{ display: "block", fontSize: 12, marginBottom: 5, color: T.navy }}>{field.label}</label>
                  <input id={`itc-context-${field.key}`} className="itc-input" style={{ width: "100%" }} maxLength={160}
                    value={form.context[field.key]} onChange={e => setForm(f => ({ ...f, context: { ...f.context, [field.key]: e.target.value } }))} />
                </div>)}
              </div>
            </fieldset>
          </div>
        )}

        {pendingSettings.length > 0 && <div className="itc-summary" data-testid="summary-assumptions" role="status">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {pendingSettings.map(s => (
                <span key={s.key} className="itc-chip pend" data-testid={`chip-${s.key}`}>
                  <AlertTriangle size={11} /> {s.label}: pendente
                </span>
            ))}
          </div>
        </div>}

        <div className="itc-confirm">
          <p style={{ margin: 0, fontSize: 12.5, color: T.navy, lineHeight: 1.45 }}>
            Ao confirmar, declaro que revisei as premissas fiscais (alíquotas de exemplo, créditos e ICMS) e entendo que esta é uma projeção gerencial.
          </p>
          {confirmPending !== null && (
            <div id="itc-confirm-pending" tabIndex={-1} className="itc-amber" role="status" data-testid="confirmation-pending">
              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
              <span style={{ flex: 1 }}>{confirmPending === 1 ? "1 pendência" : `${confirmPending} pendências`} antes de ver o resultado. Preencha os campos e premissas destacados em âmbar acima.</span>
            </div>
          )}
          <button type="button" className="itc-primary" onClick={confirm} data-testid="button-confirm-results">
            Confirmar e ver resultado <ArrowRight size={15} />
          </button>
        </div>
      </section>

      <section ref={resultsRef} id="itc-results" tabIndex={-1} style={{ outline: "none" }} className="itc-card" data-testid="section-results" aria-live="polite">
        <h3 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 800, color: T.navy }}>
          Cenário hipotético de 2027 vs Hoje 2026
        </h3>
        {error && <div className="itc-amber"><AlertTriangle size={15} /> Cálculo indisponível no momento: {error}</div>}
        {result && (
          <>
            {result.overPrice && (
              <div className="itc-red" role="alert" data-testid="alert-over-price">
                <TriangleAlert size={17} style={{ flexShrink: 0 }} />
                <div>
                  <strong>Custo projetado acima do seu preço atual</strong>
                  <div style={{ fontSize: 12.5, marginTop: 2 }}>
                    Custo líquido {formatMoney(result.overPrice.projectedCost)}/garrafa vs. preço informado {formatMoney(result.overPrice.currentPrice)}/garrafa — diferença de {formatMoney(result.overPrice.difference)}/garrafa. Teste isolado, não é apuração de lucro.
                  </div>
                </div>
              </div>
            )}
            {result.warnings.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
                {result.warnings.map(w => (
                  <div key={w.code} className="itc-amber" role="status" data-testid={`warning-${w.code}`} style={{ alignItems: "flex-start" }}>
                    <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                    <div style={{ flex: 1 }}><strong>{w.title}</strong><div style={{ fontWeight: 500, marginTop: 2 }}>{w.message}</div></div>
                  </div>
                ))}
              </div>
            )}
            <div className="itc-exec" data-testid="executive-summary">
              {executiveSummary(result, form).map(it => (
                <div key={it.key} className={it.pending ? "itc-exec-item pend" : "itc-exec-item"} data-testid={`executive-${it.key}`}>
                  <div className="itc-legend" style={{ marginBottom: 4 }}>{it.title}</div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: it.pending ? T.amber : T.navy, lineHeight: 1.3 }}>{it.text}</div>
                  <div style={{ fontSize: 11.5, color: T.muted, marginTop: 4, lineHeight: 1.4 }}>{it.detail}</div>
                </div>
              ))}
            </div>
            <button type="button" className="itc-edit" onClick={openAdvanced} data-testid="button-edit-details">
              <SlidersHorizontal size={13} /> Editar detalhes
            </button>
            <p style={{ fontSize: 11.5, color: T.muted, margin: "0 0 10px" }}>Diferenças do cenário hipotético de 2027 em relação a hoje, sob as premissas informadas. Não é economia garantida.</p>
            <div style={{ overflowX: "auto" }}>
              <table className="itc-compare">
                <thead><tr><th></th><th>Hoje</th><th>Reforma</th><th>Diferença</th></tr></thead>
                <tbody>
                  {result.rows.map(r => (
                    <tr key={r.key} data-testid={`row-compare-${r.key}`}>
                      <td>{r.label}</td>
                      <td className={r.today === null ? "pend" : ""}>{r.today === null ? "Pendente" : formatMoney(r.today)}</td>
                      <td className={r.reform === null ? "pend" : ""}>{r.reform === null ? "Pendente" : formatMoney(r.reform)}</td>
                      <td className={r.difference === null ? "pend" : ""}>
                        {r.difference === null ? "Pendente" : <>{r.difference > 0 ? "+" : ""}{formatMoney(r.difference)} <span style={{ color: T.muted, fontWeight: 600 }}>{fmtPct(r.percent)}</span></>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {result.creditEffect && (
              <div className="itc-credit" data-testid="credit-effect">
                <div className="itc-legend" style={{ marginBottom: 6 }}>Efeito da recuperação de créditos na carga</div>
                <div className="itc-credit-row"><span>Variação do caixa (desembolso)</span><b>{signed(result.creditEffect.cashDifference)}</b></div>
                <div className="itc-credit-row"><span>menos variação dos créditos recuperáveis</span><b>{signed(result.creditEffect.creditDifference)}</b></div>
                <div className="itc-credit-row total"><span>= Variação do custo líquido</span><b>{signed(result.creditEffect.netDifference)}</b></div>
                <p style={{ margin: "8px 0 0", fontSize: 11.5, color: T.muted, lineHeight: 1.45 }}>Custo líquido = caixa − créditos. Crédito maior reduz custo, mas não reduz o caixa pago no desembaraço; o efeito depende da recuperação declarada e do prazo real de aproveitamento.</p>
              </div>
            )}
            {result.currentPrice !== null && (
              <div style={{ fontSize: 12, color: "#3d4a5c", marginTop: 12, padding: 12, background: T.paper, borderRadius: 10 }} data-testid="commercial-comparison">
                <strong>Referência comercial separada · preço informado {formatMoney(result.currentPrice)}/garrafa</strong>
                {result.commercialRows.map(row => <p key={row.label} style={{ margin: "6px 0 0" }}>
                  {row.label}: {formatMoney(row.calculated)}/garrafa; diferença {formatMoney(row.difference)} ({fmtPct(row.percent)}).
                </p>)}
                <p style={{ margin: "6px 0 0", color: T.muted }}>Não atribua toda a diferença à reforma: seu preço informado pode usar outro critério comercial.</p>
              </div>
            )}
            {generalIssues.length > 0 && (
              <ul className="itc-issues" data-testid="list-issues">
                {generalIssues.map((i, n) => (
                  <li key={n}><AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 2 }} /> {i.message}</li>
                ))}
              </ul>
            )}
            {result.drivers.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <div className="itc-legend">Principais fatores da diferença</div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "#3d4a5c", lineHeight: 1.6 }}>
                  {result.drivers.map((d, n) => <li key={n}>{d}</li>)}
                </ul>
              </div>
            )}
            <button type="button" onClick={() => setDetails(d => !d)} aria-expanded={details} className="itc-toggle" data-testid="button-toggle-details">
              <Info size={14} /> Ver detalhes do cálculo
              <ChevronDown size={15} style={{ marginLeft: "auto", transform: details ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
            </button>
            {details && (
              <div className="itc-fade" style={{ paddingTop: 12 }}>
                <div className="itc-detail-grid">
                  <ScenarioDetail s={result.today} />
                  <ScenarioDetail s={result.reform} />
                </div>
                {result.assumptions.length > 0 && (
                  <>
                    <div className="itc-legend" style={{ marginTop: 12 }}>Premissas adotadas</div>
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "#3d4a5c", lineHeight: 1.6 }}>
                      {result.assumptions.map((a, n) => <li key={n}>{a}</li>)}
                    </ul>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </section>
      <button type="button" className="itc-toggle" style={{ marginTop: 0, justifyContent: "center" }} onClick={collapseFromBottom}
        aria-controls="itc-calc-content" data-testid="button-collapse-calculator">
        Recolher calculadora <ChevronDown size={15} style={{ transform: "rotate(180deg)" }} />
      </button>
      </div>
    </div>
  );
}

const CSS = `
.itc-head{position:relative;overflow:hidden;display:flex;align-items:center;gap:18px;flex-wrap:wrap;padding:24px 24px;border-radius:18px;background:linear-gradient(135deg, ${T.navy} 0%, #1a2e45 100%);border:1px solid ${T.navy};border-top:3px solid ${T.gold};box-shadow:0 10px 28px -14px ${T.navy}99}
.itc-head-rings{position:absolute;right:-60px;top:-70px;width:220px;height:220px;border-radius:50%;border:1px solid ${T.gold}40;box-shadow:0 0 0 28px ${T.gold}0d,0 0 0 56px ${T.gold}08;pointer-events:none}
.itc-head-icon{position:relative;flex-shrink:0;width:56px;height:56px;border-radius:14px;background:${T.gold};color:${T.navy};display:flex;align-items:center;justify-content:center}
.itc-head-eyebrow{font-size:11px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:${T.gold}}
.itc-head-steps{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:6px}
.itc-head-steps li{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:#f5f0e8;padding:4px 10px 4px 4px;border-radius:999px;border:1px solid ${T.gold}55;background:${T.gold}14}
.itc-head-steps li span{width:18px;height:18px;border-radius:50%;background:${T.gold};color:${T.navy};font-size:10.5px;font-weight:800;display:inline-flex;align-items:center;justify-content:center}
@media(max-width:600px){.itc-head{padding:20px 18px}.itc-head-icon{width:46px;height:46px}}
.itc-head-btn{position:relative;display:inline-flex;align-items:center;gap:8px;min-height:50px;border:0;border-radius:12px;padding:0 22px;background:${T.gold};color:${T.navy};font-size:15px;font-weight:800;cursor:pointer;transition:background .15s}
.itc-head-btn:hover{background:#d6b862}
.itc-head-btn:focus-visible{outline:2px solid #f5f0e8;outline-offset:2px}
@media(max-width:600px){.itc-head-btn{width:100%;justify-content:center}}
.itc-content:not([hidden]){display:flex;flex-direction:column;gap:12px}
.itc-cost{border:1px solid ${T.line};border-radius:12px;padding:12px 14px;background:${T.paper};display:flex;flex-direction:column;gap:10px}
.itc-exec{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:8px}
@media(max-width:800px){.itc-exec{grid-template-columns:1fr}}
.itc-exec-item{padding:12px 14px;border-radius:12px;background:${T.goldSoft};border-left:3px solid ${T.gold}}
.itc-exec-item.pend{background:${T.amberBg};border-left-color:${T.amberLine}}
.itc-credit{margin-top:12px;padding:12px 14px;border:1px solid ${T.line};border-radius:12px;font-variant-numeric:tabular-nums}
.itc-credit-row{display:flex;justify-content:space-between;gap:10px;font-size:12.5px;color:#3d4a5c;padding:3px 0}
.itc-credit-row b{color:${T.navy}}
.itc-credit-row.total{border-top:1px solid ${T.line};margin-top:4px;padding-top:7px;font-weight:700;color:${T.navy}}
.itc-card{background:#fff;border:1px solid ${T.line};border-radius:16px;padding:20px}
@media(max-width:767px){.itc-card{padding:16px}}
.itc-row-btn{width:100%;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:12px 20px;background:none;border:0;cursor:pointer;text-align:left}
.itc-row-btn:hover{background:${T.paper}}
.itc-row-btn:focus-visible,.itc-toggle:focus-visible,.itc-seg button:focus-visible,.itc-amber-btn:focus-visible{outline:2px solid ${T.gold};outline-offset:2px}
.itc-link{font-size:11.5px;color:${T.navy};display:inline-flex;align-items:center;gap:4px;text-decoration:underline;text-decoration-color:${T.gold};text-underline-offset:3px}
.itc-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 16px}
@media(max-width:1000px){.itc-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:600px){.itc-grid{grid-template-columns:1fr}}
.itc-input{flex:1;min-width:0;height:40px;border:1px solid #d8dce2;border-radius:10px;padding:0 12px;font-size:14px;color:${T.navy};background:#fff;font-variant-numeric:tabular-nums;transition:border-color .15s,box-shadow .15s}
.itc-input:focus{outline:none;border-color:${T.gold};box-shadow:0 0 0 3px ${T.gold}33}
.itc-seg{display:flex;border:1px solid #d8dce2;border-radius:10px;overflow:hidden;flex-shrink:0}
.itc-seg button{border:0;background:#fff;padding:0 12px;font-size:12px;font-weight:700;color:${T.muted};cursor:pointer}
.itc-seg button.on{background:${T.navy};color:#fff}
.itc-summary{margin-top:16px;padding:12px 14px;background:${T.paper};border:1px solid ${T.line};border-radius:12px;display:flex;flex-direction:column;gap:10px}
.itc-chip{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;padding:3px 9px;border-radius:999px;background:${T.goldSoft};color:${T.navy};font-weight:600}
.itc-chip.pend{background:${T.amberBg};color:${T.amber};border:1px solid ${T.amberLine}}
.itc-amber{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:9px 12px;border-radius:10px;background:${T.amberBg};border:1px solid ${T.amberLine};color:${T.amber};font-size:12.5px;font-weight:600}
.itc-amber-btn{display:inline-flex;align-items:center;gap:4px;border:0;background:${T.amber};color:#fff;border-radius:8px;padding:5px 10px;font-size:12px;font-weight:700;cursor:pointer}
.itc-red{display:flex;gap:10px;padding:11px 14px;border-radius:12px;background:${T.redBg};border:1px solid ${T.redLine};color:${T.red};font-size:13.5px;margin-bottom:12px}
.itc-confirm{margin-top:16px;padding:14px;border-top:1px solid ${T.line};display:flex;flex-direction:column;gap:10px}
.itc-primary{align-self:flex-start;display:inline-flex;align-items:center;gap:8px;min-height:44px;border:0;border-radius:10px;padding:0 18px;background:${T.navy};color:#f5f0e8;font-size:14px;font-weight:800;cursor:pointer}
.itc-primary:hover{background:#1a2e45}
@media(max-width:600px){.itc-primary{align-self:stretch;justify-content:center}}
.itc-edit{display:inline-flex;align-items:center;gap:6px;margin:0 0 8px;border:1px solid ${T.line};background:#fff;border-radius:8px;padding:6px 11px;font-size:12.5px;font-weight:700;color:${T.navy};cursor:pointer}
.itc-edit:hover{border-color:${T.gold}}
.itc-primary:focus-visible,.itc-edit:focus-visible{outline:2px solid ${T.gold};outline-offset:2px}
.itc-toggle{width:100%;display:flex;align-items:center;gap:8px;margin-top:14px;padding:10px 12px;border:1px dashed #d3d8df;border-radius:10px;background:none;font-size:13px;font-weight:700;color:${T.navy};cursor:pointer}
.itc-toggle:hover{border-color:${T.gold};background:${T.paper}}
.itc-legend{font-size:11px;text-transform:uppercase;letter-spacing:.08em;font-weight:800;color:${T.muted};margin-bottom:8px;padding:0}
.itc-compare{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;font-size:13.5px}
.itc-compare th{text-align:right;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:${T.muted};padding:0 10px 8px;font-weight:700}
.itc-compare td{text-align:right;padding:11px 10px;border-top:1px solid ${T.line};color:${T.navy};font-weight:700;white-space:nowrap}
.itc-compare td:first-child{text-align:left;font-weight:600;color:#3d4a5c;white-space:normal}
.itc-compare td.pend,.itc-pending-cell{color:${T.amber}!important;font-weight:600;font-style:italic}
.itc-issues{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:5px}
.itc-issues li{display:flex;gap:6px;font-size:12px;color:${T.amber};line-height:1.4}
.itc-detail-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px}
@media(max-width:800px){.itc-detail-grid{grid-template-columns:1fr}}
.itc-table{width:100%;border-collapse:collapse;font-size:11.5px;margin-bottom:10px;font-variant-numeric:tabular-nums}
.itc-table th{text-align:left;color:${T.muted};font-weight:700;padding:4px 6px;border-bottom:1px solid ${T.line}}
.itc-table td{padding:4px 6px;color:${T.navy};border-bottom:1px solid #f1f2f4}
.itc-fade{animation:itcFade .22s ease-out}
@keyframes itcFade{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
`;
