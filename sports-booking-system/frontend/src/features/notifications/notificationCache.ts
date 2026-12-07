import type { InfiniteData, QueryClient, QueryKey } from "@tanstack/react-query";
import type { Paginated } from "../../types/api";
import type { NotificationItem } from "./api/notificationApi";

export type NotificationPageData = Paginated<NotificationItem> & {
  unreadCount: number;
};

export type NotificationInfiniteData = InfiniteData<NotificationPageData, number>;

export type NotificationsCacheSnapshot = Array<[QueryKey, unknown]>;

// Tracks whether the bell dropdown is currently visible so realtime toasts don't double-notify.
let bellDropdownOpen = false;
const pulseListeners = new Set<() => void>();

export function setNotificationBellOpen(open: boolean) {
  bellDropdownOpen = open;
}

export function isNotificationBellOpen() {
  return bellDropdownOpen;
}

export function subscribeNotificationPulse(listener: () => void) {
  pulseListeners.add(listener);
  return () => {
    pulseListeners.delete(listener);
  };
}

export function emitNotificationPulse() {
  pulseListeners.forEach((listener) => listener());
}

function isInfiniteNotificationData(value: unknown): value is NotificationInfiniteData {
  return Boolean(value && typeof value === "object" && Array.isArray((value as NotificationInfiniteData).pages));
}

function isPageNotificationData(value: unknown): value is NotificationPageData {
  return Boolean(
    value &&
      typeof value === "object" &&
      Array.isArray((value as NotificationPageData).items) &&
      typeof (value as NotificationPageData).unreadCount === "number"
  );
}

function isUnreadOnlyKey(queryKey: QueryKey): boolean {
  // Infinite unread key: ["my-notifications", userId, "infinite", "unread"]
  // Page unread key:     ["my-notifications", userId, "page", page, limit, true]
  if (queryKey[2] === "infinite") return queryKey[3] === "unread";
  if (queryKey[2] === "page") return queryKey[5] === true;
  return false;
}

function isFirstPageKey(queryKey: QueryKey): boolean {
  return queryKey[2] === "page" && queryKey[3] === 1;
}

function pageHasUnreadItem(data: unknown, id: string): boolean {
  if (isInfiniteNotificationData(data)) {
    return data.pages.some((page) => page.items.some((item) => item.id === id && !item.isRead));
  }
  if (isPageNotificationData(data)) {
    return data.items.some((item) => item.id === id && !item.isRead);
  }
  return false;
}

/**
 * Prepends a live Socket.IO notification directly into every cached notification list for this user
 * (deduplicating by id and bumping unreadCount immediately with zero server round-trip).
 */
export function prependNotificationToCache(
  queryClient: QueryClient,
  userId: string,
  incoming: NotificationItem
) {
  const prefix: QueryKey = ["my-notifications", userId];
  const entries = queryClient.getQueriesData({ queryKey: prefix });

  // Avoid double-incrementing unreadCount if the notification is already cached.
  const alreadyPresent = entries.some(([, data]) => {
    if (isInfiniteNotificationData(data)) {
      return data.pages.some((p) => p.items.some((item) => item.id === incoming.id));
    }
    if (isPageNotificationData(data)) {
      return data.items.some((item) => item.id === incoming.id);
    }
    return false;
  });

  const deltaUnread = !alreadyPresent && !incoming.isRead ? 1 : 0;

  for (const [queryKey, data] of entries) {
    if (isInfiniteNotificationData(data)) {
      const nextPages = data.pages.map((page, idx) => {
        const nextUnreadCount = page.unreadCount + deltaUnread;
        if (idx !== 0) {
          return { ...page, unreadCount: nextUnreadCount };
        }
        const filtered = page.items.filter((item) => item.id !== incoming.id);
        const shouldInsert = !isUnreadOnlyKey(queryKey) || !incoming.isRead;
        return {
          ...page,
          unreadCount: nextUnreadCount,
          items: shouldInsert ? [incoming, ...filtered] : filtered,
          meta: {
            ...page.meta,
            total: page.meta.total + (shouldInsert && !alreadyPresent ? 1 : 0)
          }
        };
      });
      queryClient.setQueryData(queryKey, { ...data, pages: nextPages });
      continue;
    }

    if (isPageNotificationData(data)) {
      const nextUnreadCount = data.unreadCount + deltaUnread;
      const shouldInsert = isFirstPageKey(queryKey) && (!isUnreadOnlyKey(queryKey) || !incoming.isRead);
      const filtered = data.items.filter((item) => item.id !== incoming.id);
      const limit = data.meta.limit || 20;
      const nextItems = shouldInsert ? [incoming, ...filtered].slice(0, limit) : data.items;
      const nextTotal = data.meta.total + (!alreadyPresent && (!isUnreadOnlyKey(queryKey) || !incoming.isRead) ? 1 : 0);
      queryClient.setQueryData(queryKey, {
        ...data,
        unreadCount: nextUnreadCount,
        items: nextItems,
        meta: {
          ...data.meta,
          total: nextTotal,
          totalPages: Math.max(1, Math.ceil(nextTotal / limit))
        }
      });
    }
  }
}

/**
 * Optimistically marks a single notification as read in 0ms across all cached views
 * (bell dropdown all/unread + full NotificationsPage).
 */
export function optimisticMarkReadInCache(
  queryClient: QueryClient,
  notificationId: string
): NotificationsCacheSnapshot {
  const snapshot = queryClient.getQueriesData({ queryKey: ["my-notifications"] });
  const wasUnread = snapshot.some(([, data]) => pageHasUnreadItem(data, notificationId));
  const deltaUnread = wasUnread ? 1 : 0;
  const nowIso = new Date().toISOString();

  for (const [queryKey, data] of snapshot) {
    const unreadOnly = isUnreadOnlyKey(queryKey);

    if (isInfiniteNotificationData(data)) {
      const nextPages = data.pages.map((page) => {
        const hadItem = page.items.some((item) => item.id === notificationId);
        const nextItems = unreadOnly
          ? page.items.filter((item) => item.id !== notificationId)
          : page.items.map((item) =>
              item.id === notificationId ? { ...item, isRead: true, readAt: item.readAt ?? nowIso } : item
            );
        return {
          ...page,
          unreadCount: Math.max(0, page.unreadCount - deltaUnread),
          items: nextItems,
          meta: unreadOnly && hadItem
            ? { ...page.meta, total: Math.max(0, page.meta.total - 1) }
            : page.meta
        };
      });
      queryClient.setQueryData(queryKey, { ...data, pages: nextPages });
      continue;
    }

    if (isPageNotificationData(data)) {
      const hadItem = data.items.some((item) => item.id === notificationId);
      const nextItems = unreadOnly
        ? data.items.filter((item) => item.id !== notificationId)
        : data.items.map((item) =>
            item.id === notificationId ? { ...item, isRead: true, readAt: item.readAt ?? nowIso } : item
          );
      const nextTotal = unreadOnly && hadItem ? Math.max(0, data.meta.total - 1) : data.meta.total;
      queryClient.setQueryData(queryKey, {
        ...data,
        unreadCount: Math.max(0, data.unreadCount - deltaUnread),
        items: nextItems,
        meta: {
          ...data.meta,
          total: nextTotal,
          totalPages: Math.max(1, Math.ceil(nextTotal / (data.meta.limit || 20)))
        }
      });
    }
  }

  return snapshot;
}

/**
 * Optimistically marks every notification as read in 0ms across all cached views.
 */
export function optimisticMarkAllReadInCache(queryClient: QueryClient): NotificationsCacheSnapshot {
  const snapshot = queryClient.getQueriesData({ queryKey: ["my-notifications"] });
  const nowIso = new Date().toISOString();

  for (const [queryKey, data] of snapshot) {
    const unreadOnly = isUnreadOnlyKey(queryKey);

    if (isInfiniteNotificationData(data)) {
      const nextPages = data.pages.map((page) => ({
        ...page,
        unreadCount: 0,
        items: unreadOnly
          ? []
          : page.items.map((item) => (item.isRead ? item : { ...item, isRead: true, readAt: item.readAt ?? nowIso })),
        meta: unreadOnly ? { ...page.meta, total: 0, totalPages: 1 } : page.meta
      }));
      queryClient.setQueryData(queryKey, { ...data, pages: nextPages });
      continue;
    }

    if (isPageNotificationData(data)) {
      queryClient.setQueryData(queryKey, {
        ...data,
        unreadCount: 0,
        items: unreadOnly
          ? []
          : data.items.map((item) => (item.isRead ? item : { ...item, isRead: true, readAt: item.readAt ?? nowIso })),
        meta: unreadOnly ? { ...data.meta, total: 0, totalPages: 1 } : data.meta
      });
    }
  }

  return snapshot;
}

export function restoreNotificationsSnapshot(
  queryClient: QueryClient,
  snapshot?: NotificationsCacheSnapshot
) {
  if (!snapshot) return;
  for (const [queryKey, data] of snapshot) {
    queryClient.setQueryData(queryKey, data);
  }
}
