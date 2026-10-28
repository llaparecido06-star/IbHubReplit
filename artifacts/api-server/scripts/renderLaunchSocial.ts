import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Deterministic typography, no AI-rendered lettering or external photo rights.
// Revisions must use a new public filename so social cache keys also change.
const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../web/public");
GlobalFonts.registerFromPath("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "IBHub Sans");
GlobalFonts.registerFromPath("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "IBHub Bold");
GlobalFonts.registerFromPath("/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", "IBHub Serif");
const canvas = createCanvas(1200, 630);
const c = canvas.getContext("2d");
const gold = "#D1A859";
const gradient = c.createLinearGradient(0, 0, 1200, 630);
gradient.addColorStop(0, "#0B1A2C"); gradient.addColorStop(1, "#152F47");
c.fillStyle = gradient; c.fillRect(0, 0, 1200, 630);
c.strokeStyle = "#284258"; c.lineWidth = 1;
for (let y = 152; y < 455; y += 64) {
  c.beginPath(); c.moveTo(0, y); c.lineTo(1200, y); c.stroke();
}
const logo = await loadImage(path.join(publicDir, "logo-ibhub-branco.png"));
const logoWidth = 172;
c.drawImage(logo, 64, 48, logoWidth, logoWidth * logo.height / logo.width);
c.textBaseline = "alphabetic";
c.fillStyle = gold; c.font = 'bold 22px "IBHub Bold"';
c.textAlign = "right"; c.fillText("OFERTA DE LANÇAMENTO", 1136, 85);
c.textAlign = "left";
c.strokeStyle = gold; c.beginPath(); c.moveTo(64, 126); c.lineTo(1136, 126); c.stroke();
c.fillStyle = gold; c.font = 'bold 150px "IBHub Serif"'; c.fillText("50%", 59, 302);
c.fillStyle = "#F6F2EA"; c.font = 'bold 36px "IBHub Bold"';
c.fillText("NO PRIMEIRO MÊS", 455, 233);
c.font = '27px "IBHub Sans"'; c.fillText("do seu plano mensal", 456, 279);
c.font = 'bold 37px "IBHub Bold"'; c.fillText("Mais inteligência e conexões", 64, 374);
c.font = '28px "IBHub Sans"'; c.fillText("para quem vive o mercado do vinho.", 64, 419);
c.fillStyle = "#0B1A2C"; c.strokeStyle = gold; c.lineWidth = 1.5;
c.beginPath(); c.roundRect(64, 469, 1072, 113, 14); c.fill(); c.stroke();
c.fillStyle = gold; c.font = 'bold 25px "IBHub Bold"'; c.fillText("ATÉ 06/11/2026", 87, 511);
c.fillStyle = "#F6F2EA"; c.font = '22px "IBHub Sans"';
c.fillText("Novas assinaturas mensais", 88, 550);
c.font = 'bold 24px "IBHub Bold"'; c.fillText("Renovações pelo preço normal", 566, 511);
c.font = '21px "IBHub Sans"'; c.fillText("Desconto só na primeira mensalidade", 567, 550);
const file = path.join(publicDir, "opengraph-lancamento-2026-10-28-v1.jpg");
await writeFile(file, await canvas.encode("jpeg", 94));
console.log(`Social image written: ${path.basename(file)} (1200x630)`);
