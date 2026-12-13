export type MobileLiveSyncDomain =
  | "vouchers"
  | "courts"
  | "categories"
  | "blogs"
  | "tournaments"
  | "reviews"
  | "bookings"
  | "slot-holds"
  | "services"
  | "inventory"
  | "team-posts"
  | "notifications"
  | "reports"
  | "partners"
  | "finance"
  | "users";

export type MobileLiveSyncSnapshot = {
  serverTime: string;
  versions: Record<string, number>;
  meta: Record<string, { lastEntityId: string | null; lastAction: string | null; updatedAt: string }>;
  userState: {
    locked: boolean;
    revoked?: boolean;
    unreadCount: number;
    latestNotification: {
      id: string;
      title: string;
      content: string;
      type: string;
      metadata: Record<string, unknown> | null;
      isRead: boolean;
      createdAt: string;
    } | null;
  } | null;
};

let domainVersions: Record<string, number> = {};

export function setMobileDomainVersions(versions: Record<string, number>) {
  domainVersions = { ...domainVersions, ...versions };
}

export function resolveMobilePublicGetDomain(rawUrl?: string): MobileLiveSyncDomain | null {
  if (!rawUrl) return null;
  const path = rawUrl.split("?")[0] ?? "";
  if (path.startsWith("/realtime/sync")) return null;
  if (/^\/courts\/[^/]+\/reviews/.test(path)) return "reviews";
  if (path === "/vouchers" || path.startsWith("/vouchers/")) return "vouchers";
  if (path === "/courts" || path.startsWith("/courts/")) return "courts";
  if (path === "/categories" || path.startsWith("/categories/") || path === "/sport-types") return "categories";
  if (path === "/blogs" || path.startsWith("/blogs/")) return "blogs";
  if (path === "/tournaments" || path.startsWith("/tournaments/")) return "tournaments";
  if (path === "/team-posts" || path.startsWith("/team-posts/")) return "team-posts";
  if (path === "/services" || path.startsWith("/services/")) return "services";
  return null;
}

export function getMobilePublicGetVersionTag(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  const path = rawUrl.split("?")[0] ?? "";
  if (path.startsWith("/realtime/sync")) return undefined;
  if (/^\/courts\/[^/]+\/weekly-schedule$/.test(path)) {
    const cv = domainVersions.courts ?? 0;
    const vv = domainVersions.vouchers ?? 0;
    const bv = domainVersions.bookings ?? 0;
    const hv = domainVersions["slot-holds"] ?? 0;
    if (cv === 0 && vv === 0 && bv === 0 && hv === 0) return undefined;
    return `${cv}-${vv}-${bv}-${hv}`;
  }
  const domain = resolveMobilePublicGetDomain(rawUrl);
  const version = domain ? domainVersions[domain] : undefined;
  return version !== undefined ? String(version) : undefined;
}

// ── Zero-dependency Supabase Realtime Broadcast WebSocket for Mobile (<200ms push on Vercel Serverless) ──
type BroadcastCallback = (event: string, payload: Record<string, unknown>) => void;
type StatusCallback = (connected: boolean) => void;

const rawSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const rawSupabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();

export const isMobileSupabaseRealtimeConfigured = Boolean(rawSupabaseUrl && rawSupabaseAnonKey);

function buildWsUrl() {
  if (!rawSupabaseUrl || !rawSupabaseAnonKey) return null;
  const wsBase = rawSupabaseUrl.replace(/\/+$/, "").replace(/^http/i, "ws");
  return `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(rawSupabaseAnonKey)}&vsn=1.0.0`;
}

class MobileSupabaseRealtimeClient {
  private ws: WebSocket | null = null;
  private refCounter = 0;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private connected = false;
  private paused = false;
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
        // Isolate callback errors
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

  private stopTimers() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private scheduleReconnect() {
    if (this.paused || this.reconnectTimer || this.topics.size === 0) return;
    const delay = Math.min(15_000, 1000 * 2 ** Math.min(this.reconnectAttempt, 4));
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.paused && this.topics.size > 0) this.connect();
    }, delay);
  }

  private connect() {
    if (this.paused || typeof WebSocket === "undefined") return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    const url = buildWsUrl();
    if (!url) return;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;
      ws.onopen = () => {
        this.reconnectAttempt = 0;
        this.setConnected(true);
        if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = setInterval(() => {
          this.send({ topic: "phoenix", event: "heartbeat", payload: {}, ref: this.nextRef() });
        }, 25_000);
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
      ws.onerror = () => ws.close();
      ws.onclose = () => {
        if (this.heartbeatTimer) {
          clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = null;
        }
        if (this.ws === ws) this.ws = null;
        this.setConnected(false);
        this.scheduleReconnect();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      this.stopTimers();
      this.ws?.close();
      this.ws = null;
      this.setConnected(false);
    } else if (this.topics.size > 0) {
      this.reconnectAttempt = 0;
      this.connect();
    }
  }

  subscribe(topic: string, callback: BroadcastCallback): () => void {
    if (!isMobileSupabaseRealtimeConfigured || !topic) return () => undefined;
    let set = this.topics.get(topic);
    const isNew = !set;
    if (!set) {
      set = new Set();
      this.topics.set(topic, set);
    }
    set.add(callback);

    if (!this.paused) {
      if (!this.ws) this.connect();
      else if (isNew && this.ws.readyState === WebSocket.OPEN) this.joinTopic(topic);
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
        this.stopTimers();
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

const mobileRealtimeClient = new MobileSupabaseRealtimeClient();

export function subscribeMobileSupabaseTopic(topic: string, callback: BroadcastCallback) {
  return mobileRealtimeClient.subscribe(topic, callback);
}

export function onMobileSupabaseRealtimeStatus(cb: StatusCallback) {
  return mobileRealtimeClient.onStatus(cb);
}

export function setMobileRealtimePaused(paused: boolean) {
  mobileRealtimeClient.setPaused(paused);
}

export function isMobileSupabaseRealtimeConnected() {
  return mobileRealtimeClient.isConnected();
}
