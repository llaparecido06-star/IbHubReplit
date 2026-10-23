import assert from "node:assert/strict";
import { after, test } from "node:test";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true, url: "https://fixture.invalid" });
for (const key of ["window", "document", "Node", "HTMLElement", "Element", "MutationObserver", "DOMParser", "getComputedStyle"]) {
  globalThis[key] = typeof dom.window[key] === "function" && key === "getComputedStyle"
    ? dom.window[key].bind(dom.window) : dom.window[key];
}
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
const { Editor, createAtomBlockMarkdownSpec, createInlineMarkdownSpec } = await import("@tiptap/react");
const { articleEditorExtensions } = await import("../../src/lib/articleEditorExtensions.ts");

after(() => {
  dom.window.close();
  if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
});

function withEditor(content, check) {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = new Editor({ element, extensions: articleEditorExtensions(), content });
  try { check(editor); } finally { editor.destroy(); element.remove(); }
}

test("retains supported article formatting, links and typography", () => {
  withEditor('<h2>Título</h2><p><strong>Vinho</strong> <em>branco</em> <u>sublinhado</u> <a href="https://example.com">fonte</a> <span style="font-size:20px;font-family:Georgia">Texto</span></p><ul><li><p>Item</p></li></ul>', editor => {
    const html = editor.getHTML();
    assert.match(html, /<h2>Título<\/h2>/);
    assert.match(html, /<strong>Vinho<\/strong>/);
    assert.match(html, /<em>branco<\/em>/);
    assert.match(html, /<u>sublinhado<\/u>/);
    assert.match(html, /href="https:\/\/example.com"/);
    assert.match(html, /font-size: 20px/);
    assert.match(html, /font-family: Georgia/);
    assert.match(html, /<li><p>Item<\/p><\/li>/);
    const names = editor.extensionManager.extensions.map(extension => extension.name);
    assert.equal(names.filter(name => name === "link").length, 1);
    assert.equal(names.filter(name => name === "underline").length, 1);
  });
});

test("real paste pipeline rejects executable markup and unsafe links", () => {
  withEditor("<p>Inicial</p>", editor => {
    editor.commands.selectAll();
    // jsdom has no ClipboardEvent constructor; supply the paste event explicitly.
    editor.view.pasteHTML('<p onclick="alert(1)">Texto válido <a href="javascript:alert(1)">link</a><img src=x onerror="alert(1)"></p><script>alert(1)</script><svg onload="alert(1)"></svg><iframe srcdoc="<script>alert(1)</script>"></iframe>', new dom.window.Event("paste", { bubbles: true, cancelable: true }));
    const html = editor.getHTML();
    assert.match(html, /Texto válido/);
    assert.doesNotMatch(html, /<script|<img|<iframe|<svg|onerror|onclick|onload|javascript:/i);
  });
});

test("normal edits still emit updates and preserve font commands", () => {
  withEditor("<p>Texto</p>", editor => {
    let updates = 0;
    editor.on("update", () => { updates++; });
    editor.commands.selectAll();
    editor.commands.toggleBold();
    editor.commands.setFontFamily("Georgia");
    editor.commands.setFontSize("24px");
    assert.match(editor.getHTML(), /<strong>/);
    assert.match(editor.getHTML(), /font-size: 24px/);
    assert.match(editor.getHTML(), /font-family: Georgia/);
    assert.ok(updates >= 3);
  });
});

test("patched Markdown tokenizers handle adversarial attributes within a bounded time", { timeout: 5000 }, () => {
  const block = createAtomBlockMarkdownSpec({ nodeName: "probe" }).markdownTokenizer;
  const inline = createInlineMarkdownSpec({ nodeName: "probe", selfClosing: true }).markdownTokenizer;
  const start = performance.now();
  block.tokenize(`:::probe {${"__QUOTED_0".repeat(4096)}__QUOTED_0__} :::\n`, [], {});
  inline.tokenize(`[probe ${"0".repeat(65536)}]`, [], {});
  // A generous ceiling avoids microbenchmark assertions but catches quadratic regressions.
  assert.ok(performance.now() - start < 2000);
});
