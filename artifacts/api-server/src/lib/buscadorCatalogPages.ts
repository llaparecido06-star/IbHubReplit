type Page<T> = {
  data: T[] | null;
  error: { message: string } | null;
  count: number | null;
};

/** Read every filtered relationship before grouping/paginating entities.
 * PostgREST can cap a response, even when the query omits limit(). Returning
 * a truncated first page silently hides names and gives a false total.
 * Callers must order by name AND unique id so tied names remain stable.
 */
export async function readBuscadorCatalog<T extends { id: string }>(
  page: (from: number, to: number) => PromiseLike<Page<T>>,
): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const rows: T[] = [];
  const ids = new Set<string>();
  let total: number | null = null;
  while (total === null || rows.length < total) {
    const result = await page(rows.length, rows.length + 499);
    if (result.error) return { data: null, error: result.error };
    if (result.count === null || !Number.isSafeInteger(result.count) || result.count < 0 || result.count > 100000
      || (total !== null && total !== result.count))
      return { data: null, error: { message: "O catálogo mudou ou não pôde ser lido por completo. Tente novamente." } };
    total = result.count;
    for (const row of result.data ?? []) {
      if (ids.has(row.id)) return { data: null, error: { message: "O catálogo mudou durante a leitura. Tente novamente." } };
      ids.add(row.id);
      rows.push(row);
    }
    if (rows.length > total || (!result.data?.length && rows.length < total))
      return { data: null, error: { message: "Não foi possível carregar o catálogo completo." } };
  }
  return { data: rows, error: null };
}
