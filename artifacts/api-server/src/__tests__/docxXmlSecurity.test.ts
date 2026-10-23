import { describe, expect, it } from "vitest";
import mammoth from "mammoth";
import JSZip from "jszip";
import { fileTypeFromBuffer } from "file-type";
import { createRequire } from "node:module";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  chunkMarketAiDocumentText,
  MARKET_AI_DOCX_MIME,
  validateMarketAiDocumentContent,
} from "../lib/marketAiDocumentUtils.js";

// In-memory fixtures only: no uploads, database, embeddings, account or provider calls.
const officeNs = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
async function docx(body: string, prefix = "") {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${MARKET_AI_DOCX_MIME}.main+xml"/></Types>`);
  zip.file("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8"?>${prefix}<w:document xmlns:w="${officeNs}"><w:body>${body}</w:body></w:document>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

describe("real DOCX reader compatibility after XML security update", () => {
  it("detects Office MIME and preserves accented text, entities and paragraph boundaries", async () => {
    const buffer = await docx('<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Preço médio: R$ 52,55 — França &amp; Itália.</w:t></w:r></w:p><w:p><w:r><w:t>Evolução do mercado nacional e participação dos vinhos no varejo.</w:t></w:r></w:p>');
    const detected = await fileTypeFromBuffer(buffer);
    expect(validateMarketAiDocumentContent(MARKET_AI_DOCX_MIME, detected?.mime)).toBeNull();
    const result = await mammoth.extractRawText({ buffer });
    expect(result.value).toContain("Preço médio: R$ 52,55 — França & Itália.\n\nEvolução");
    expect(chunkMarketAiDocumentText(result.value).join(" ")).toContain("participação dos vinhos");
    expect(result.messages).toEqual([]);
  });

  it("preserves table cells, tabs and paragraph boundaries for downstream indexing", async () => {
    const buffer = await docx('<w:p><w:r><w:t>Rótulo</w:t><w:tab/><w:t>Preço</w:t><w:br/><w:t>Referência histórica</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Bordeaux</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>R$ 100,00</w:t></w:r></w:p></w:tc></w:tr></w:tbl>');
    const { value } = await mammoth.extractRawText({ buffer });
    // extractRawText preserves paragraph breaks, but does not serialize inline w:br.
    expect(value).toContain("Rótulo\tPreçoReferência histórica\n\n");
    expect(value).toContain("Bordeaux");
    expect(value).toContain("R$ 100,00");
  });

  it("rejects a generic ZIP instead of accepting it as a Word document", async () => {
    const zip = new JSZip();
    zip.file("notes.txt", "Not an Office document");
    const buffer = await zip.generateAsync({ type: "nodebuffer" });
    const detected = await fileTypeFromBuffer(buffer);
    expect(validateMarketAiDocumentContent(MARKET_AI_DOCX_MIME, detected?.mime)).not.toBeNull();
    await expect(mammoth.extractRawText({ buffer })).rejects.toThrow();
  });

  it("rejects truncated archives without producing extractable text", async () => {
    const valid = await docx("<w:p><w:r><w:t>Normal</w:t></w:r></w:p>");
    await expect(mammoth.extractRawText({ buffer: valid.subarray(0, 45) })).rejects.toThrow();
  });

  it("rejects malformed XML with duplicate attributes", async () => {
    const buffer = await docx('<w:p><w:r><w:t xml:space="preserve" xml:space="default">Invalid</w:t></w:r></w:p>');
    await expect(mammoth.extractRawText({ buffer })).rejects.toThrow();
  });

  it("does not expand DTD entities into the indexed text", async () => {
    const buffer = await docx("<w:p><w:r><w:t>&payload;</w:t></w:r></w:p>",
      '<!DOCTYPE w:document [<!ENTITY payload "DO_NOT_INDEX_ENTITY_CONTENT">]>');
    await expect(mammoth.extractRawText({ buffer })).rejects.toThrow(/entity/i);
  });

  it("does not load external entities from a URI", async () => {
    const buffer = await docx("<w:p><w:r><w:t>&external;</w:t></w:r></w:p>",
      '<!DOCTYPE w:document [<!ENTITY external SYSTEM "file:///nonexistent-security-fixture/never-read.xml">]>');
    await expect(mammoth.extractRawText({ buffer })).rejects.toThrow(/entity/i);
  });
});

const require = createRequire(import.meta.url);
const store = fileURLToPath(new URL("../../../../node_modules/.pnpm/", import.meta.url));
// Exercise every installed plist consumer, including legacy Expo/EAS build tools.
const plistPackages = readdirSync(store).filter(name => /^(?:@expo\+plist|plist)@\d/.test(name));

describe("XML compatibility for existing mobile plist tooling (no native build)", () => {
  it.each(plistPackages)("%s round-trips typed plist data with the patched parser", (entry) => {
    const packageName = entry.startsWith("@expo+") ? "@expo/plist" : "plist";
    const entryPoint = require.resolve(join(store, entry, "node_modules", packageName));
    const plistRequire = createRequire(entryPoint);
    expect(plistRequire("@xmldom/xmldom/package.json").version).toBe("0.8.15");
    const loaded = require(entryPoint);
    const plist = loaded.default ?? loaded;
    const data = {
      CFBundleDisplayName: "ibhub — Rede do Vinho",
      enabled: true,
      count: 6,
      nested: { regions: ["Bordeaux", "São Paulo"], flag: false },
      binary: Buffer.from([0, 1, 254]),
      timestamp: new Date("2026-10-23T12:00:00Z"),
    };
    const xml = plist.build(data);
    expect(plist.parse(xml)).toEqual(data);
  });

  it("has fixtures for both legacy and current plist branches", () => {
    expect(plistPackages.some(name => name.startsWith("@expo+plist@0.2."))).toBe(true);
    expect(plistPackages.some(name => name.startsWith("@expo+plist@0.4."))).toBe(true);
  });
});
