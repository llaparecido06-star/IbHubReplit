/** Only current server-authorized invitations; no acceptance or business-state changes. */
export function validPendingInvitations<T extends { id: string; expires_at: string; contract_state?: string }>(
  list: T[] | null | undefined, now = Date.now(),
): T[] {
  if (!Array.isArray(list)) return [];
  return list.filter(i => {
    const exp = Date.parse(i?.expires_at);
    const state = i?.contract_state;
    return !!i?.id && Number.isFinite(exp) && exp > now
      && (state === undefined || state === "draft" || state === "active");
  });
}
