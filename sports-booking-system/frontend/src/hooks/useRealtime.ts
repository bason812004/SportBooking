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
import { disconnectSocket, getSocket } from "../lib/socket";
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

const LIVE_SYNC_POLL_MS = 3_000;

const DOMAIN_QUERY_KEYS: Record<LiveSyncDomain, string[][]> = {
  vouchers: [
    ["public-vouchers"],
    ["active-vouchers"],
    ["my-vouchers"],
    ["userVouchers"],
    ["voucher-eligibility"],
    ["weekly-schedule"],
    ["partner-vouchers"],
    ["partner-voucher"]
  ],
  courts: [
    ["courts"],
    ["court"],
    ["nearby-courts"],
    ["court-availability"],
    ["weekly-schedule"],
    ["dynamic-price"],
    ["partner-courts"],
    ["partner-court"],
    ["court-image-requests"],
    ["recipient-operations"],
    ["recipient-court-surfaces"],
    ["recipient-surface-availability"]
  ],
  categories: [["categories"], ["sport-types"], ["courts"], ["court"]],
  blogs: [
    ["public-blogs"],
    ["public-blog"],
    ["blog-comments"],
    ["my-blogs"],
    ["my-blog"],
    ["partner-blogs"],
    ["partner-blog"]
  ],
  tournaments: [
    ["public-tournaments"],
    ["public-tournament"],
    ["partner-tournaments"],
    ["partner-tournament"],
    ["partner-tournament-registrations"]
  ],
  reviews: [["court"], ["courts"], ["nearby-courts"], ["review-eligibility"], ["partner-reviews"]],
  bookings: [
    ["my-bookings"],
    ["booking"],
    ["booking-bill"],
    ["court-availability"],
    ["weekly-schedule"],
    ["partner-bookings"],
    ["partner-calendar"],
    ["partner-overdue-bookings"],
    ["recipient-bookings"],
    ["recipient-calendar"],
    ["recipient-operations"]
  ],
  notifications: [["my-notifications"]],
  reports: [["report-thread"]],
  partners: [["partner-profile"], ["partner-dashboard"], ["partner-courts"], ["courts"], ["court"]],
  finance: [
    ["partner-wallet"],
    ["partner-settlements"],
    ["partner-withdrawals"],
    ["partner-commission"],
    ["partner-revenue"],
    ["commission-default"]
  ],
  users: [["user-profile"]]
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
  const { token, isAuthenticated, user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const userRoleRef = useRef(user?.role);
  userRoleRef.current = user?.role;
  const userIdRef = useRef(user?.id);
  userIdRef.current = user?.id;

  // ── 1. Cross-instance Live Sync (works on BOTH Vercel Serverless & local Node, for guests & logged-in users) ──
  useEffect(() => {
    let active = true;
    let inFlight = false;
    let initialized = false;
    let lastVersions: Record<string, number> = {};
    let lastNotifId: string | null = null;
    let lastUnreadCount: number | null = null;
    let lastUserId: string | null = userIdRef.current ?? null;

    const showLiveToast = (notif: NonNullable<NonNullable<LiveSyncSnapshot["userState"]>["latestNotification"]>) => {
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

    const pollSync = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        const { data } = await api.get<ApiResponse<LiveSyncSnapshot>>("/realtime/sync");
        if (!active || !data?.data) return;
        const snapshot = data.data;
        const nextVersions = snapshot.versions ?? {};

        // Always update version store first so any invalidated queries carry the latest `_v` cache-buster.
        setDomainVersions(nextVersions);

        if (!initialized) {
          lastVersions = { ...nextVersions };
          lastNotifId = snapshot.userState?.latestNotification?.id ?? null;
          lastUnreadCount = snapshot.userState?.unreadCount ?? null;
          initialized = true;
          if (snapshot.userState?.locked && userIdRef.current) {
            window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
          }
          return;
        }

        // Detect changed admin/partner domains and refresh active views without reloading the page.
        const changedDomains: LiveSyncDomain[] = [];
        for (const [domain, version] of Object.entries(nextVersions)) {
          const prev = lastVersions[domain] ?? 0;
          if (version > prev && domain in DOMAIN_QUERY_KEYS) {
            changedDomains.push(domain as LiveSyncDomain);
          }
        }
        lastVersions = { ...nextVersions };

        for (const domain of changedDomains) {
          invalidateDomainQueries(queryClient, domain, snapshot.meta?.[domain]);
        }

        // Detect live user state changes (account locked or new/recalled notification) on Vercel Serverless.
        const currentUid = userIdRef.current ?? null;
        if (currentUid !== lastUserId) {
          lastUserId = currentUid;
          lastNotifId = snapshot.userState?.latestNotification?.id ?? null;
          lastUnreadCount = snapshot.userState?.unreadCount ?? null;
        } else if (snapshot.userState && currentUid) {
          if (snapshot.userState.locked) {
            window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
            return;
          }
          const latest = snapshot.userState.latestNotification;
          const nextUnread = snapshot.userState.unreadCount;
          if (latest && latest.id !== lastNotifId) {
            lastNotifId = latest.id;
            lastUnreadCount = nextUnread;
            if (!latest.isRead) {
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

    void pollSync();

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void pollSync();
      }
    }, LIVE_SYNC_POLL_MS);

    const handleVisible = () => {
      if (document.visibilityState === "visible") {
        void pollSync();
      }
    };
    const handleFocus = () => void pollSync();

    document.addEventListener("visibilitychange", handleVisible);
    window.addEventListener("focus", handleFocus);
    const unsubscribePing = subscribeLiveSyncPing(() => void pollSync());

    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisible);
      window.removeEventListener("focus", handleFocus);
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

    const invalidateBookings = () => {
      void queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      void queryClient.invalidateQueries({ queryKey: ["booking"] });
    };
    const invalidateAvailability = (payload?: { courtId?: string }) => {
      if (payload?.courtId) {
        void queryClient.invalidateQueries({ queryKey: ["court-availability", payload.courtId] });
        void queryClient.invalidateQueries({ queryKey: ["weekly-schedule", payload.courtId] });
      } else {
        void queryClient.invalidateQueries({ queryKey: ["court-availability"] });
        void queryClient.invalidateQueries({ queryKey: ["weekly-schedule"] });
      }
    };
    const invalidateNotifications = () => {
      void queryClient.invalidateQueries({ queryKey: ["my-notifications"] });
    };
    const handleNotificationNew = (payload?: RealtimeNotificationPayload) => {
      const currentUserId = userIdRef.current;

      // Recalled admin campaign: silently refresh lists so the recalled message disappears.
      if (payload?.recalled) {
        invalidateNotifications();
        return;
      }

      const hasPersistedRow = Boolean(payload?.id && payload?.title && payload?.content);
      const hasCampaignBanner = Boolean(payload?.title && payload?.content);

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
        // Admin broadcasts emit { campaignId, title, content, type } without row id: sync real rows cleanly.
        invalidateNotifications();
      }

      emitNotificationPulse();

      // Show a crisp live toast card unless the user already has the bell panel open.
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
    const invalidateBlogs = () => {
      invalidateDomainQueries(queryClient, "blogs");
    };
    const invalidateVouchers = () => {
      invalidateDomainQueries(queryClient, "vouchers");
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
      // Skip duplicate fetches on initial mount; only resync after an actual reconnect.
      if (hasConnectedOnce) {
        invalidateNotifications();
        invalidateBlogs();
        invalidateVouchers();
      }
      hasConnectedOnce = true;
    };
    const invalidateWalletData = () => {
      void queryClient.invalidateQueries({ queryKey: ["partner-wallet"] });
      void queryClient.invalidateQueries({ queryKey: ["partner-settlements"] });
      void queryClient.invalidateQueries({ queryKey: ["partner-withdrawals"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-settlements"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-settlements-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-withdrawals"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-withdrawals-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-wallets"] });
    };

    // A message or decision on a violation report arrives as a notification: refresh the open conversations.
    const invalidateReportThreads = () => {
      void queryClient.invalidateQueries({ queryKey: ["report-thread"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-report-thread"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-reports"] });
    };

    socket.on("booking:created", invalidateBookings);
    socket.on("booking:status-updated", invalidateBookings);
    socket.on("booking:cancelled", invalidateBookings);
    socket.on("court:availability-updated", invalidateAvailability);
    socket.on("notification:new", handleNotificationNew);
    socket.on("notification:new", invalidateReportThreads);
    socket.on("blog:updated", invalidateBlogs);
    socket.on("voucher:new", invalidateVouchers);
    socket.on("voucher:claimed", invalidateVouchers);
    socket.on("voucher:used", invalidateVouchers);
    socket.on("sync:updated", handleSyncUpdated);
    socket.on("connect", handleConnect);
    socket.on("settlement:updated", invalidateWalletData);
    socket.on("wallet:updated", invalidateWalletData);
    socket.on("withdrawal:created", invalidateWalletData);
    socket.on("withdrawal:updated", invalidateWalletData);

    return () => {
      socket.off("booking:created", invalidateBookings);
      socket.off("booking:status-updated", invalidateBookings);
      socket.off("booking:cancelled", invalidateBookings);
      socket.off("court:availability-updated", invalidateAvailability);
      socket.off("notification:new", handleNotificationNew);
      socket.off("notification:new", invalidateReportThreads);
      socket.off("blog:updated", invalidateBlogs);
      socket.off("voucher:new", invalidateVouchers);
      socket.off("voucher:claimed", invalidateVouchers);
      socket.off("voucher:used", invalidateVouchers);
      socket.off("sync:updated", handleSyncUpdated);
      socket.off("connect", handleConnect);
      socket.off("settlement:updated", invalidateWalletData);
      socket.off("wallet:updated", invalidateWalletData);
      socket.off("withdrawal:created", invalidateWalletData);
      socket.off("withdrawal:updated", invalidateWalletData);
    };
  }, [isAuthenticated, queryClient, token]);
}
