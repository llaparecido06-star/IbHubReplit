import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";
import fs from "fs";
import { SEO, SEO_BASE, SEO_LOCALES, SEO_OG_LOCALES, seoUrl } from "./src/seo";
import { landingRedirectMiddleware, launchRedirectHtml } from "./launchRedirect";

const rawPort = process.env.PORT;

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const basePath = process.env.BASE_PATH;

if (!basePath) {
  throw new Error(
    "BASE_PATH environment variable is required but was not provided.",
  );
}

function localizedSeoPlugin() {
  const replaceTag = (html: string, pattern: RegExp, replacement: string) =>
    pattern.test(html) ? html.replace(pattern, replacement) : html.replace("</head>", `${replacement}</head>`);

  return {
    name: "localized-seo",
    configureServer(server: import("vite").ViteDevServer) {
      server.middlewares.use(landingRedirectMiddleware(basePath!));
    },
    configurePreviewServer(server: import("vite").PreviewServer) {
      server.middlewares.use(landingRedirectMiddleware(basePath!));
    },
    closeBundle() {
      const out = path.resolve(import.meta.dirname, "dist/public");
      // closeBundle also runs after a failed build; throwing here would hide the real error.
      if (!fs.existsSync(path.join(out, "index.html"))) return;
      const shell = fs.readFileSync(path.join(out, "index.html"), "utf8");
      const alternates = SEO_LOCALES.map((l) =>
        `<link rel="alternate" hreflang="${l}" href="${seoUrl(l)}" />`,
      ).join("");
      const xDefault = `<link rel="alternate" hreflang="x-default" href="${SEO_BASE}" />`;
      const render = (locale: typeof SEO_LOCALES[number], confirmation = false) => {
        const data = SEO[locale];
        const url = seoUrl(locale, confirmation);
        const ogAlternates = SEO_LOCALES.filter((l) => l !== locale)
          .map((l) => `<meta property="og:locale:alternate" content="${SEO_OG_LOCALES[l]}" />`)
          .join("");
        const jsonLd = JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", name: data.title, description: data.description, url, inLanguage: data.lang });
        let html = shell.replace(/<html[^>]*>/, `<html lang="${data.lang}">`);
        html = replaceTag(html, /<title>[\s\S]*?<\/title>/, `<title>${data.title}</title>`);
        html = replaceTag(html, /<meta name="description"[^>]*>/, `<meta name="description" content="${data.description}" />`);
        html = replaceTag(html, /<meta name="robots"[^>]*>/, `<meta name="robots" content="${confirmation ? "noindex,follow" : "index,follow"}" />`);
        html = replaceTag(html, /<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}" />`);
        html = replaceTag(html, /<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${url}" />`);
        html = replaceTag(html, /<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${data.title}" />`);
        html = replaceTag(html, /<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${data.description}" />`);
        html = replaceTag(html, /<meta property="og:locale"[^>]*>/, `<meta property="og:locale" content="${SEO_OG_LOCALES[locale]}" />`);
        html = replaceTag(html, /<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${data.title}" />`);
        html = replaceTag(html, /<meta name="twitter:description"[^>]*>/, `<meta name="twitter:description" content="${data.description}" />`);
        html = replaceTag(html, /<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${jsonLd}</script>`);
        return html.replace("</head>", `${alternates}${xDefault}${ogAlternates}</head>`);
      };
      for (const locale of SEO_LOCALES) {
        const dir = path.join(out, locale === "pt-BR" ? "pt" : locale);
        fs.mkdirSync(path.join(dir, "confirmacao"), { recursive: true });
        fs.writeFileSync(path.join(dir, "index.html"), launchRedirectHtml(SEO[locale].lang));
        fs.writeFileSync(path.join(dir, "confirmacao", "index.html"), render(locale, true));
      }
      // Keep the old language-detecting confirmation alias functional.
      fs.mkdirSync(path.join(out, "confirmacao"), { recursive: true });
      fs.writeFileSync(path.join(out, "confirmacao", "index.html"), shell);
      fs.writeFileSync(path.join(out, "index.html"), launchRedirectHtml());
      const urls = SEO_LOCALES.map((l) => `<url><loc>${seoUrl(l)}</loc>${SEO_LOCALES.map((a) => `<xhtml:link rel="alternate" hreflang="${a}" href="${seoUrl(a)}" />`).join("")}<xhtml:link rel="alternate" hreflang="x-default" href="${SEO_BASE}" /></url>`).join("");
      fs.writeFileSync(path.join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}</urlset>`);
      fs.writeFileSync(path.join(out, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${SEO_BASE.replace(/\/$/, "")}/sitemap.xml\n`);
    },
  };
}

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    runtimeErrorOverlay(),
    localizedSeoPlugin(),
    ...(process.env.NODE_ENV !== "production" &&
    process.env.REPL_ID !== undefined
      ? [
          await import("@replit/vite-plugin-cartographer").then((m) =>
            m.cartographer({
              root: path.resolve(import.meta.dirname, ".."),
            }),
          ),
          await import("@replit/vite-plugin-dev-banner").then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "..", "..", "attached_assets"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    port,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: true,
    fs: {
      strict: true,
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
  },
});
