/**
 * Zero-dependency Supabase Realtime Broadcast WebSocket client (Phoenix v1 protocol).
 * Provides <200ms cross-instance push on Vercel Serverless (where Socket.IO cannot run)
 * whenever VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are configured.
 * Falls back transparently to live_sync_versions polling when unconfigured or offline.
 */

type BroadcastCallback = (event: string, payload: Record<string, unknown>) => void;
type StatusCallback = (connected: boolean) => void;

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

export const isSupabaseRealtimeConfigured = Boolean(rawUrl && rawAnonKey);

function buildWsUrl() {
  if (!rawUrl || !rawAnonKey) return null;
  const wsBase = rawUrl.replace(/\/+$/, "").replace(/^http/i, "ws");
  return `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(rawAnonKey)}&vsn=1.0.0`;
}

class SupabaseBroadcastClient {
  private ws: WebSocket | null = null;
  private refCounter = 0;
  private heartbeatTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private connected = false;
  private topics = new Map<string, Set<BroadcastCallback>>();
  private statusListeners = new Set<StatusCallback>();

  private nextRef() {
    this.refCounter += 1;
    return String(this.refCounter);
  }

  private setConnected(next: boolean) {
    if (this.connected === next) return;
    this.connected = next;
    for (const cb of this.statusListeners) {
      try {
        cb(next);
      } catch {
        // Keep other listeners running
      }
    }
  }

  private send(msg: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private joinTopic(topic: string) {
    this.send({
      topic: `realtime:${topic}`,
      event: "phx_join",
      payload: { config: { broadcast: { self: false, ack: false } } },
      ref: this.nextRef()
    });
  }

  private leaveTopic(topic: string) {
    this.send({
      topic: `realtime:${topic}`,
      event: "phx_leave",
      payload: {},
      ref: this.nextRef()
    });
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      this.send({ topic: "phoenix", event: "heartbeat", payload: {}, ref: this.nextRef() });
    }, 25_000);
  }

  private stopHeartbeat() {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer !== null || this.topics.size === 0) return;
    const delay = Math.min(15_000, 1000 * 2 ** Math.min(this.reconnectAttempt, 4));
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.topics.size > 0) this.connect();
    }, delay);
  }

  private connect() {
    if (typeof window === "undefined" || typeof WebSocket === "undefined") return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    const url = buildWsUrl();
    if (!url) return;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempt = 0;
        this.setConnected(true);
        this.startHeartbeat();
        for (const topic of this.topics.keys()) {
          this.joinTopic(topic);
        }
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as {
            topic?: string;
            event?: string;
            payload?: { event?: string; payload?: Record<string, unknown> };
          };
          if (msg.event !== "broadcast" || !msg.topic?.startsWith("realtime:")) return;
          const topic = msg.topic.slice("realtime:".length);
          const callbacks = this.topics.get(topic);
          if (!callbacks?.size) return;
          const innerEvent = msg.payload?.event ?? "broadcast";
          const innerPayload = (msg.payload?.payload ?? {}) as Record<string, unknown>;
          for (const cb of callbacks) {
            try {
              cb(innerEvent, innerPayload);
            } catch {
              // Isolate listener errors
            }
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        ws.close();
      };

      ws.onclose = () => {
        this.stopHeartbeat();
        if (this.ws === ws) this.ws = null;
        this.setConnected(false);
        this.scheduleReconnect();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  subscribe(topic: string, callback: BroadcastCallback): () => void {
    if (!isSupabaseRealtimeConfigured || !topic) return () => undefined;
    let set = this.topics.get(topic);
    const isNew = !set;
    if (!set) {
      set = new Set();
      this.topics.set(topic, set);
    }
    set.add(callback);

    if (!this.ws) {
      this.connect();
    } else if (isNew && this.ws.readyState === WebSocket.OPEN) {
      this.joinTopic(topic);
    }

    return () => {
      const current = this.topics.get(topic);
      if (!current) return;
      current.delete(callback);
      if (current.size === 0) {
        this.topics.delete(topic);
        this.leaveTopic(topic);
      }
      if (this.topics.size === 0) {
        this.stopHeartbeat();
        if (this.reconnectTimer !== null) {
          window.clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        this.ws?.close();
        this.ws = null;
        this.setConnected(false);
      }
    };
  }

  onStatus(cb: StatusCallback): () => void {
    this.statusListeners.add(cb);
    cb(this.connected);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  isConnected() {
    return this.connected;
  }
}

const client = new SupabaseBroadcastClient();

export function subscribeSupabaseTopic(topic: string, callback: BroadcastCallback) {
  return client.subscribe(topic, callback);
}

export function onSupabaseRealtimeStatus(cb: StatusCallback) {
  return client.onStatus(cb);
}

export function isSupabaseRealtimeConnected() {
  return client.isConnected();
}
