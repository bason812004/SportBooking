export type LiveSyncDomain =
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

export type LiveSyncDomainMeta = {
  lastEntityId: string | null;
  lastAction: string | null;
  updatedAt: string;
};

export type LiveSyncUserState = {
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
};

export type LiveSyncSnapshot = {
  serverTime: string;
  versions: Record<string, number>;
  meta: Record<string, LiveSyncDomainMeta>;
  userState: LiveSyncUserState | null;
};

const CHANNEL_NAME = "sportbooking:live-sync";
const STORAGE_PING_KEY = "sportbooking:live-sync-ping";

let domainVersions: Record<string, number> = {};
const domainListeners = new Map<string, Set<(meta?: LiveSyncDomainMeta) => void>>();

let sharedChannel: BroadcastChannel | null = null;
function getChannel() {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  if (!sharedChannel) {
    try {
      sharedChannel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      sharedChannel = null;
    }
  }
  return sharedChannel;
}

export function setDomainVersions(versions: Record<string, number>) {
  domainVersions = { ...domainVersions, ...versions };
}

export function getDomainVersion(domain: LiveSyncDomain): number | undefined {
  return domainVersions[domain];
}

export function getPublicGetVersionTag(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  const path = rawUrl.split("?")[0];
  if (
    path.startsWith("/realtime/sync") ||
    path.startsWith("/admin/") ||
    path.startsWith("/partner/") ||
    path.startsWith("/recipient/")
  ) {
    return undefined;
  }
  if (/^\/courts\/[^/]+\/weekly-schedule$/.test(path)) {
    const cv = domainVersions.courts ?? 0;
    const vv = domainVersions.vouchers ?? 0;
    const bv = domainVersions.bookings ?? 0;
    const hv = domainVersions["slot-holds"] ?? 0;
    if (cv === 0 && vv === 0 && bv === 0 && hv === 0) return undefined;
    return `${cv}-${vv}-${bv}-${hv}`;
  }
  if (/^\/courts\/[^/]+\/availability$/.test(path)) {
    const cv = domainVersions.courts ?? 0;
    const bv = domainVersions.bookings ?? 0;
    const hv = domainVersions["slot-holds"] ?? 0;
    if (cv === 0 && bv === 0 && hv === 0) return undefined;
    return `${cv}-${bv}-${hv}`;
  }
  const domain = resolvePublicGetDomain(rawUrl);
  const version = domain ? domainVersions[domain] : undefined;
  return version !== undefined ? String(version) : undefined;
}

/**
 * Maps public GET endpoints to their live-sync domain so Axios can append `_v=<version>`
 * and cleanly bust Vercel Edge CDN + backend in-memory caches the moment data changes.
 */
export function resolvePublicGetDomain(rawUrl?: string): LiveSyncDomain | null {
  if (!rawUrl) return null;
  const path = rawUrl.split("?")[0];
  if (
    path.startsWith("/realtime/sync") ||
    path.startsWith("/admin/") ||
    path.startsWith("/partner/") ||
    path.startsWith("/recipient/")
  ) {
    return null;
  }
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

/** Broadcasts an immediate cross-tab sync ping when any mutation succeeds (deduped: uses BroadcastChannel or storage fallback). */
export function notifyLiveSyncMutation(url?: string) {
  const payload = { type: "mutation", url: url ?? "", ts: Date.now() };
  const channel = getChannel();
  if (channel) {
    try {
      channel.postMessage(payload);
      return;
    } catch {
      // Fall through to localStorage fallback
    }
  }
  try {
    localStorage.setItem(STORAGE_PING_KEY, String(payload.ts));
  } catch {
    // Ignore storage quota errors
  }
}

export function subscribeLiveSyncPing(callback: () => void) {
  const channel = getChannel();
  if (channel) {
    const handleChannelMessage = () => callback();
    channel.addEventListener("message", handleChannelMessage);
    return () => {
      channel.removeEventListener("message", handleChannelMessage);
    };
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_PING_KEY) callback();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }
  return () => {
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

export function emitDomainUpdated(domain: LiveSyncDomain, meta?: LiveSyncDomainMeta) {
  const set = domainListeners.get(domain);
  if (!set) return;
  for (const listener of set) {
    try {
      listener(meta);
    } catch {
      // Keep other listeners running
    }
  }
}

export function subscribeDomainUpdated(domain: LiveSyncDomain, listener: (meta?: LiveSyncDomainMeta) => void) {
  let set = domainListeners.get(domain);
  if (!set) {
    set = new Set();
    domainListeners.set(domain, set);
  }
  set.add(listener);
  return () => {
    domainListeners.get(domain)?.delete(listener);
  };
}
