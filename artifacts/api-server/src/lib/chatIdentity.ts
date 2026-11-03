import type { createSupabaseClient } from "./supabase.js";

/** Chat foreign keys reference profiles.id, not necessarily the Auth UUID. */
export async function resolveChatIdentity(db: ReturnType<typeof createSupabaseClient>, candidate: string) {
  const { data, error } = await db.from("profiles").select("id,user_id")
    .or(`id.eq.${candidate},user_id.eq.${candidate}`).limit(2);
  if (error) throw new Error("chat_identity_unavailable");
  const rows = data ?? [];
  const profile = rows.find(row => row.id === candidate) ?? (rows.length === 1 ? rows[0] : null);
  if (!profile) return null;
  return { id: profile.id as string, aliases: [...new Set([candidate, ...rows.flatMap(row => [row.id, row.user_id])].filter(Boolean))] as string[] };
}
