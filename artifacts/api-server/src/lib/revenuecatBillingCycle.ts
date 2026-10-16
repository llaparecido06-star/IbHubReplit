/** Use the store's nominal dates, never the extended billing-grace deadline. */
export function revenueCatBillingDay(subscription: {
  purchase_date?: string; original_purchase_date?: string; expires_date?: string | null;
}): number {
  const start = Date.parse(subscription.purchase_date ?? "");
  const end = Date.parse(subscription.expires_date ?? "");
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    throw new Error("RevenueCat billing cycle could not be verified");
  }
  const startDate = new Date(start), endDate = new Date(end);
  const clampedDay = (date: Date, day: number) =>
    Math.min(day, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate());
  const matches = (day: number) => startDate.getUTCDate() === clampedDay(startDate, day)
    && endDate.getUTCDate() === clampedDay(endDate, day);
  const original = Date.parse(subscription.original_purchase_date ?? "");
  if (Number.isFinite(original) && original <= start) {
    const day = new Date(original).getUTCDate();
    if (matches(day)) return day;
  }
  const day = Math.max(startDate.getUTCDate(), endDate.getUTCDate());
  if (!matches(day)) throw new Error("Ambiguous RevenueCat billing cycle");
  return day;
}
