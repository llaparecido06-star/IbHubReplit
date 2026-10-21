// Static check: the guest panel must not live inside the Assinatura section (desktop redirects to /assinar).
import { readFileSync } from "node:fs";
const s = readFileSync(new URL("../src/pages/MinhaContaPage.tsx", import.meta.url), "utf8");
const n = (s.match(/<GuestBenefitPanel \/>/g) || []).length;
const sub = s.slice(s.indexOf('case "assinatura"'), s.indexOf('case "notificacoes"'));
if (n !== 2 || sub.includes("GuestBenefitPanel")) { console.error(`FAIL mounts=${n}, inAssinatura=${sub.includes("GuestBenefitPanel")}`); process.exit(1); }
console.log("OK: 2 mounts (desktop/mobile menu, mutually exclusive), none in assinatura");
