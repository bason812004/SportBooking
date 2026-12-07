import type { Socket } from "socket.io-client";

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
const isVercelServerless = /\.vercel\.app(?:\/|$)/i.test(socketBaseUrl);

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

  constructor(accessToken: string) {
    void import("socket.io-client").then(({ io }) => {
      if (this.disposed) return;
      const client = io(socketBaseUrl, {
        auth: { token: accessToken },
        autoConnect: true,
        transports: ["websocket"],
        reconnectionAttempts: 5
      });
      this.real = client;
      for (const [event, handlers] of this.listeners.entries()) {
        for (const handler of handlers) client.on(event, handler);
      }
      for (const item of this.pendingEmits) {
        client.emit(item.event, ...item.args);
      }
      this.pendingEmits = [];
    });
  }

  get connected() {
    return this.real?.connected ?? false;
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
    this.real?.disconnect();
    this.real = null;
    return this;
  }
}

let activeHandle: LazySocketHandle | null = null;
let socketToken: string | null = null;

export function getSocket(accessToken: string): SocketHandle {
  if (isVercelServerless) return noopSocket;
  if (activeHandle && socketToken === accessToken) return activeHandle;
  activeHandle?.disconnect();
  socketToken = accessToken;
  activeHandle = new LazySocketHandle(accessToken);
  return activeHandle;
}

export function disconnectSocket() {
  activeHandle?.disconnect();
  activeHandle = null;
  socketToken = null;
}
