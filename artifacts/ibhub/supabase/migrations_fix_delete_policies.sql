-- Fix: add missing DELETE policies for connections and messages tables.
-- Both were silently blocked by RLS — Supabase returned error=null but
-- deleted/updated 0 rows, causing the client to think the operation
-- succeeded while the data remained unchanged in the database.

-- 1. connections: allow either party to remove the connection
create policy "connections_delete" on public.connections for delete
  using (auth.uid() = requester_id or auth.uid() = receiver_id);

-- 2. messages: allow the original sender to soft-delete their own message
--    (sets deleted_at; the message row stays for delivery receipts / reply quotes)
create policy "messages_update" on public.messages for update
  using (auth.uid() = sender_id);
