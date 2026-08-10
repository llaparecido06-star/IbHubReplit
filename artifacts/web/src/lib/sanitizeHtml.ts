import DOMPurify from "dompurify";

/**
 * Sanitize article HTML before rendering with dangerouslySetInnerHTML.
 * Allows the tags produced by the Tiptap editor (headings, lists, links, basic
 * inline formatting) and forces external links to open safely in a new tab.
 */
export function sanitizeHtml(dirty: string | null | undefined): string {
  if (!dirty) return "";
  const clean = DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: [
      "p", "br", "strong", "b", "em", "i", "u", "s", "blockquote",
      "h2", "h3", "h4", "ul", "ol", "li", "a", "code", "pre", "hr", "span",
    ],
    ALLOWED_ATTR: ["href", "target", "rel"],
  });
  return clean;
}

// Force safe attributes on anchor tags (open in new tab, no referrer leak).
if (typeof window !== "undefined") {
  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (node.tagName === "A") {
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noopener noreferrer nofollow");
    }
  });
}
