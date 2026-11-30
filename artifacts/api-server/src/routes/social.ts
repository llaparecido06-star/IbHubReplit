/**
 * Social-graph mutations: follow/unfollow and connection lifecycle.
 *
 * These operations were previously performed as direct Supabase writes from
 * the mobile client (anon key). Moving them here gives us:
 *   • server-side auth verification (resolveUserId)
 *   • supabaseAdmin for conversation_participants updates (anon RLS blocks these)
 *   • a single audit/log point for all social-graph mutations
 *   • rate limiting via the global API limiter in app.ts
 */

import { Router } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { resolveUserId } from "../lib/planCheck.js";

const router = Router();

const supabaseUrl            = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// ─── Follow / Unfollow ──────────────────────────────────────────────────────

/**
 * POST /api/social/follow/:targetId
 * Body: { isFollowing: boolean }
 *   isFollowing=true  → unfollow (delete the follows row)
 *   isFollowing=false → follow   (upsert the follows row)
 */
router.post("/social/follow/:targetId", async (req, res): Promise<void> => {
  const currentUserId = await resolveUserId(req, res);
  if (!currentUserId) return;

  const { targetId } = req.params;
  const { isFollowing } = req.body as { isFollowing?: boolean };

  if (!targetId || targetId === currentUserId) {
    res.status(400).json({ error: "Invalid target" });
    return;
  }

  try {
    if (isFollowing) {
      await supabaseAdmin
        .from("follows")
        .delete()
        .match({ follower_id: currentUserId, following_id: targetId });
    } else {
      await supabaseAdmin
        .from("follows")
        .upsert(
          { follower_id: currentUserId, following_id: targetId },
          { onConflict: "follower_id,following_id" },
        );
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Failed to toggle follow" });
  }
});

// ─── Connection request ─────────────────────────────────────────────────────

/**
 * POST /api/social/connect/:targetId
 * Sends a connection request and inserts a connection notification.
 * Also auto-follows the target (matches legacy mobile behaviour).
 */
router.post("/social/connect/:targetId", async (req, res): Promise<void> => {
  const currentUserId = await resolveUserId(req, res);
  if (!currentUserId) return;

  const { targetId } = req.params;

  if (!targetId || targetId === currentUserId) {
    res.status(400).json({ error: "Invalid target" });
    return;
  }

  try {
    // Never turn an established connection back into a pending request.
    // A stale mobile screen can retry this endpoint after the receiver already
    // accepted; the previous unconditional upsert caused the acceptance button
    // to reappear in their notifications.
    const { data: existingConnections, error: existingConnectionError } = await supabaseAdmin
      .from("connections")
      .select("id, status")
      .eq("requester_id", currentUserId)
      .eq("receiver_id", targetId)
      .order("created_at", { ascending: false });
    if (existingConnectionError) {
      res.status(500).json({ error: "Failed to check existing connection" });
      return;
    }

    const acceptedConnection = ((existingConnections as any[]) ?? [])
      .find((connection) => connection.status === "accepted");
    if (acceptedConnection) {
      res.json({ ok: true, status: "accepted", connectionId: acceptedConnection.id, created: false });
      return;
    }

    const latestConnection = ((existingConnections as any[]) ?? [])[0] as
      | { id: string; status: string }
      | undefined;
    if (latestConnection?.status === "pending") {
      res.json({ ok: true, status: "pending", connectionId: latestConnection.id, created: false });
      return;
    }

    let connectionId = latestConnection?.id;
    if (connectionId) {
      const { error: restoreError } = await supabaseAdmin
        .from("connections")
        .update({ status: "pending" })
        .eq("id", connectionId);
      if (restoreError) {
        res.status(500).json({ error: "Failed to send connection request" });
        return;
      }
    } else {
      const { data: createdConnection, error: createError } = await supabaseAdmin
        .from("connections")
        .insert({ requester_id: currentUserId, receiver_id: targetId, status: "pending" })
        .select("id")
        .single();
      if (createError || !createdConnection) {
        res.status(500).json({ error: "Failed to send connection request" });
        return;
      }
      connectionId = (createdConnection as any).id;
    }

    await supabaseAdmin
      .from("follows")
      .upsert(
        { follower_id: currentUserId, following_id: targetId },
        { onConflict: "follower_id,following_id" },
      );

    await supabaseAdmin.from("notifications").insert({
      user_id: targetId,
      actor_id: currentUserId,
      type: "connection",
      message: "enviou um pedido de conexão",
      metadata: { connection_id: connectionId, connection_event: "request" },
    });

    res.json({ ok: true, status: "pending", connectionId, created: true });
  } catch (err) {
    res.status(500).json({ error: "Failed to send connection request" });
  }
});

// ─── Remove connection ──────────────────────────────────────────────────────

/**
 * DELETE /api/social/connect/:targetId
 * Removes an accepted or pending connection between currentUser and target.
 */
router.delete("/social/connect/:targetId", async (req, res): Promise<void> => {
  const currentUserId = await resolveUserId(req, res);
  if (!currentUserId) return;

  const { targetId } = req.params;

  try {
    await supabaseAdmin
      .from("connections")
      .delete()
      .or(
        `and(requester_id.eq.${currentUserId},receiver_id.eq.${targetId}),` +
        `and(requester_id.eq.${targetId},receiver_id.eq.${currentUserId})`,
      );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Failed to remove connection" });
  }
});

// ─── Respond to connection ──────────────────────────────────────────────────

/**
 * POST /api/social/connect/:connectionId/respond
 * Body: { action: "accepted" | "rejected" }
 *
 * On accept:
 *   • Updates the connections row to status="accepted"
 *   • Auto-follows the requester from the receiver's side
 *   • Unlocks any existing DM conversations between the two users
 *     (uses supabaseAdmin so conversation_participants UPDATE succeeds —
 *      the anon-key RLS blocks this update from the client)
 */
router.post("/social/connect/:connectionId/respond", async (req, res): Promise<void> => {
  const currentUserId = await resolveUserId(req, res);
  if (!currentUserId) return;

  const { connectionId } = req.params;
  const { action } = req.body as { action?: string };

  if (action !== "accepted" && action !== "rejected") {
    res.status(400).json({ error: "action must be 'accepted' or 'rejected'" });
    return;
  }

  try {
    if (action === "rejected") {
      await supabaseAdmin.from("connections").delete().eq("id", connectionId);
      res.json({ ok: true });
      return;
    }

    // Verify the caller is the receiver
    const { data: connRow, error: fetchErr } = await supabaseAdmin
      .from("connections")
      .select("requester_id, receiver_id")
      .eq("id", connectionId)
      .single();

    if (fetchErr || !connRow) {
      res.status(404).json({ error: "Connection not found" });
      return;
    }
    if ((connRow as any).receiver_id !== currentUserId) {
      res.status(403).json({ error: "Not your connection to accept" });
      return;
    }

    const { error: updateErr } = await supabaseAdmin
      .from("connections")
      .update({ status: "accepted" })
      .eq("id", connectionId);
    if (updateErr) {
      res.status(500).json({ error: "Failed to accept connection" });
      return;
    }

    const userId1 = (connRow as any).requester_id as string;
    const userId2 = (connRow as any).receiver_id as string;

    // Auto-follow the requester (receiver follows requester on accept)
    await supabaseAdmin
      .from("follows")
      .upsert(
        { follower_id: userId2, following_id: userId1 },
        { onConflict: "follower_id,following_id" },
      );

    // Unlock shared DM conversations — requires supabaseAdmin; anon RLS blocks this
    const { data: convos1 } = await supabaseAdmin
      .from("conversation_participants")
      .select("conversation_id")
      .eq("user_id", userId1);

    if (convos1 && convos1.length > 0) {
      const ids1 = (convos1 as any[]).map((c) => c.conversation_id);
      const { data: shared } = await supabaseAdmin
        .from("conversation_participants")
        .select("conversation_id")
        .eq("user_id", userId2)
        .in("conversation_id", ids1);

      if (shared && shared.length > 0) {
        const sharedIds = (shared as any[]).map((c) => c.conversation_id);
        await supabaseAdmin
          .from("conversation_participants")
          .update({ accepted: true })
          .in("conversation_id", sharedIds)
          .in("user_id", [userId1, userId2]);
      }
    }

    // Return requesterId so the mobile client can dispatch the push notification
    res.json({ ok: true, requesterId: userId1 });
  } catch (err) {
    res.status(500).json({ error: "Failed to respond to connection" });
  }
});

export default router;
