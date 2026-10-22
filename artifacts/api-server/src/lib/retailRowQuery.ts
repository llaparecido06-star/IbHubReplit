/** Read-only query adapter over an already bounded, period-specific snapshot.
 * Keeps the existing Retail filters/renderers identical for both physical schemas.
 */
export type RetailRow = Record<string, any>;
export class RetailRowQuery implements PromiseLike<{ data: RetailRow[]; error: null }> {
  private predicates: Array<(row: RetailRow) => boolean> = [];
  private sorting: Array<[string, boolean]> = [];
  private bounds?: [number, number];
  private signal?: AbortSignal;
  constructor(private readonly rows: RetailRow[]) {}
  select(_columns: string) { return this; }
  private key(key: string) { return key.replaceAll('"', ""); }
  eq(key: string, value: unknown) {
    const field = this.key(key);
    this.predicates.push(row => String(row[field]) === String(value));
    return this;
  }
  in(key: string, values: unknown[]) {
    const field = this.key(key), allowed = new Set(values.map(String));
    this.predicates.push(row => allowed.has(String(row[field])));
    return this;
  }
  ilike(key: string, pattern: string) {
    const field = this.key(key);
    const regex = new RegExp("^" + pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replaceAll("%", ".*").replaceAll("_", ".") + "$", "iu");
    this.predicates.push(row => regex.test(String(row[field] ?? "")));
    return this;
  }
  order(key: string, options: { ascending?: boolean } = {}) {
    this.sorting.push([this.key(key), options.ascending !== false]); return this;
  }
  range(start: number, end: number) { this.bounds = [start, end + 1]; return this; }
  limit(count: number) { this.bounds = [0, count]; return this; }
  abortSignal(signal: AbortSignal) { this.signal = signal; return this; }
  then<TResult1 = { data: RetailRow[]; error: null }, TResult2 = never>(
    fulfilled?: ((value: { data: RetailRow[]; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
    rejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve().then(() => {
      this.signal?.throwIfAborted();
      let data = this.rows.filter(row => this.predicates.every(test => test(row)));
      if (this.sorting.length) data.sort((a, b) => {
        for (const [key, asc] of this.sorting) {
          const cmp = typeof a[key] === "number" && typeof b[key] === "number"
            ? a[key] - b[key] : String(a[key] ?? "").localeCompare(String(b[key] ?? ""));
          if (cmp) return asc ? cmp : -cmp;
        }
        return 0;
      });
      if (this.bounds) data = data.slice(...this.bounds);
      return { data, error: null };
    }).then(fulfilled, rejected);
  }
}
