import i18n from "@/i18n";
import { fmtDate } from "@/lib/formatLocale";

export function formatRelativeDate(iso: string, lang?: string): string {
  const _lang = lang ?? i18n.language ?? "pt";
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return i18n.t("date_just_now");
  if (m < 60) return i18n.t("date_min", { m });
  const h = Math.floor(m / 60);
  if (h < 24) return h === 1
    ? i18n.t("date_hour", { h })
    : i18n.t("date_hours", { h });
  const d = Math.floor(h / 24);
  if (d < 7)  return d === 1
    ? i18n.t("date_day", { d })
    : i18n.t("date_days", { d });
  return fmtDate(iso, { day: "2-digit", month: "short" }, _lang);
}
