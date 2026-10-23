import assert from "node:assert/strict";
import { after, test } from "node:test";
import { JSDOM } from "jsdom";

// Exercise the production sanitizer with a DOM, without opening a real account.
const dom = new JSDOM("");
globalThis.window = dom.window;
const { sanitizeHtml } = await import("../../src/lib/sanitizeHtml.ts");
after(() => {
  dom.window.close();
  delete globalThis.window;
});

test("keeps supported article formatting and safely marks external links", () => {
  const result = sanitizeHtml('<h2>Título</h2><p><strong>Vinho</strong> <em>branco</em> <a href="https://example.com">fonte</a></p><ul><li>Item</li></ul>');
  const document = new JSDOM(result).window.document;
  assert.equal(document.querySelector("h2").textContent, "Título");
  assert.equal(document.querySelector("strong").textContent, "Vinho");
  assert.equal(document.querySelector("li").textContent, "Item");
  const link = document.querySelector("a");
  assert.equal(link.getAttribute("href"), "https://example.com");
  assert.equal(link.getAttribute("target"), "_blank");
  assert.equal(link.getAttribute("rel"), "noopener noreferrer nofollow");
});

test("removes script, event handlers, unsafe URLs, embeds and foreign markup", () => {
  const result = sanitizeHtml('<p onclick="alert(1)">Texto</p><script>alert(1)</script><img src=x onerror="alert(1)"><iframe src="https://example.com"></iframe><svg onload="alert(1)"></svg><a href="javascript:alert(1)">link</a>');
  const document = new JSDOM(result).window.document;
  assert.equal(document.querySelector("script,img,iframe,svg"), null);
  assert.equal(document.querySelector("[onclick],[onerror],[onload]"), null);
  assert.equal(document.querySelector("a").hasAttribute("href"), false);
  assert.equal(document.querySelector("p").textContent, "Texto");
});

test("does not retain attached-shadow-root markup or inline styling", () => {
  const result = sanitizeHtml('<div><template shadowrootmode="open"><script>alert(1)</script></template><p style="color:red">Seguro</p></div>');
  assert.doesNotMatch(result, /template|shadowroot|script|style=/i);
  assert.match(result, /<p>Seguro<\/p>/);
});

test("handles absent HTML and encoded markup without turning text into scripts", () => {
  assert.equal(sanitizeHtml(null), "");
  assert.equal(sanitizeHtml(undefined), "");
  assert.equal(sanitizeHtml(""), "");
  const result = sanitizeHtml("<p>&lt;script&gt;texto&lt;/script&gt;</p>");
  const document = new JSDOM(result).window.document;
  assert.equal(document.querySelector("script"), null);
  assert.equal(document.querySelector("p").textContent, "<script>texto</script>");
});
