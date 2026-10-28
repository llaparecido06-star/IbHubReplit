import assert from "node:assert/strict";
import { test } from "node:test";
import { LAUNCH_SOCIAL } from "../src/lib/launchSocialMetadata.ts";

// Run against the dev server OR the built Vite preview. HTML requests only:
// never run client scripts, sign in, create checkout sessions or call providers.
const origin = process.env.LAUNCH_SOCIAL_TEST_ORIGIN;
for (const agent of ["Twitterbot/1.0", "facebookexternalhit/1.1", "LinkedInBot/1.0"]) {
  test(`route-specific initial HTML for ${agent}`, { skip: !origin }, async () => {
    for (const route of ["/", "/assinar", "/lancamento", "/lancamento/", "/lancamento?plano=starter"]) {
      const response = await fetch(new URL(route, origin), {
        headers: { "User-Agent": agent }, signal: AbortSignal.timeout(10000),
      });
      assert.equal(response.status, 200, route);
      assert.match(response.headers.get("content-type"), /text\/html/);
      const html = await response.text();
      const expected = route.startsWith("/lancamento") ? LAUNCH_SOCIAL.image
        : "https://www.ibhub.com.br/opengraph.jpg";
      assert.ok(html.includes(`property="og:image" content="${expected}"`), route);
      assert.ok(html.includes(`name="twitter:image" content="${expected}"`), route);
      if (!route.startsWith("/lancamento")) continue;
      for (const key of ["og:image", "og:title", "og:url", "twitter:image", "twitter:title"]) {
        assert.equal((html.match(new RegExp(`(?:property|name)="${key}"`, "g")) ?? []).length, 1);
      }
      assert.ok(html.includes(`rel="canonical" href="${LAUNCH_SOCIAL.url}"`));
      assert.ok(html.includes("somente na primeira mensalidade"));
      assert.ok(html.includes("Renovações pelo preço normal"));
      assert.ok(html.includes("06/11/2026"));
      assert.ok(html.includes('<div id="root"></div>'));
      assert.match(html, /<script[^>]*type="module"[^>]*src=/);
    }
  });
}
test("versioned JPEG is served as an image, not the SPA fallback", { skip: !origin }, async () => {
  const pathname = new URL(LAUNCH_SOCIAL.image).pathname;
  const response = await fetch(new URL(pathname, origin), { signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /image\/jpeg/);
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [255, 216, 255]);
  assert.ok(bytes.length < 300000, "Keep social downloads lightweight");
});
