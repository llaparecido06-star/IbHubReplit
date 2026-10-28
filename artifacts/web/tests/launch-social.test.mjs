import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { isLaunchSocialPath, renderLaunchSocialHtml } from "../scripts/launchSocialHtml.ts";
import { LAUNCH_SOCIAL } from "../src/lib/launchSocialMetadata.ts";

const original = await readFile(new URL("../index.html", import.meta.url), "utf8");
test("only exact launch routes receive dedicated metadata", () => {
  for (const path of ["/lancamento", "/lancamento/", "/lancamento?plano=starter", "/lancamento/index.html"]) {
    assert.equal(isLaunchSocialPath(path), true);
  }
  for (const path of ["/", "/assinar", "/ofuturodomercado/", "/lancamentox", "/lancamento/other"]) {
    assert.equal(isLaunchSocialPath(path), false);
  }
});
test("initial HTML has unique OG and Twitter metadata without running JavaScript", () => {
  const html = renderLaunchSocialHtml(original);
  for (const key of ["og:title", "og:url", "og:description", "og:image", "twitter:title", "twitter:description", "twitter:image"]) {
    assert.equal((html.match(new RegExp(`(?:property|name)="${key}"`, "g")) ?? []).length, 1, key);
  }
  assert.ok(html.includes(`content="${LAUNCH_SOCIAL.image}"`));
  assert.ok(html.includes(`rel="canonical" href="${LAUNCH_SOCIAL.url}"`));
  assert.ok(html.includes('property="og:image:width" content="1200"'));
  assert.ok(html.includes('property="og:image:height" content="630"'));
  assert.ok(html.includes("Renovações pelo preço normal"));
  assert.ok(html.includes("06/11/2026"));
  assert.ok(!html.includes('content="https://www.ibhub.com.br/opengraph.jpg"'));
  assert.ok(html.includes('src="/src/main.tsx"'));
  assert.ok(html.includes('<div id="root"></div>'));
});
test("transformation is idempotent and does not mutate the home template", async () => {
  const transformed = renderLaunchSocialHtml(original);
  assert.equal(renderLaunchSocialHtml(transformed).match(/property="og:image"/g).length, 1);
  assert.equal(await readFile(new URL("../index.html", import.meta.url), "utf8"), original);
  assert.ok(original.includes('content="https://www.ibhub.com.br/opengraph.jpg"'));
});
test("fails explicitly when the HTML build template is invalid", () => {
  assert.throws(() => renderLaunchSocialHtml("<div>invalid</div>"), /head and title/);
});
