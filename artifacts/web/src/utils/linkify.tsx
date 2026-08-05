import React from "react";

// Matches https?:// URLs, www. URLs, and emails — mirrors the mobile LinkText regex
const URL_RE =
  /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+|[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g;
// Strip trailing punctuation that is unlikely to be part of the URL
const TRAILING_PUNCT = /[.,;:!?)\]}"'»…]+$/;

const LINK_STYLE: React.CSSProperties = {
  color: "#c9a84c",
  textDecoration: "underline",
  wordBreak: "break-all",
  cursor: "pointer",
};

export function linkifyText(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let last = 0;
  const re = new RegExp(URL_RE.source, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    let raw = match[0];
    const start = match.index;
    // Strip trailing punctuation
    const trail = raw.match(TRAILING_PUNCT);
    if (trail) raw = raw.slice(0, raw.length - trail[0].length);
    if (!raw) { re.lastIndex = start + match[0].length; continue; }

    if (start > last) nodes.push(text.slice(last, start));

    const isEmail = raw.includes("@") && !raw.includes("/");
    const href = isEmail
      ? `mailto:${raw}`
      : raw.startsWith("www.")
        ? `https://${raw}`
        : raw;

    nodes.push(
      <a
        key={start}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        style={LINK_STYLE}
        onClick={(e) => e.stopPropagation()}
      >
        {raw}
      </a>,
    );
    last = start + raw.length;
    re.lastIndex = last;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}
