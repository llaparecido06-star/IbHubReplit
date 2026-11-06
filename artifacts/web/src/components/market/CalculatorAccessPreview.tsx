import { ArrowRight, BarChart3, Lock } from "lucide-react";
import { Link } from "wouter";
import { TAX_TONE as T } from "@workspace/import-tax";

const FIELDS = 6;

export default function CalculatorAccessPreview() {
  return (
    <section className="cap" data-testid="calculator-locked-preview" aria-labelledby="cap-title">
      <style>{CSS}</style>
      <div className="cap-head">
        <span className="cap-rings" aria-hidden="true" />
        <div className="cap-icon" aria-hidden="true"><BarChart3 size={24} strokeWidth={2.2} /></div>
        <div style={{ flex: 1, minWidth: 200, position: "relative" }}>
          <div className="cap-eyebrow">Hoje 2026 vs cenário 2027</div>
          <h2 id="cap-title" style={{ margin: "3px 0 0", fontSize: 21, fontWeight: 800, color: "#f5f0e8", lineHeight: 1.2 }}>Calculadora de importação pós-reforma</h2>
          <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "#c8cfd9", lineHeight: 1.45 }}>Simule o impacto da reforma no caixa, no custo e no preço de venda da sua importação.</p>
        </div>
      </div>

      <div className="cap-body">
        <div className="cap-blur" aria-hidden="true" inert>
          <div className="cap-grid">
            {Array.from({ length: FIELDS }, (_, i) => (
              <div key={i}><div className="cap-line" style={{ width: `${48 + (i * 13) % 34}%` }} /><div className="cap-box" /></div>
            ))}
          </div>
          <div className="cap-cards">
            {[0, 1, 2].map(i => <div key={i} className="cap-card"><div className="cap-line" style={{ width: "55%" }} /><div className="cap-line gold" /></div>)}
          </div>
        </div>
        <div className="cap-lock">
          <div className="cap-lock-icon" aria-hidden="true"><Lock size={20} /></div>
          <strong style={{ fontSize: 16, color: T.navy }}>Disponível a partir do Starter</strong>
          <p style={{ margin: 0, fontSize: 13, color: "#3d4a5c", lineHeight: 1.45, maxWidth: 340 }}>Compare hoje e o cenário da reforma com as premissas da sua operação.</p>
          <Link href="/assinar" className="cap-cta" data-testid="link-calculator-plans">Conhecer planos <ArrowRight size={15} /></Link>
        </div>
      </div>
    </section>
  );
}

const CSS = `
.cap{border:1px solid ${T.line};border-radius:18px;overflow:hidden;background:#fff;box-shadow:0 10px 28px -16px ${T.navy}66}
.cap-head{position:relative;overflow:hidden;display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:22px;background:linear-gradient(135deg, ${T.navy} 0%, #1a2e45 100%);border-top:3px solid ${T.gold}}
.cap-rings{position:absolute;right:-60px;top:-70px;width:210px;height:210px;border-radius:50%;border:1px solid ${T.gold}40;box-shadow:0 0 0 26px ${T.gold}0d,0 0 0 52px ${T.gold}08;pointer-events:none}
.cap-icon{position:relative;width:52px;height:52px;border-radius:14px;background:${T.gold};color:${T.navy};display:flex;align-items:center;justify-content:center;flex-shrink:0}
.cap-eyebrow{font-size:11px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:${T.gold}}
.cap-body{position:relative;min-height:300px}
.cap-blur{padding:20px;filter:blur(5px);opacity:.7;user-select:none;pointer-events:none}
.cap-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
@media(max-width:600px){.cap-grid{grid-template-columns:1fr 1fr}}
.cap-line{height:9px;border-radius:5px;background:${T.navy}33;margin-bottom:7px}
.cap-line.gold{background:${T.gold};width:75%;height:13px}
.cap-box{height:38px;border-radius:10px;border:1px solid #d8dce2;background:${T.paper}}
.cap-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:18px}
.cap-card{padding:14px;border-radius:12px;background:${T.goldSoft};border-left:3px solid ${T.gold}}
.cap-lock{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;padding:20px;background:linear-gradient(180deg, #ffffff55 0%, #fbfaf6e6 60%)}
.cap-lock-icon{width:44px;height:44px;border-radius:50%;background:${T.navy};color:${T.gold};display:flex;align-items:center;justify-content:center;margin-bottom:4px}
.cap-cta{display:inline-flex;align-items:center;gap:8px;min-height:44px;margin-top:6px;border-radius:11px;padding:0 20px;background:${T.gold};color:${T.navy};font-size:14px;font-weight:800;text-decoration:none}
.cap-cta:hover{background:#d6b862}
.cap-cta:focus-visible{outline:2px solid ${T.navy};outline-offset:2px}
`;
