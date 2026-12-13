import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, SESSION_EXPIRED_EVENT } from "../lib/axios";
import {
  emitDomainUpdated,
  setDomainVersions,
  subscribeLiveSyncPing,
  type LiveSyncDomain,
  type LiveSyncDomainMeta,
  type LiveSyncSnapshot
} from "../lib/liveSync";
import { disconnectSocket, getSocket, isSocketConnected } from "../lib/socket";
import {
  isSupabaseRealtimeConnected,
  onSupabaseRealtimeStatus,
  subscribeSupabaseTopic
} from "../lib/supabaseRealtime";
import { useAuth } from "../features/auth/hooks/useAuth";
import { notificationApi, type NotificationItem } from "../features/notifications/api/notificationApi";
import {
  emitNotificationPulse,
  isNotificationBellOpen,
  optimisticMarkReadInCache,
  prependNotificationToCache,
  restoreNotificationsSnapshot
} from "../features/notifications/notificationCache";
import { resolveNotificationRoute } from "../features/notifications/notificationVisuals";
import { showNotificationToast } from "../features/notifications/components/NotificationToast";
import type { ApiResponse } from "../types/api";

type RealtimeNotificationPayload = Partial<NotificationItem> & {
  campaignId?: string;
  recalled?: boolean;
};

// When no push transport (Socket.IO / Supabase Realtime) is connected: poll every 3s (10s for guests).
// When a live push channel IS connected: slow catch-up safety poll every 30s (~90% lower DB load, zero missed events).
const FALLBACK_POLL_AUTH_MS = 3_000;
const FALLBACK_POLL_GUEST_MS = 10_000;
const PUSH_SAFETY_POLL_MS = 30_000;

const DOMAIN_QUERY_KEYS: Record<LiveSyncDomain, string[][]> = {
  vouchers: [
    ["public-vouchers"],
    ["active-vouchers"],
    ["my-vouchers"],
    ["userVouchers"],
    ["voucher-eligibility"],
    ["booking-quote"],
    ["weekly-schedule"],
    ["partner-vouchers"],
    ["partner-voucher"],
    ["admin-vouchers"],
    ["admin-voucher-detail"]
  ],
  courts: [
    ["courts"],
    ["court"],
    ["nearby-courts"],
    ["court-availability"],
    ["weekly-schedule"],
    ["dynamic-price"],
    ["booking-quote"],
    ["partner-courts"],
    ["partner-court"],
    ["partner-court-surfaces"],
    ["partner-court-blocks"],
    ["partner-court-availability"],
    ["partner-dynamic-pricing"],
    ["partner-demand-prediction"],
    ["court-image-requests"],
    ["recipient-operations"],
    ["recipient-court-surfaces"],
    ["recipient-surface-availability"],
    ["admin-courts"],
    ["admin-pending-courts"],
    ["admin-court-detail"],
    ["admin-court-images"],
    ["admin-dashboard"]
  ],
  categories: [
    ["categories"],
    ["sport-types"],
    ["courts"],
    ["court"],
    ["admin-categories"]
  ],
  blogs: [
    ["public-blogs"],
    ["public-blog"],
    ["blog-comments"],
    ["my-blogs"],
    ["my-blog"],
    ["partner-blogs"],
    ["partner-blog"],
    ["admin-pending-blogs"],
    ["admin-blogs"]
  ],
  tournaments: [
    ["public-tournaments"],
    ["public-tournament"],
    ["partner-tournaments"],
    ["partner-tournament"],
    ["partner-tournament-registrations"],
    ["admin-pending-tournaments"],
    ["admin-tournaments"]
  ],
  reviews: [
    ["court"],
    ["courts"],
    ["nearby-courts"],
    ["review-eligibility"],
    ["partner-reviews"],
    ["admin-reviews"],
    ["admin-review-stats"]
  ],
  bookings: [
    ["my-bookings"],
    ["booking"],
    ["booking-bill"],
    ["booking-quote"],
    ["payment"],
    ["payment-status"],
    ["court-availability"],
    ["weekly-schedule"],
    ["cashier-booking-detail"],
    ["partner-bookings"],
    ["partner-calendar"],
    ["partner-overdue-bookings"],
    ["partner-dashboard"],
    ["partner-business-report"],
    ["recipient-dashboard"],
    ["recipient-bookings"],
    ["recipient-calendar"],
    ["recipient-operations"],
    ["recipient-surface-availability"],
    ["recipient-business-report"],
    ["admin-bookings"],
    ["admin-booking-detail"],
    ["admin-dashboard"],
    ["admin-statistics"],
    ["admin-business-report"]
  ],
  "slot-holds": [
    ["weekly-schedule"],
    ["court-availability"],
    ["recipient-court-day-holds"],
    ["recipient-surface-availability"],
    ["recipient-operations"]
  ],
  services: [
    ["court-services"],
    ["partner-services"],
    ["service-categories"],
    ["cashier-booking-detail"],
    ["booking-bill"]
  ],
  inventory: [
    ["partner-inventory"],
    ["partner-low-stock"],
    ["partner-reorder-suggestions"],
    ["partner-inventory-transactions"],
    ["partner-suppliers"],
    ["partner-purchase-orders"],
    ["recipient-inventory"],
    ["recipient-sales-history"],
    ["recipient-rental-history"]
  ],
  "team-posts": [
    ["team-posts"],
    ["team-post"],
    ["my-team-posts"],
    ["joined-team-posts"],
    ["team-post-messages"],
    ["team-post-members"]
  ],
  notifications: [
    ["my-notifications"],
    ["admin-notifications"],
    ["admin-notification-campaigns"]
  ],
  reports: [
    ["report-thread"],
    ["admin-reports"],
    ["admin-report-thread"]
  ],
  partners: [
    ["partner-profile"],
    ["partner-dashboard"],
    ["partner-courts"],
    ["partner-recipients"],
    ["courts"],
    ["court"],
    ["admin-partners"],
    ["admin-partner-detail"],
    ["admin-dashboard"]
  ],
  finance: [
    ["partner-wallet"],
    ["partner-settlements"],
    ["partner-withdrawals"],
    ["partner-commission"],
    ["partner-revenue"],
    ["partner-business-report"],
    ["commission-default"],
    ["admin-settlements"],
    ["admin-settlements-summary"],
    ["admin-withdrawals"],
    ["admin-withdrawals-summary"],
    ["admin-wallets"],
    ["admin-wallet-detail"],
    ["admin-finance"],
    ["admin-finance-reconciliation"],
    ["admin-commission"],
    ["admin-dashboard"],
    ["admin-statistics"]
  ],
  users: [
    ["user-profile"],
    ["partner-recipients"],
    ["admin-users"],
    ["admin-dashboard"]
  ]
};

function invalidateDomainQueries(queryClient: QueryClient, domain: LiveSyncDomain, meta?: LiveSyncDomainMeta) {
  const keys = DOMAIN_QUERY_KEYS[domain];
  if (keys) {
    for (const queryKey of keys) {
      void queryClient.invalidateQueries({ queryKey });
    }
  }
  emitDomainUpdated(domain, meta);
}

export function useRealtime() {
  const { token, isAuthenticated, user, updateUser } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const userRoleRef = useRef(user?.role);
  userRoleRef.current = user?.role;
  const userIdRef = useRef(user?.id);
  userIdRef.current = user?.id;
  const userRef = useRef(user);
  userRef.current = user;
  const updateUserRef = useRef(updateUser);
  updateUserRef.current = updateUser;

  // Shared across Socket.IO and Live-Sync polling to prevent duplicate notification toasts.
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const pollNowRef = useRef<(() => Promise<void>) | null>(null);

  // ── 1. Cross-instance Live Sync + Supabase Realtime Broadcast (works on Vercel Serverless & local Node) ──
  useEffect(() => {
    let active = true;
    let inFlight = false;
    let initialized = false;
    let lastVersions: Record<string, number> = {};
    let lastNotifId: string | null = null;
    let lastUnreadCount: number | null = null;
    let lastUserId: string | null = userIdRef.current ?? null;
    let pollTimer: number | null = null;

    const markNotifSeen = (id: string) => {
      const set = seenNotifIdsRef.current;
      set.add(id);
      if (set.size > 100) {
        const first = set.values().next().value;
        if (first) set.delete(first);
      }
    };

    const showLiveToast = (notif: NonNullable<NonNullable<LiveSyncSnapshot["userState"]>["latestNotification"]>) => {
      if (seenNotifIdsRef.current.has(notif.id)) return;
      markNotifSeen(notif.id);
      emitNotificationPulse();
      if (isNotificationBellOpen()) return;
      showNotificationToast({
        payload: {
          id: notif.id,
          title: notif.title,
          content: notif.content,
          type: notif.type,
          metadata: notif.metadata ?? undefined,
          createdAt: notif.createdAt
        },
        onOpen: (item) => {
          const snapshot = optimisticMarkReadInCache(queryClient, notif.id);
          void notificationApi.markRead(notif.id).catch(() => {
            restoreNotificationsSnapshot(queryClient, snapshot);
          });
          const route = resolveNotificationRoute(item, userRoleRef.current);
          navigateRef.current(route ?? `/notifications#${notif.id}`);
        }
      });
    };

    const applyIncomingVersions = (
      nextVersions: Record<string, number>,
      metaMap?: Record<string, LiveSyncDomainMeta>
    ) => {
      setDomainVersions(nextVersions);
      const changedDomains: LiveSyncDomain[] = [];
      for (const [domain, version] of Object.entries(nextVersions)) {
        const prev = lastVersions[domain] ?? 0;
        if (version > prev && domain in DOMAIN_QUERY_KEYS) {
          changedDomains.push(domain as LiveSyncDomain);
        }
      }
      lastVersions = { ...lastVersions, ...nextVersions };
      for (const domain of changedDomains) {
        invalidateDomainQueries(queryClient, domain, metaMap?.[domain]);
      }
      return changedDomains;
    };

    const pollSync = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        const { data } = await api.get<ApiResponse<LiveSyncSnapshot>>("/realtime/sync");
        if (!active || !data?.data) return;
        const snapshot = data.data;
        const nextVersions = snapshot.versions ?? {};

        setDomainVersions(nextVersions);

        if (!initialized) {
          lastVersions = { ...nextVersions };
          lastNotifId = snapshot.userState?.latestNotification?.id ?? null;
          if (lastNotifId) markNotifSeen(lastNotifId);
          lastUnreadCount = snapshot.userState?.unreadCount ?? null;
          initialized = true;
          if ((snapshot.userState?.locked || snapshot.userState?.revoked) && userIdRef.current) {
            window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
          }
          return;
        }

        applyIncomingVersions(nextVersions, snapshot.meta);

        // Detect live user state changes (account locked/revoked or new/recalled notification) on Vercel Serverless.
        const currentUid = userIdRef.current ?? null;
        if (currentUid !== lastUserId) {
          lastUserId = currentUid;
          lastNotifId = snapshot.userState?.latestNotification?.id ?? null;
          if (lastNotifId) markNotifSeen(lastNotifId);
          lastUnreadCount = snapshot.userState?.unreadCount ?? null;
        } else if (snapshot.userState && currentUid) {
          if (snapshot.userState.locked || snapshot.userState.revoked) {
            window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
            return;
          }
          const latest = snapshot.userState.latestNotification;
          const nextUnread = snapshot.userState.unreadCount;
          if (latest && latest.id !== lastNotifId) {
            lastNotifId = latest.id;
            lastUnreadCount = nextUnread;
            if (!latest.isRead && !seenNotifIdsRef.current.has(latest.id)) {
              prependNotificationToCache(queryClient, currentUid, {
                id: latest.id,
                title: latest.title,
                content: latest.content,
                type: latest.type,
                metadata: latest.metadata ?? undefined,
                isRead: false,
                readAt: null,
                createdAt: latest.createdAt
              });
              showLiveToast(latest);
            }
            void queryClient.invalidateQueries({ queryKey: ["my-notifications"] });
          } else if (lastUnreadCount !== null && nextUnread !== lastUnreadCount) {
            lastUnreadCount = nextUnread;
            void queryClient.invalidateQueries({ queryKey: ["my-notifications"] });
          }
        }
      } catch {
        // Silent retry on next tick
      } finally {
        inFlight = false;
      }
    };

    pollNowRef.current = pollSync;

    const scheduleNextPoll = () => {
      if (!active) return;
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      const hasLivePush = isSocketConnected() || isSupabaseRealtimeConnected();
      const delay = hasLivePush
        ? PUSH_SAFETY_POLL_MS
        : token
          ? FALLBACK_POLL_AUTH_MS
          : FALLBACK_POLL_GUEST_MS;
      pollTimer = window.setTimeout(() => {
        if (document.visibilityState === "visible") {
          void pollSync().finally(scheduleNextPoll);
        } else {
          scheduleNextPoll();
        }
      }, delay);
    };

    void pollSync().finally(scheduleNextPoll);

    // Subscribe to Supabase Realtime Broadcast (<200ms cross-instance push on Vercel Serverless!)
    const unsubscribeSupabaseSync = subscribeSupabaseTopic("sportbooking:live-sync", (event, payload) => {
      if (event !== "sync:updated") return;
      const incomingVersions = payload.versions as Record<string, number> | undefined;
      const incomingDomains = (payload.domains as string[] | undefined) ?? [];
      if (incomingVersions && Object.keys(incomingVersions).length > 0) {
        applyIncomingVersions(incomingVersions);
      } else {
        for (const domain of incomingDomains) {
          if (domain in DOMAIN_QUERY_KEYS) {
            invalidateDomainQueries(queryClient, domain as LiveSyncDomain);
          }
        }
      }
      // If notifications or user lock state changed, pull authenticated userState immediately.
      if (userIdRef.current && (incomingDomains.includes("notifications") || incomingDomains.includes("users"))) {
        void pollSync();
      }
    });

    let supabaseConnectedBefore = false;
    const unsubscribeSupabaseStatus = onSupabaseRealtimeStatus((connected) => {
      if (connected && supabaseConnectedBefore) {
        void pollSync();
      }
      if (connected) supabaseConnectedBefore = true;
      scheduleNextPoll();
    });

    const handleVisible = () => {
      if (document.visibilityState === "visible") {
        void pollSync();
      }
    };
    const handleFocus = () => void pollSync();
    const handleOnline = () => void pollSync();

    document.addEventListener("visibilitychange", handleVisible);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);
    const unsubscribePing = subscribeLiveSyncPing(() => void pollSync());

    return () => {
      active = false;
      pollNowRef.current = null;
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      unsubscribeSupabaseSync();
      unsubscribeSupabaseStatus();
      document.removeEventListener("visibilitychange", handleVisible);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleOnline);
      unsubscribePing();
    };
  }, [queryClient, token]);

  // ── 2. Socket.IO push (instant 0ms delivery on local / long-running Node server) ──
  useEffect(() => {
    if (!isAuthenticated || !token) {
      disconnectSocket();
      return undefined;
    }

    const socket = getSocket(token);
    let hasConnectedOnce = socket.connected;

    const markSeen = (id: string) => {
      const set = seenNotifIdsRef.current;
      set.add(id);
      if (set.size > 100) {
        const first = set.values().next().value;
        if (first) set.delete(first);
      }
    };

    const invalidateBookings = () => invalidateDomainQueries(queryClient, "bookings");
    const invalidateAvailability = (payload?: { courtId?: string }) => {
      if (payload?.courtId) {
        void queryClient.invalidateQueries({ queryKey: ["court-availability", payload.courtId] });
        void queryClient.invalidateQueries({ queryKey: ["weekly-schedule", payload.courtId] });
        void queryClient.invalidateQueries({ queryKey: ["recipient-court-day-holds"] });
        void queryClient.invalidateQueries({ queryKey: ["recipient-surface-availability"] });
      } else {
        invalidateDomainQueries(queryClient, "slot-holds");
      }
    };
    const invalidateNotifications = () => {
      void queryClient.invalidateQueries({ queryKey: ["my-notifications"] });
    };
    const handleNotificationNew = (payload?: RealtimeNotificationPayload) => {
      const currentUserId = userIdRef.current;

      if (payload?.recalled) {
        invalidateNotifications();
        return;
      }

      const hasPersistedRow = Boolean(payload?.id && payload?.title && payload?.content);
      const hasCampaignBanner = Boolean(payload?.title && payload?.content);

      if (payload?.id && seenNotifIdsRef.current.has(payload.id)) {
        invalidateNotifications();
        return;
      }
      if (payload?.id) markSeen(payload.id);

      if (hasPersistedRow && currentUserId) {
        const liveItem: NotificationItem = {
          id: payload!.id!,
          title: payload!.title!,
          content: payload!.content!,
          type: payload!.type ?? "SYSTEM",
          metadata: payload!.metadata,
          isRead: Boolean(payload!.isRead),
          readAt: payload!.readAt ?? null,
          createdAt: payload!.createdAt ?? new Date().toISOString()
        };
        prependNotificationToCache(queryClient, currentUserId, liveItem);
      } else {
        invalidateNotifications();
      }

      emitNotificationPulse();

      if (hasCampaignBanner && !isNotificationBellOpen()) {
        showNotificationToast({
          payload: {
            id: payload?.id,
            title: payload!.title!,
            content: payload!.content!,
            type: payload!.type ?? "SYSTEM",
            metadata: payload?.metadata,
            createdAt: payload?.createdAt
          },
          onOpen: (item) => {
            if (payload?.id) {
              const snapshot = optimisticMarkReadInCache(queryClient, payload.id);
              void notificationApi.markRead(payload.id).catch(() => {
                restoreNotificationsSnapshot(queryClient, snapshot);
              });
            }
            const route = resolveNotificationRoute(item, userRoleRef.current);
            navigateRef.current(route ?? (payload?.id ? `/notifications#${payload.id}` : "/notifications"));
          }
        });
      }
    };
    const invalidateBlogs = () => invalidateDomainQueries(queryClient, "blogs");
    const invalidateVouchers = () => invalidateDomainQueries(queryClient, "vouchers");
    const invalidateReviews = () => invalidateDomainQueries(queryClient, "reviews");
    const invalidateInventory = () => {
      invalidateDomainQueries(queryClient, "inventory");
      invalidateDomainQueries(queryClient, "services");
    };
    const invalidateWalletData = () => invalidateDomainQueries(queryClient, "finance");
    const invalidateReportThreads = () => invalidateDomainQueries(queryClient, "reports");
    const handleAvatarUpdated = (payload?: { avatarUrl?: string | null }) => {
      if (userRef.current && payload && "avatarUrl" in payload) {
        updateUserRef.current({ ...userRef.current, avatarUrl: payload.avatarUrl ?? undefined });
      }
      void queryClient.invalidateQueries({ queryKey: ["user-profile"] });
    };
    const handleSyncUpdated = (payload?: { domains?: string[]; versions?: Record<string, number>; entityId?: string | null; action?: string | null }) => {
      if (payload?.versions) setDomainVersions(payload.versions);
      for (const domain of payload?.domains ?? []) {
        if (domain in DOMAIN_QUERY_KEYS) {
          invalidateDomainQueries(queryClient, domain as LiveSyncDomain, {
            lastEntityId: payload?.entityId ?? null,
            lastAction: payload?.action ?? null,
            updatedAt: new Date().toISOString()
          });
        }
      }
    };
    const handleConnect = () => {
      // Catch up every domain & notification missed while disconnected.
      if (hasConnectedOnce) {
        void pollNowRef.current?.();
      }
      hasConnectedOnce = true;
    };
    const handleDisconnect = (reason: string) => {
      // If server forcefully closed our socket (e.g. admin locked account), verify status immediately.
      if (reason === "io server disconnect") {
        void pollNowRef.current?.();
      }
    };
    const handleConnectError = (err: Error) => {
      if (/UNAUTHORIZED/i.test(err?.message ?? "")) {
        void pollNowRef.current?.();
      }
    };

    socket.on("booking:created", invalidateBookings);
    socket.on("booking:status-updated", invalidateBookings);
    socket.on("booking:status-changed", invalidateBookings);
    socket.on("booking:cancelled", invalidateBookings);
    socket.on("booking:confirmed", invalidateBookings);
    socket.on("booking:expired", invalidateBookings);
    socket.on("booking:invoice-lock", invalidateBookings);
    socket.on("court:booking-updated", invalidateBookings);
    socket.on("payment:paid", invalidateBookings);
    socket.on("payment:failed", invalidateBookings);
    socket.on("payment:expired", invalidateBookings);
    socket.on("court:availability-updated", invalidateAvailability);
    socket.on("notification:new", handleNotificationNew);
    socket.on("notification:new", invalidateReportThreads);
    socket.on("blog:updated", invalidateBlogs);
    socket.on("voucher:new", invalidateVouchers);
    socket.on("voucher:claimed", invalidateVouchers);
    socket.on("voucher:used", invalidateVouchers);
    socket.on("review:created", invalidateReviews);
    socket.on("inventory:updated", invalidateInventory);
    socket.on("user:avatar-updated", handleAvatarUpdated);
    socket.on("sync:updated", handleSyncUpdated);
    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectError);
    socket.on("settlement:updated", invalidateWalletData);
    socket.on("wallet:updated", invalidateWalletData);
    socket.on("withdrawal:created", invalidateWalletData);
    socket.on("withdrawal:updated", invalidateWalletData);

    return () => {
      socket.off("booking:created", invalidateBookings);
      socket.off("booking:status-updated", invalidateBookings);
      socket.off("booking:status-changed", invalidateBookings);
      socket.off("booking:cancelled", invalidateBookings);
      socket.off("booking:confirmed", invalidateBookings);
      socket.off("booking:expired", invalidateBookings);
      socket.off("booking:invoice-lock", invalidateBookings);
      socket.off("court:booking-updated", invalidateBookings);
      socket.off("payment:paid", invalidateBookings);
      socket.off("payment:failed", invalidateBookings);
      socket.off("payment:expired", invalidateBookings);
      socket.off("court:availability-updated", invalidateAvailability);
      socket.off("notification:new", handleNotificationNew);
      socket.off("notification:new", invalidateReportThreads);
      socket.off("blog:updated", invalidateBlogs);
      socket.off("voucher:new", invalidateVouchers);
      socket.off("voucher:claimed", invalidateVouchers);
      socket.off("voucher:used", invalidateVouchers);
      socket.off("review:created", invalidateReviews);
      socket.off("inventory:updated", invalidateInventory);
      socket.off("user:avatar-updated", handleAvatarUpdated);
      socket.off("sync:updated", handleSyncUpdated);
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleConnectError);
      socket.off("settlement:updated", invalidateWalletData);
      socket.off("wallet:updated", invalidateWalletData);
      socket.off("withdrawal:created", invalidateWalletData);
      socket.off("withdrawal:updated", invalidateWalletData);
    };
  }, [isAuthenticated, queryClient, token]);
}
