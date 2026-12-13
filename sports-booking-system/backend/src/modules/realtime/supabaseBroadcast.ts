import { env } from "../../config/env.js";

const BROADCAST_TIMEOUT_MS = 1500;

function isConfigured() {
  return (
    env.NODE_ENV !== "test" &&
    !process.env.NODE_TEST_CONTEXT &&
    Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY)
  );
}

type BroadcastMessage = {
  topic: string;
  event: string;
  payload: Record<string, unknown>;
};

/**
 * Sends lightweight, PII-free push signals via Supabase Realtime Broadcast HTTP API.
 * Works identically on Vercel Serverless (no persistent WebSocket needed on backend) and local Node.
 * Never throws: if Supabase Broadcast is unconfigured or momentarily slow, clients still catch up
 * via `live_sync_versions` snapshot polling without losing events.
 */
async function sendBroadcast(messages: BroadcastMessage[]): Promise<void> {
  if (!isConfigured() || messages.length === 0) return;

  const baseUrl = env.SUPABASE_URL!.replace(/\/+$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY!;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BROADCAST_TIMEOUT_MS);
  if (typeof timer.unref === "function") timer.unref();

  try {
    await fetch(`${baseUrl}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ messages }),
      signal: controller.signal
    });
  } catch {
    // Non-critical: live_sync_versions DB polling guarantees eventual consistency.
  } finally {
    clearTimeout(timer);
  }
}

/** Public live-sync signal: carries only domain names and monotonic version integers (zero PII/admin meta). */
export function broadcastSupabaseLiveSync(payload: { domains: string[]; versions: Record<string, number> }) {
  return sendBroadcast([
    {
      topic: "sportbooking:live-sync",
      event: "sync:updated",
      payload: {
        domains: payload.domains,
        versions: payload.versions,
        ts: Date.now()
      }
    }
  ]);
}

/** Instant court-level availability / slot-hold signal (public courtId only, zero customer PII). */
export function broadcastSupabaseCourt(courtId: string, kind: "availability" | "slot-hold" = "availability") {
  if (!courtId) return Promise.resolve();
  return sendBroadcast([
    {
      topic: `sportbooking:court:${courtId}`,
      event: "court:availability-updated",
      payload: { courtId, kind, ts: Date.now() }
    }
  ]);
}

/** Instant team-post chat/member wakeup signal (IDs/kind only; clients fetch authorized messages via API). */
export function broadcastSupabaseTeamPost(postId: string, kind: string) {
  if (!postId) return Promise.resolve();
  return sendBroadcast([
    {
      topic: `sportbooking:team-post:${postId}`,
      event: "team-post:updated",
      payload: { postId, kind, ts: Date.now() }
    }
  ]);
}
