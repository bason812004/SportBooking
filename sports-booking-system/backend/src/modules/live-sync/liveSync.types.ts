export const LIVE_SYNC_DOMAINS = [
  "vouchers",
  "courts",
  "categories",
  "blogs",
  "tournaments",
  "reviews",
  "bookings",
  "slot-holds",
  "services",
  "inventory",
  "team-posts",
  "notifications",
  "reports",
  "partners",
  "finance",
  "users"
] as const;

export type LiveSyncDomain = (typeof LIVE_SYNC_DOMAINS)[number];

export type LiveSyncVersionRow = {
  domain: string;
  version: number;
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
  meta: Record<string, { lastEntityId: string | null; lastAction: string | null; updatedAt: string }>;
  userState: LiveSyncUserState | null;
};
