import { useRouter } from "expo-router";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { nextPageParam } from "../src/api/client";
import { notificationApi } from "../src/api/notifications";
import { queryKeys } from "../src/api/queryKeys";
import type { NotificationItem } from "../src/api/types";
import { Button } from "../src/components/Buttons";
import { Card, Screen } from "../src/components/Screen";
import { EmptyState, ErrorState, LoadMoreFooter, SkeletonCard } from "../src/components/StateViews";
import { colors, spacing, typography } from "../src/theme/tokens";
import { formatDateTime } from "../src/utils/format";

function resolveDeepLink(item: NotificationItem): string | null {
  const meta = (item.metadata && typeof item.metadata === "object" ? item.metadata : null) as Record<string, unknown> | null;
  if (typeof meta?.bookingId === "string" && meta.bookingId) return `/bookings/${meta.bookingId}`;
  if (typeof meta?.paymentId === "string" && meta.paymentId) return `/payment/${meta.paymentId}`;
  if (typeof meta?.postId === "string" && meta.postId && item.type?.includes("TEAM_POST")) return `/team-groups/${meta.postId}/chat`;
  if (typeof meta?.courtId === "string" && meta.courtId) return `/courts/${meta.courtId}`;
  if (item.type?.includes("VOUCHER")) return "/(tabs)/vouchers";
  return null;
}

export default function NotificationsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const notifications = useInfiniteQuery({
    queryKey: queryKeys.notifications,
    queryFn: ({ pageParam }) => notificationApi.listMine(pageParam),
    initialPageParam: 1,
    getNextPageParam: nextPageParam
  });
  const loadMore = () => {
    if (notifications.hasNextPage && !notifications.isFetchingNextPage) void notifications.fetchNextPage();
  };
  const markRead = useMutation({
    mutationFn: (id: string) => notificationApi.markRead(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKeys.notifications })
  });
  const markAll = useMutation({
    mutationFn: notificationApi.markAllRead,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKeys.notifications })
  });

  const handleOpen = (item: NotificationItem) => {
    if (!item.isRead) markRead.mutate(item.id);
    const target = resolveDeepLink(item);
    if (target) router.push(target as never);
  };

  return (
    <Screen title="Thông báo" subtitle="Cập nhật đặt sân, voucher và thanh toán." back scroll={false} right={<Button variant="ghost" loading={markAll.isPending} onPress={() => markAll.mutate()}>Đọc tất cả</Button>}>
      {notifications.isLoading ? <SkeletonCard /> : notifications.isError ? <ErrorState message={notifications.error.message} onRetry={() => void notifications.refetch()} /> : (
        <FlatList
          data={notifications.data?.pages.flatMap((page) => page.items) ?? []}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <Pressable onPress={() => handleOpen(item)}>
              <Card style={!item.isRead ? styles.unread : undefined}>
                <Text style={styles.title}>{item.title}</Text>
                <Text style={styles.body}>{item.content}</Text>
                <Text style={styles.meta}>{formatDateTime(item.createdAt)}</Text>
              </Card>
            </Pressable>
          )}
          ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
          contentContainerStyle={{ paddingBottom: 128 }}
          refreshing={notifications.isRefetching && !notifications.isFetchingNextPage}
          onRefresh={() => void notifications.refetch()}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          ListFooterComponent={<LoadMoreFooter hasMore={notifications.hasNextPage} loading={notifications.isFetchingNextPage} onPress={loadMore} />}
          ListEmptyComponent={<EmptyState title="Chưa có thông báo" message="Thông báo mới sẽ hiển thị tại đây." />}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  unread: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft
  },
  title: {
    color: colors.ink,
    fontSize: typography.body,
    fontWeight: "900"
  },
  body: {
    color: colors.text,
    fontSize: typography.small,
    lineHeight: 20
  },
  meta: {
    color: colors.muted,
    fontSize: typography.tiny,
    fontWeight: "700"
  }
});
