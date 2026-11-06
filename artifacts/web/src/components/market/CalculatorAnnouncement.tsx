import { AlertTriangle, ArrowRight, BarChart3, X } from "lucide-react";
import { TAX_TONE as T } from "@workspace/import-tax";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useCalculatorAnnouncement } from "@/hooks/useCalculatorAnnouncement";

const TITLE = "Calculadora de importação pós-reforma";
const BODY = "Veja como a reforma pode impactar o custo da sua importação e o preço de venda. Simule sua operação e antecipe os impactos no caixa. Projeção gerencial com premissas editáveis, sem economia garantida.";
const STEPS = ["Custos da carga", "Tributos", "Preço final"];

export default function CalculatorAnnouncement() {
  const { showPopup, showBanner, error, onClosePopup, onDismissBanner, onOpenCalculator, retry } = useCalculatorAnnouncement();
  if (!showPopup && !showBanner && !error) return null;

  return (
    <>
      <style>{CSS}</style>
      {error && (
        <div className="cal-err" role="status" data-testid="calculator-announcement-error">
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{error}</span>
          <button type="button" onClick={retry} data-testid="button-calculator-notice-retry">Tentar novamente</button>
        </div>
      )}

      {showBanner && (
        <section className="cal-banner" aria-label={TITLE} data-testid="calculator-announcement-banner">
          <div className="cal-icon sm" aria-hidden="true"><BarChart3 size={18} strokeWidth={2.2} /></div>
          <div style={{ flex: 1, minWidth: 180 }}>
            <div className="cal-eyebrow">Novo no Mercado</div>
            <div style={{ fontSize: 14.5, fontWeight: 800, color: "#f5f0e8", marginTop: 2 }}>{TITLE}</div>
            <div style={{ fontSize: 12.5, color: "#c8cfd9", marginTop: 2 }}>Veja como a reforma pode afetar seu caixa, custo e preço de venda.</div>
          </div>
          <button type="button" className="cal-cta" onClick={onOpenCalculator} data-testid="button-calculator-announcement-open-banner">
            Simular minha importação <ArrowRight size={14} />
          </button>
          <button type="button" className="cal-x" onClick={onDismissBanner} aria-label="Dispensar aviso da calculadora"
            data-testid="button-calculator-banner-dismiss">
            <X size={16} />
          </button>
        </section>
      )}

      <Dialog open={showPopup} onOpenChange={open => { if (!open) onClosePopup(); }}>
        <DialogContent className="cal-dialog" data-testid="calculator-announcement-popup">
          <div className="cal-hero">
            <span className="cal-rings" aria-hidden="true" />
            <div className="cal-icon" aria-hidden="true"><BarChart3 size={26} strokeWidth={2.2} /></div>
            <div className="cal-eyebrow" style={{ marginTop: 14 }}>Novo no Mercado</div>
            <DialogTitle style={{ margin: "4px 0 0", fontSize: 21, fontWeight: 800, color: "#f5f0e8", lineHeight: 1.25 }}>{TITLE}</DialogTitle>
          </div>
          <div style={{ padding: "18px 22px 22px" }}>
            <DialogDescription style={{ margin: 0, fontSize: 14, color: "#3d4a5c", lineHeight: 1.55 }}>{BODY}</DialogDescription>
            <ol className="cal-steps" aria-label="Etapas da simulação">
              {STEPS.map((l, i) => <li key={l}><span>{i + 1}</span>{l}</li>)}
            </ol>
            <div className="cal-actions">
              <button type="button" className="cal-later" onClick={onClosePopup} data-testid="button-calculator-announcement-later">Agora não</button>
              <button type="button" className="cal-cta" onClick={onOpenCalculator} data-testid="button-calculator-announcement-open-popup">
                Simular minha importação <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

const CSS = `
.cal-banner{position:relative;margin:16px 0 20px;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 46px 14px 16px;border-radius:14px;background:linear-gradient(135deg, ${T.navy} 0%, #1a2e45 100%);border-top:3px solid ${T.gold}}
.cal-icon{width:52px;height:52px;border-radius:14px;background:${T.gold};color:${T.navy};display:flex;align-items:center;justify-content:center;position:relative;flex-shrink:0}
.cal-icon.sm{width:38px;height:38px;border-radius:10px}
.cal-eyebrow{font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:${T.gold};position:relative}
.cal-cta{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:0;border-radius:11px;padding:0 18px;background:${T.gold};color:${T.navy};font-size:14px;font-weight:800;cursor:pointer;transition:background .15s}
.cal-cta:hover{background:#d6b862}
.cal-x{position:absolute;top:8px;right:8px;width:32px;height:32px;display:flex;align-items:center;justify-content:center;border:0;border-radius:8px;background:transparent;color:#c8cfd9;cursor:pointer}
.cal-x:hover{background:#ffffff14;color:#f5f0e8}
.cal-cta:focus-visible,.cal-x:focus-visible,.cal-later:focus-visible,.cal-err button:focus-visible{outline:2px solid ${T.gold};outline-offset:2px}
@media(max-width:600px){.cal-banner .cal-cta{width:100%}}
.cal-dialog{padding:0!important;gap:0!important;overflow:hidden;border-radius:18px!important;border:1px solid ${T.line};max-width:440px;background:#fff}
.cal-dialog>button[type=button]:last-child{color:#c8cfd9;top:14px;right:14px}
.cal-hero{position:relative;overflow:hidden;padding:24px 22px 20px;background:linear-gradient(135deg, ${T.navy} 0%, #1a2e45 100%);border-top:3px solid ${T.gold}}
.cal-rings{position:absolute;right:-60px;top:-70px;width:200px;height:200px;border-radius:50%;border:1px solid ${T.gold}40;box-shadow:0 0 0 26px ${T.gold}0d,0 0 0 52px ${T.gold}08;pointer-events:none}
.cal-steps{list-style:none;margin:14px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:6px}
.cal-steps li{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:${T.navy};padding:4px 10px 4px 4px;border-radius:999px;background:${T.goldSoft}}
.cal-steps li span{width:18px;height:18px;border-radius:50%;background:${T.navy};color:${T.gold};font-size:10.5px;font-weight:800;display:inline-flex;align-items:center;justify-content:center}
.cal-actions{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;margin-top:20px}
.cal-later{min-height:44px;padding:0 16px;border:1px solid ${T.line};border-radius:11px;background:#fff;color:${T.navy};font-size:14px;font-weight:700;cursor:pointer}
.cal-later:hover{background:${T.paper}}
@media(max-width:480px){.cal-actions{flex-direction:column-reverse}.cal-actions button{width:100%}}
.cal-err{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:9px 12px;border-radius:10px;background:${T.amberBg};border:1px solid ${T.amberLine};color:${T.amber};font-size:12.5px;font-weight:600}
.cal-err button{border:0;background:${T.amber};color:#fff;border-radius:8px;padding:5px 10px;font-size:12px;font-weight:700;cursor:pointer}
`;
