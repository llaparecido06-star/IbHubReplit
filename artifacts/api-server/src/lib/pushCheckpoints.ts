import { createHash } from "node:crypto";
import { createSupabaseClient } from "./supabase.js";

export type PushCheckpoint = {
  token_fingerprint: string;
  state: "accepted" | "terminal";
  ticket_id: string | null;
  error_code: string | null;
};
const db = () => createSupabaseClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);
export const tokenFingerprint = (token: string) => createHash("sha256").update(token).digest("hex");

export async function readPushCheckpoints(deliveryKey: string): Promise<PushCheckpoint[]> {
  const { data, error } = await db().from("push_delivery_checkpoints")
    .select("token_fingerprint,state,ticket_id,error_code").eq("delivery_key", deliveryKey);
  if (error) throw new Error("Push checkpoint read unavailable");
  return data ?? [];
}
export async function savePushCheckpoints(deliveryKey: string, rows: PushCheckpoint[]): Promise<void> {
  if (!rows.length) return;
  const { error } = await db().from("push_delivery_checkpoints").upsert(
    rows.map(row => ({ ...row, delivery_key: deliveryKey, updated_at: new Date().toISOString() })),
    { onConflict: "delivery_key,token_fingerprint" },
  );
  if (error) throw new Error("Push checkpoint persistence unavailable");
}
export async function recordPushReceipt(ticketId: string, status: "ok" | "error", code: string | null): Promise<void> {
  const { error } = await db().from("push_delivery_checkpoints")
    .update({ receipt_status: status, error_code: code, updated_at: new Date().toISOString() })
    .eq("ticket_id", ticketId);
  if (error) throw new Error("Push receipt checkpoint unavailable");
}
