// The admin API returns percentage points (14.7), not a ratio (0.147).
export function formatReferralConversionRate(percentage: number): string {
  return `${percentage.toFixed(1)}%`;
}
