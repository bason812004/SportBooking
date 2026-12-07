import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "../../auth/hooks/useAuth";
import { notificationApi } from "../api/notificationApi";
import {
  optimisticMarkAllReadInCache,
  optimisticMarkReadInCache,
  restoreNotificationsSnapshot
} from "../notificationCache";

export function useMyNotifications(options?: { unread?: boolean; limit?: number; enabled?: boolean }) {
  const { isAuthenticated, user } = useAuth();
  const unread = Boolean(options?.unread);
  const limit = options?.limit ?? 15;
  const enabled = isAuthenticated && (options?.enabled ?? true);

  return useInfiniteQuery({
    queryKey: ["my-notifications", user?.id, "infinite", unread ? "unread" : "all", limit],
    queryFn: ({ pageParam }) => notificationApi.listMine(pageParam, { unread, limit }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined),
    enabled,
    staleTime: 30_000,
    refetchInterval: enabled ? 30_000 : false,
    refetchIntervalInBackground: false,
    refetchOnReconnect: true
  });
}

/** One page of the inbox for the full notifications page; the bell keeps its own endless list. */
export function useNotificationPage(page: number, limit: number, unread: boolean) {
  const { isAuthenticated, user } = useAuth();
  return useQuery({
    queryKey: ["my-notifications", user?.id, "page", page, limit, unread],
    queryFn: () => notificationApi.listMine(page, { limit, unread }),
    enabled: isAuthenticated,
    staleTime: 30_000,
    placeholderData: keepPreviousData
  });
}

/** Marks a single notification read with 0ms optimistic UI across both the bell and /notifications. */
export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => notificationApi.markRead(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ["my-notifications"] });
      const snapshot = optimisticMarkReadInCache(queryClient, id);
      return { snapshot };
    },
    onError: (_error, _id, context) => {
      restoreNotificationsSnapshot(queryClient, context?.snapshot);
      toast.error("Không thể cập nhật trạng thái thông báo. Vui lòng thử lại.");
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["my-notifications"], refetchType: "inactive" });
    }
  });
}

/** Marks all notifications read with 0ms optimistic UI across both the bell and /notifications. */
export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => notificationApi.markAllRead(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["my-notifications"] });
      const snapshot = optimisticMarkAllReadInCache(queryClient);
      return { snapshot };
    },
    onError: (_error, _variables, context) => {
      restoreNotificationsSnapshot(queryClient, context?.snapshot);
      toast.error("Không thể đánh dấu tất cả đã đọc. Vui lòng thử lại.");
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["my-notifications"] });
    }
  });
}
