import { describe, expect, it } from "vitest";
import { runInNewContext } from "node:vm";
import { landingRedirectMiddleware, launchRedirectHtml, launchRedirectTarget } from "./launchRedirect";

describe("registration landing retirement", () => {
  const base = "/ofuturodomercado/";
  it.each(["", "/", "/pt", "/en/", "/es", "/it/", "/fr"])("redirects legacy landing %s", (suffix) => {
    expect(launchRedirectTarget(`/ofuturodomercado${suffix}?ref=jean&utm_source=event#planos`, base))
      .toBe("/lancamento?ref=jean&utm_source=event#planos");
  });
  it.each(["/pt/confirmacao", "/confirmacao", "/assets/app.js", "/pt-extra"])("preserves %s", (suffix) => {
    expect(launchRedirectTarget(`/ofuturodomercado${suffix}`, base)).toBeNull();
  });
  it("never accepts an external destination from the query", () => {
    expect(launchRedirectTarget("/ofuturodomercado/pt?redirect=https://example.org&ref=absrs", base))
      .toBe("/lancamento?redirect=https://example.org&ref=absrs");
    expect(launchRedirectTarget("/lancamento?ref=jean", base)).toBeNull();
  });
  it("preserves referral parameters and fragment in the actual static HTML script", () => {
    const html = launchRedirectHtml();
    const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
    let target: string | undefined;
    runInNewContext(script, { window: { location: {
      search: "?ref=prowine&utm_campaign=launch",
      hash: "#planos",
      replace(value: string) { target = value; },
    } } });
    expect(target).toBe("/lancamento?ref=prowine&utm_campaign=launch#planos");
    expect(html).toContain('<noscript><meta http-equiv="refresh" content="0;url=/lancamento"></noscript>');
    expect(html).not.toContain('src="/');
  });
  it("redirects HTTP reads without cache and does not redirect writes", () => {
    const middleware = landingRedirectMiddleware(base);
    let status: number | undefined;
    let headers: object | undefined;
    let next = false;
    const res = { writeHead(code: number, value: object) { status = code; headers = value; }, end() {} };
    middleware({ method: "GET", url: "/ofuturodomercado?ref=karine" } as never, res as never, () => { next = true; });
    expect(status).toBe(302);
    expect(headers).toEqual({ Location: "/lancamento?ref=karine", "Cache-Control": "no-store" });
    expect(next).toBe(false);
    middleware({ method: "POST", url: "/ofuturodomercado" } as never, res as never, () => { next = true; });
    expect(next).toBe(true);
  });
});
