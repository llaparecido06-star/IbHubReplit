import type { Connect } from "vite";

const locales = ["pt", "en", "es", "it", "fr"];
const destination = "/lancamento";

export function launchRedirectTarget(requestUrl: string, basePath: string) {
  const url = new URL(requestUrl, "http://landing.invalid");
  const base = basePath.replace(/\/+$/, "");
  const pathname = url.pathname.replace(/\/+$/, "");
  if (![base, ...locales.map((locale) => `${base}/${locale}`)].includes(pathname)) {
    return null;
  }
  // Cross-artifact navigation is intentional; keep referral and campaign parameters.
  return `${destination}${url.search}${url.hash}`;
}

export function landingRedirectMiddleware(basePath: string): Connect.NextHandleFunction {
  return (req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    const target = launchRedirectTarget(req.url ?? "/", basePath);
    if (!target) return next();
    res.writeHead(302, { Location: target, "Cache-Control": "no-store" });
    res.end();
  };
}

// Production is statically hosted: HTTP middleware alone would not be deployed.
// Replace the registration documents, but keep existing confirmation documents.
export function launchRedirectHtml(lang = "pt-BR") {
  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>IBHub</title>
  <meta name="robots" content="noindex,follow">
  <link rel="canonical" href="/lancamento">
  <script>window.location.replace("/lancamento" + window.location.search + window.location.hash);</script>
  <noscript><meta http-equiv="refresh" content="0;url=/lancamento"></noscript>
</head>
<body><a href="/lancamento">IBHub</a></body>
</html>`;
}
