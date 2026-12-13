import type { Socket } from "socket.io-client";
import { TOKEN_KEY } from "./constants";

type Listener = (...args: any[]) => void;

export interface SocketHandle {
  readonly connected: boolean;
  on(event: string, listener: Listener): this;
  off(event: string, listener?: Listener): this;
  emit(event: string, ...args: unknown[]): this;
  disconnect(): this;
}

const socketBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080/api").replace(/\/api\/?$/, "");
// Vercel Serverless does not hold persistent WebSocket upgrades; skip loading socket.io-client completely.
export const isVercelServerless = /\.vercel\.app(?:\/|$)/i.test(socketBaseUrl);

const SUBSCRIBE_EVENTS: Record<string, string> = {
  "court:subscribe": "court:unsubscribe",
  "court-ops:subscribe": "court-ops:unsubscribe",
  "booking:subscribe": "booking:unsubscribe",
  "team-post:subscribe": "team-post:unsubscribe"
};
const UNSUBSCRIBE_TO_SUBSCRIBE = Object.fromEntries(
  Object.entries(SUBSCRIBE_EVENTS).map(([sub, unsub]) => [unsub, sub])
) as Record<string, string>;

const noopSocket: SocketHandle = {
  get connected() {
    return false;
  },
  on() {
    return this;
  },
  off() {
    return this;
  },
  emit() {
    return this;
  },
  disconnect() {
    return this;
  }
};

class LazySocketHandle implements SocketHandle {
  private real: Socket | null = null;
  private disposed = false;
  private listeners = new Map<string, Set<Listener>>();
  private pendingEmits: Array<{ event: string; args: unknown[] }> = [];
  // Tracks active room subscriptions (event -> Map<roomId, refCount>) so every reconnect rejoins automatically.
  private activeRooms = new Map<string, Map<string, number>>();
  private fallbackToken: string;

  constructor(accessToken: string) {
    this.fallbackToken = accessToken;
    void import("socket.io-client").then(({ io }) => {
      if (this.disposed) return;
      const client = io(socketBaseUrl, {
        auth: (cb) => cb({ token: localStorage.getItem(TOKEN_KEY) || this.fallbackToken }),
        autoConnect: true,
        transports: ["websocket", "polling"],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 15_000
      });
      this.real = client;

      client.on("connect", () => {
        for (const [subEvent, roomCounts] of this.activeRooms.entries()) {
          for (const [roomId, count] of roomCounts.entries()) {
            if (count > 0) client.emit(subEvent, roomId);
          }
        }
      });

      for (const [event, handlers] of this.listeners.entries()) {
        for (const handler of handlers) client.on(event, handler);
      }
      for (const item of this.pendingEmits) {
        if (!(item.event in SUBSCRIBE_EVENTS)) {
          client.emit(item.event, ...item.args);
        }
      }
      this.pendingEmits = [];
    });
  }

  get connected() {
    return this.real?.connected ?? false;
  }

  updateToken(nextToken: string) {
    this.fallbackToken = nextToken;
  }

  on(event: string, listener: Listener) {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
    this.real?.on(event, listener);
    return this;
  }

  off(event: string, listener?: Listener) {
    if (listener) {
      this.listeners.get(event)?.delete(listener);
      this.real?.off(event, listener);
    } else {
      this.listeners.delete(event);
      this.real?.off(event);
    }
    return this;
  }

  emit(event: string, ...args: unknown[]) {
    const firstArg = typeof args[0] === "string" ? args[0].trim() : "";
    if (firstArg && event in SUBSCRIBE_EVENTS) {
      let map = this.activeRooms.get(event);
      if (!map) {
        map = new Map();
        this.activeRooms.set(event, map);
      }
      const next = (map.get(firstArg) ?? 0) + 1;
      map.set(firstArg, next);
      if (next === 1 && this.real?.connected) {
        this.real.emit(event, firstArg);
      }
      return this;
    }
    if (firstArg && event in UNSUBSCRIBE_TO_SUBSCRIBE) {
      const subEvent = UNSUBSCRIBE_TO_SUBSCRIBE[event];
      const map = this.activeRooms.get(subEvent);
      if (map) {
        const next = Math.max(0, (map.get(firstArg) ?? 1) - 1);
        if (next === 0) {
          map.delete(firstArg);
          if (this.real?.connected) this.real.emit(event, firstArg);
        } else {
          map.set(firstArg, next);
        }
      }
      return this;
    }

    if (this.real) {
      this.real.emit(event, ...args);
    } else if (!this.disposed) {
      this.pendingEmits.push({ event, args });
    }
    return this;
  }

  disconnect() {
    this.disposed = true;
    this.listeners.clear();
    this.pendingEmits = [];
    this.activeRooms.clear();
    this.real?.disconnect();
    this.real = null;
    return this;
  }
}

let activeHandle: LazySocketHandle | null = null;

export function getSocket(accessToken?: string | null): SocketHandle {
  const token = accessToken?.trim();
  if (isVercelServerless || !token) return noopSocket;
  if (activeHandle) {
    activeHandle.updateToken(token);
    return activeHandle;
  }
  activeHandle = new LazySocketHandle(token);
  return activeHandle;
}

export function disconnectSocket() {
  activeHandle?.disconnect();
  activeHandle = null;
}

export function isSocketConnected() {
  return Boolean(activeHandle?.connected);
}
