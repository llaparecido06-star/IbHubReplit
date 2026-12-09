import { useState } from "react";
import { useTranslation } from "react-i18next";

/** Shows a long list a page at a time (in the browser). `more()` reveals the next page. */
export function usePaged<T>(items: T[], pageSize = 30) {
  const [shown, setShown] = useState(pageSize);
  return {
    visible: items.slice(0, shown),
    total: items.length,
    remaining: Math.max(0, items.length - shown),
    more: () => setShown((s) => s + pageSize),
  };
}

/** "Load more (N)" button for a list shown with `usePaged`. Renders nothing when everything is visible. */
export function LoadMore({ p }: { p: { remaining: number; more: () => void } }) {
  const { t } = useTranslation();
  if (p.remaining <= 0) return null;
  return (
    <button
      type="button"
      onClick={p.more}
      style={{
        alignSelf: "center", margin: "12px auto 4px", padding: "10px 28px", borderRadius: 22,
        border: "1.5px solid #c9a84c", background: "#fff", color: "#0d1b2a", fontWeight: 700, fontSize: 14, cursor: "pointer",
      }}
    >
      {t("list_load_more")} ({p.remaining})
    </button>
  );
}
