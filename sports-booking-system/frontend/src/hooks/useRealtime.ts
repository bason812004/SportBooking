import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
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

type RealtimeNotificationPayload = Partial<NotificationItem> & {
  campaignId?: string;
  recalled?: boolean;
};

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
            type: payload?.type ?? "SYSTEM",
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
      void queryClient.invalidateQueries({ queryKey: ["public-blogs"] });
      void queryClient.invalidateQueries({ queryKey: ["public-blog"] });
      void queryClient.invalidateQueries({ queryKey: ["my-blogs"] });
      void queryClient.invalidateQueries({ queryKey: ["partner-blogs"] });
    };
    const handleConnect = () => {
      // Skip duplicate fetches on initial mount; only resync after an actual reconnect.
      if (hasConnectedOnce) {
        invalidateNotifications();
        invalidateBlogs();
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
      socket.off("connect", handleConnect);
      socket.off("settlement:updated", invalidateWalletData);
      socket.off("wallet:updated", invalidateWalletData);
      socket.off("withdrawal:created", invalidateWalletData);
      socket.off("withdrawal:updated", invalidateWalletData);
    };
  }, [isAuthenticated, queryClient, token]);
}
