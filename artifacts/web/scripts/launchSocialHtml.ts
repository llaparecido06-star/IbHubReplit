import { LAUNCH_SOCIAL } from "../src/lib/launchSocialMetadata.ts";

export function isLaunchSocialPath(url: string): boolean {
  const pathname = url.split(/[?#]/, 1)[0];
  return pathname === "/lancamento" || pathname === "/lancamento/"
    || pathname === "/lancamento/index.html";
}

function escape(value: string | number): string {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;")
    .replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function renderLaunchSocialHtml(html: string): string {
  if (!/<\/head\s*>/i.test(html) || !/<title\b/i.test(html)) {
    throw new Error("The SPA HTML must have a head and title before generating launch metadata.");
  }
  const m = LAUNCH_SOCIAL;
  const tags: [string, string, string | number][] = [
    ["name", "description", m.description],
    ["property", "og:type", "website"],
    ["property", "og:url", m.url],
    ["property", "og:title", m.title],
    ["property", "og:description", m.description],
    ["property", "og:image", m.image],
    ["property", "og:image:secure_url", m.image],
    ["property", "og:image:type", "image/jpeg"],
    ["property", "og:image:width", m.width],
    ["property", "og:image:height", m.height],
    ["property", "og:image:alt", m.imageAlt],
    ["property", "og:locale", "pt_BR"],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", m.title],
    ["name", "twitter:description", m.description],
    ["name", "twitter:image", m.image],
    ["name", "twitter:image:alt", m.imageAlt],
  ];
  const keys = new Set(tags.map(([, key]) => key));
  // Remove all duplicates rather than append behind generic home metadata.
  const clean = html.replace(/<meta\b[^>]*>/gi, tag => {
    const key = tag.match(/\b(?:name|property)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    return key && keys.has(key) ? "" : tag;
  }).replace(/<link\b[^>]*>/gi, tag =>
    /\brel\s*=\s*["']canonical["']/i.test(tag) ? "" : tag);
  return clean.replace(/<title\b[^>]*>[\s\S]*?<\/title\s*>/i, `<title>${escape(m.title)}</title>`)
    .replace(/<\/head\s*>/i, [
      ...tags.map(([attr, key, value]) => `    <meta ${attr}="${key}" content="${escape(value)}" />`),
      `    <link rel="canonical" href="${escape(m.url)}" />`,
      "  </head>",
    ].join("\n"));
}
