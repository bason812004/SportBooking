import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, AppState, Linking, StyleSheet, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { paymentApi } from "../../src/api/payments";
import { queryKeys } from "../../src/api/queryKeys";
import { Button } from "../../src/components/Buttons";
import { StatusBadge } from "../../src/components/Badges";
import { Card, Screen } from "../../src/components/Screen";
import { ErrorState, LoadingState } from "../../src/components/StateViews";
import { colors, spacing, typography } from "../../src/theme/tokens";
import { formatCurrency, formatDateTime } from "../../src/utils/format";
import { useLanguageStore } from "../../src/i18n";

export default function PaymentScreen() {
  const { t } = useLanguageStore();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { paymentId } = useLocalSearchParams<{ paymentId: string }>();
  const id = Array.isArray(paymentId) ? paymentId[0] : paymentId;
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const redirectedRef = useRef(false);

  const detail = useQuery({ queryKey: ["payment", id], queryFn: () => paymentApi.detail(id), enabled: Boolean(id) });
  const status = useQuery({
    queryKey: ["payment-status", id],
    queryFn: () => paymentApi.status(id),
    enabled: Boolean(id),
    refetchInterval: (query) => {
      if (!appActive) return false;
      const data = query.state.data;
      return data && ["PAID", "FAILED", "EXPIRED", "CANCELLED"].includes(data.status) ? false : 2500;
    }
  });

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      const isNowActive = next === "active";
      setAppActive(isNowActive);
      if (isNowActive && id) {
        void status.refetch();
        void detail.refetch();
      }
    });
    return () => sub.remove();
  }, [id, status.refetch, detail.refetch]);

  const settledStatus = status.data?.status;
  const bookingId = detail.data?.bookingId ?? status.data?.bookingId;
  const isSettled = settledStatus != null && ["PAID", "FAILED", "EXPIRED", "CANCELLED"].includes(settledStatus);

  useEffect(() => {
    if (!isSettled || !bookingId) return;
    void queryClient.invalidateQueries({ queryKey: queryKeys.bookings });
    void queryClient.invalidateQueries({ queryKey: queryKeys.booking(bookingId) });
    void queryClient.invalidateQueries({ queryKey: ["payment", id] });
    void queryClient.invalidateQueries({ queryKey: ["court-availability"] });
    if (settledStatus === "PAID" && !redirectedRef.current) {
      redirectedRef.current = true;
      router.replace(`/bookings/${bookingId}`);
    }
  }, [isSettled, settledStatus, bookingId, id, queryClient, router]);

  const devComplete = useMutation({
    mutationFn: () => paymentApi.devComplete(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["payment-status", id] });
      void queryClient.invalidateQueries({ queryKey: ["payment", id] });
    },
    onError: (error) => Alert.alert("Lỗi", error instanceof Error ? error.message : "Không thể hoàn tất thanh toán thử")
  });

  if (detail.isLoading) return <Screen back><LoadingState label="Đang tải thanh toán..." /></Screen>;
  if (detail.isError) return <Screen back><ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} /></Screen>;
  if (!detail.data) return <Screen back><ErrorState message="Không tìm thấy thanh toán" /></Screen>;

  const currentStatus = settledStatus ?? detail.data.status;
  const isPayos = detail.data.provider === "PAYOS";
  // Never send private PayOS qrPayload to a third-party QR image generator; open official PayOS checkout URL directly.
  const localQrImageUrl = !isPayos ? detail.data.qrCodeUrl : null;
  const canPay = !["PAID", "FAILED", "EXPIRED", "CANCELLED"].includes(currentStatus);

  return (
    <Screen title="Thanh toán" subtitle={`Mã đơn ${detail.data.booking.bookingCode}`} back>
      <Card>
        <View style={styles.rowBetween}>
          <Text style={styles.title}>{formatCurrency(detail.data.amount)}</Text>
          <StatusBadge status={currentStatus} kind="payment" />
        </View>
        <Text style={styles.meta}>Hạn thanh toán: {formatDateTime(detail.data.expiresAt)}</Text>
        <Text style={styles.meta}>Mã tham chiếu: {detail.data.paymentReference}</Text>
      </Card>

      {canPay && isPayos ? (
        <Card style={{ gap: spacing.sm }}>
          <Text style={styles.meta}>
            Nhấn nút bên dưới để mở cổng thanh toán PayOS chính thức và quét mã QR bằng ứng dụng ngân hàng. Sau khi hoàn tất, ứng dụng sẽ tự động xác nhận đơn.
          </Text>
          {detail.data.qrCodeUrl ? (
            <Button onPress={() => Linking.openURL(detail.data!.qrCodeUrl!).catch(() => Alert.alert(t.common.error))}>
              {t.payment.openPayos}
            </Button>
          ) : (
            <Text style={styles.meta}>Liên kết thanh toán PayOS chưa khả dụng. Vui lòng thử lại hoặc liên hệ sân.</Text>
          )}
        </Card>
      ) : null}

      {canPay && !isPayos && (localQrImageUrl ? (
        <Card>
          <Image source={{ uri: localQrImageUrl }} style={styles.qr} contentFit="contain" />
          <Text style={styles.meta}>Quét QR bằng ứng dụng ngân hàng, sau đó màn hình sẽ tự cập nhật trạng thái.</Text>
        </Card>
      ) : (
        <Card>
          <Text style={styles.meta}>Nhà cung cấp thanh toán chưa cấu hình QR. Vui lòng liên hệ sân hoặc chọn thanh toán tại sân nếu được hỗ trợ.</Text>
        </Card>
      ))}

      {currentStatus === "PAID" ? (
        <Button onPress={() => router.replace(`/bookings/${detail.data.bookingId}`)}>Xem chi tiết đặt sân</Button>
      ) : ["FAILED", "EXPIRED", "CANCELLED"].includes(currentStatus) ? (
        <Button variant="secondary" onPress={() => router.replace(`/bookings/${detail.data.bookingId}`)}>Kiểm tra đơn đặt</Button>
      ) : (
        <Button variant="secondary" onPress={() => status.refetch().catch(() => Alert.alert("Chưa cập nhật", "Hãy thử lại sau vài giây."))}>Kiểm tra trạng thái</Button>
      )}

      {__DEV__ && !["PAID", "FAILED", "EXPIRED", "CANCELLED"].includes(currentStatus) ? (
        <Button variant="secondary" loading={devComplete.isPending} onPress={() => devComplete.mutate()}>
          Hoàn tất (Test - chỉ hiện ở dev)
        </Button>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md
  },
  title: {
    color: colors.ink,
    fontSize: typography.h1,
    fontWeight: "900"
  },
  meta: {
    color: colors.muted,
    fontSize: typography.small,
    lineHeight: 20
  },
  qr: {
    height: 260,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 16
  }
});
