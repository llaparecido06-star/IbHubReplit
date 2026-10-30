// São Paulo/Brasília civil dates. National holidays only; not local holidays
// or optional government holidays (Carnival/Corpus Christi).
const dateInBrazil = (date: Date) => date.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
export function isBrazilBusinessDay(day: string): boolean {
  const date = new Date(`${day}T12:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) throw new Error("Invalid civil date");
  if ([0, 6].includes(date.getUTCDay())) return false;
  if (["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"].includes(day.slice(5))) return false;
  // Gregorian Easter (Meeus), including Good Friday.
  const y = date.getUTCFullYear(), a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const easter = new Date(Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, (h + l - 7 * m + 114) % 31 + 1));
  easter.setUTCDate(easter.getUTCDate() - 2);
  return day !== easter.toISOString().slice(0, 10);
}
export function afterBrazilBusinessDays(from: Date, days: number): string {
  if (!Number.isFinite(from.getTime()) || !Number.isInteger(days) || days < 1) throw new Error("Invalid business-day schedule");
  const cursor = new Date(`${dateInBrazil(from)}T12:00:00Z`);
  for (let remaining = days; remaining > 0;) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (isBrazilBusinessDay(cursor.toISOString().slice(0, 10))) remaining--;
  }
  // 09:00 Brasília. These future dates use Brazil's current UTC-3 rules.
  return cursor.toISOString();
}
