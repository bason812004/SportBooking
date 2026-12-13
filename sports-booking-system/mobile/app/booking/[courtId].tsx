import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useRef, useState, useEffect } from "react";
import { Alert, StyleSheet, Text, View, ScrollView, TouchableOpacity } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { bookingApi, type BookingSlotPayload } from "../../src/api/bookings";
import { courtApi } from "../../src/api/courts";
import { subscribeMobileSupabaseTopic } from "../../src/api/liveSync";
import { queryKeys } from "../../src/api/queryKeys";
import type { AvailabilitySlot } from "../../src/api/types";
import { Button, Chip } from "../../src/components/Buttons";
import { FormInput } from "../../src/components/Forms";
import { QuantityStepper } from "../../src/components/QuantityStepper";
import { Card, Screen, SectionHeader } from "../../src/components/Screen";
import { DateStrip, SlotPicker, SurfaceStrip } from "../../src/components/SlotPicker";
import { ErrorState, LoadingState } from "../../src/components/StateViews";
import { StickyBottomAction } from "../../src/components/StickyBottomAction";
import { useCourtSchedule } from "../../src/hooks/useCourtSchedule";
import { useAuthStore } from "../../src/store/auth";
import { useBookingStore, getSlotKey } from "../../src/store/useBookingStore";
import { useLanguageStore } from "../../src/i18n";
import { colors, spacing, typography } from "../../src/theme/tokens";
import { formatCurrency, shortAddress, todayKey, formatDate } from "../../src/utils/format";
import { Trash2 } from "lucide-react-native";

export default function BookingScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const { t } = useLanguageStore();
  const params = useLocalSearchParams<{ courtId: string; date?: string; surfaceId?: string; voucherId?: string; voucherCode?: string }>();
  const courtId = Array.isArray(params.courtId) ? params.courtId[0] : params.courtId;
  const paramVoucherId = Array.isArray(params.voucherId) ? params.voucherId[0] : params.voucherId;
  const paramVoucherCode = Array.isArray(params.voucherCode) ? params.voucherCode[0] : params.voucherCode;

  const [date, setDate] = useState(params.date ?? todayKey());
  const [pickedSurfaceId, setPickedSurfaceId] = useState<string | null>(params.surfaceId ?? null);
  const [serviceQuantities, setServiceQuantities] = useState<Record<string, number>>({});
  const [voucherCodeInput, setVoucherCodeInput] = useState(paramVoucherCode ?? "");
  const [voucherCode, setVoucherCode] = useState<string | undefined>(paramVoucherCode || undefined);
  const [voucherId, setVoucherId] = useState<string | undefined>(paramVoucherId || undefined);
  const holdSessionIdRef = useRef(`mob-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  useEffect(() => {
    if (paramVoucherId) setVoucherId(paramVoucherId);
    if (paramVoucherCode) {
      setVoucherCodeInput(paramVoucherCode);
      setVoucherCode(paramVoucherCode);
    }
  }, [paramVoucherId, paramVoucherCode]);

  const {
    selectedSlots,
    paymentType,
    note,
    setCourtId,
    toggleSlot,
    removeSlot,
    clearSlots,
    setPaymentType,
    setNote
  } = useBookingStore();

  useEffect(() => {
    if (courtId) setCourtId(courtId);
  }, [courtId, setCourtId]);

  const court = useQuery({
    queryKey: queryKeys.court(courtId),
    queryFn: () => courtApi.detail(courtId),
    enabled: Boolean(courtId),
    staleTime: 2 * 60 * 1000
  });

  const courtServices = useQuery({
    queryKey: ["court-services", courtId],
    queryFn: () => courtApi.services(courtId),
    enabled: Boolean(courtId),
    staleTime: 60 * 1000
  });
  const availableServices = (courtServices.data && courtServices.data.length > 0 ? courtServices.data : court.data?.services) ?? [];

  // Subscribe to court-level instant availability / hold broadcasts on Mobile.
  useEffect(() => {
    if (!courtId) return;
    return subscribeMobileSupabaseTopic(`sportbooking:court:${courtId}`, () => {
      void queryClient.invalidateQueries({ queryKey: ["court-availability", courtId] });
      void queryClient.invalidateQueries({ queryKey: ["booking-quote"] });
    });
  }, [courtId, queryClient]);

  // Sync live customer slot selection holds so receptionists see mobile selections immediately.
  useEffect(() => {
    if (!courtId) return;
    const courtSlots = selectedSlots.filter((s) => s.courtId === courtId);
    void courtApi.syncSlotHolds(courtId, holdSessionIdRef.current, courtSlots).catch(() => undefined);
  }, [courtId, selectedSlots]);

  useEffect(() => {
    const cid = courtId;
    const sid = holdSessionIdRef.current;
    return () => {
      if (cid) void courtApi.syncSlotHolds(cid, sid, []).catch(() => undefined);
    };
  }, [courtId]);

  // Until the customer picks one, the first surface (sân con) is the one the backend books by default.
  const surfaces = court.data?.surfaces ?? [];
  const surfaceId = pickedSurfaceId ?? surfaces[0]?.id ?? null;
  const surfaceName = surfaces.find((item) => item.id === surfaceId)?.name ?? null;

  const availability = useCourtSchedule(courtId, date, surfaceId, court.isSuccess);

  const services = useMemo(
    () => Object.entries(serviceQuantities).filter(([, quantity]) => quantity > 0).map(([serviceId, quantity]) => ({ serviceId, quantity })),
    [serviceQuantities]
  );

  const daysPayload = useMemo(() => {
    const grouped: Record<string, BookingSlotPayload[]> = {};
    for (const s of selectedSlots) {
      (grouped[s.date] ??= []).push({
        startTime: s.startTime,
        endTime: s.endTime,
        ...(s.courtSurfaceId ? { courtSurfaceId: s.courtSurfaceId } : {})
      });
    }
    return Object.entries(grouped)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([bookingDate, slots]) => ({ bookingDate, slots }));
  }, [selectedSlots]);

  const quotePayload = useMemo(
    () => ({
      courtId,
      days: daysPayload,
      services,
      ...(voucherId ? { voucherId } : {}),
      ...(voucherCode ? { voucherCode } : {})
    }),
    [courtId, daysPayload, services, voucherId, voucherCode]
  );

  const quote = useQuery({
    queryKey: ["booking-quote", quotePayload],
    queryFn: () => bookingApi.quote(quotePayload),
    enabled: Boolean(user && courtId && selectedSlots.length > 0),
    staleTime: 10 * 1000
  });

  useEffect(() => {
    if (quote.data?.requiresDeposit && paymentType === "PAY_AT_COURT") setPaymentType("DEPOSIT");
    if (quote.data && !quote.data.requiresDeposit && paymentType === "DEPOSIT") setPaymentType("PAY_AT_COURT");
  }, [quote.data?.requiresDeposit, paymentType, setPaymentType]);

  const payNow = quote.data ? paymentType === "PAY_AT_COURT" ? 0 : paymentType === "DEPOSIT" ? quote.data.minimumDepositAmount : quote.data.depositBase : 0;

  const checkout = useMutation({
    mutationFn: bookingApi.checkout,
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.bookings }),
        queryClient.invalidateQueries({ queryKey: queryKeys.myVouchers }),
        queryClient.invalidateQueries({ queryKey: queryKeys.vouchers }),
        // Every selected day changed, not just the one on screen.
        queryClient.invalidateQueries({ queryKey: ["court-availability", courtId] })
      ]);
      void courtApi.syncSlotHolds(courtId, holdSessionIdRef.current, []).catch(() => undefined);
      clearSlots();
      if (result.paymentId) {
        router.replace(`/payment/${result.paymentId}`);
      } else {
        router.replace(`/bookings/${result.bookingId}`);
      }
    },
    onError: (error) => Alert.alert(t.common.error, error instanceof Error ? error.message : t.common.error)
  });

  const handleToggleSlot = (slot: AvailabilitySlot) => {
    toggleSlot({
      courtId,
      date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      price: slot.price ?? 0,
      courtName: court.data?.name,
      courtSurfaceId: surfaceId,
      courtSurfaceName: surfaceName
    });
  };

  const currentDaySelectedKeys = useMemo(
    () => new Set(selectedSlots.filter((s) => s.date === date).map((s) => `${s.startTime}-${s.endTime}`)),
    [selectedSlots, date]
  );

  const selectedAvailabilitySlots = selectedSlots
    .filter((s) => s.date === date && (s.courtSurfaceId ?? null) === surfaceId)
    .map((s) => ({ startTime: s.startTime, endTime: s.endTime, status: "AVAILABLE" as const, price: s.price, bookingId: null }));

  if (!user) {
    return (
      <Screen title={t.auth.loginTitle} subtitle="Vui lòng đăng nhập để tiếp tục đặt sân." back>
        <Card>
          <Text style={styles.body}>Bạn cần đăng nhập tài khoản Khách hàng để thực hiện đặt sân.</Text>
          <Button onPress={() => router.push({ pathname: "/auth/login", params: { returnTo: `/booking/${courtId}` } })}>
            {t.auth.loginButton}
          </Button>
        </Card>
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Screen title={t.courts.selectSchedule} subtitle={court.data ? `${court.data.name} · ${shortAddress(court.data)}` : ""} back fixedHeader>
        {court.isLoading ? <LoadingState /> : court.isError ? <ErrorState message={court.error.message} onRetry={() => void court.refetch()} /> : null}

        {surfaces.length > 1 ? (
          <>
            <SectionHeader title="Chọn sân con" />
            <SurfaceStrip surfaces={surfaces} value={surfaceId} onChange={setPickedSurfaceId} />
          </>
        ) : null}

        <SectionHeader title="Chọn ngày chơi" />
        <DateStrip value={date} onChange={(nextDate) => setDate(nextDate)} />

        <SectionHeader title={surfaceName && surfaces.length > 1 ? `Lịch ${surfaceName} ngày ${formatDate(date)}` : `Lịch sân ngày ${formatDate(date)}`} />
        {availability.isLoading ? (
          <LoadingState label="Đang tải lịch sân..." />
        ) : availability.isError ? (
          <ErrorState message={availability.error?.message ?? "Không tải được lịch sân."} onRetry={() => void availability.refetch()} />
        ) : (
          <SlotPicker
            slots={availability.slots}
            selected={selectedAvailabilitySlots}
            onToggle={handleToggleSlot}
          />
        )}

        {selectedSlots.length > 0 && (
          <>
            <SectionHeader title={`${t.booking.selectedSlots} (${selectedSlots.length})`} />
            <Card style={{ gap: 8 }}>
              {selectedSlots.map((s) => {
                const key = getSlotKey(s);
                return (
                  <View key={key} style={styles.selectedSlotRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: "800", color: colors.ink, fontSize: typography.body }}>
                        {formatDate(s.date)} · {s.startTime} - {s.endTime}
                        {s.courtSurfaceName && surfaces.length > 1 ? ` · ${s.courtSurfaceName}` : ""}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => removeSlot(key)} style={{ padding: 4 }}>
                      <Trash2 size={18} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                );
              })}
            </Card>
          </>
        )}

        {availableServices.length ? (
          <>
            <SectionHeader title="Dịch vụ đi kèm" />
            {availableServices.map((service) => (
              <Card key={service.id}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.serviceName}>{service.name}</Text>
                    <Text style={styles.meta}>{service.description ?? ""}</Text>
                    <Text style={styles.price}>{formatCurrency(service.price)}</Text>
                  </View>
                  <QuantityStepper
                    value={serviceQuantities[service.id] ?? 0}
                    onChange={(quantity) => setServiceQuantities((current) => ({ ...current, [service.id]: quantity }))}
                  />
                </View>
              </Card>
            ))}
          </>
        ) : null}

        <SectionHeader title="Voucher ưu đãi" />
        <Card style={{ gap: 10 }}>
          <FormInput
            label="Nhập mã Voucher"
            value={voucherCodeInput}
            onChangeText={(text) => {
              setVoucherCodeInput(text);
              setVoucherId(undefined);
            }}
            autoCapitalize="characters"
          />
          <View style={styles.actions}>
            <Button variant="secondary" onPress={() => { setVoucherId(undefined); setVoucherCode(voucherCodeInput.trim() || undefined); }}>
              {t.common.apply}
            </Button>
            <Button
              variant="ghost"
              onPress={() => router.push({ pathname: "/vouchers/select", params: { courtId, date } })}
            >
              Chọn từ kho voucher
            </Button>
          </View>
          {quote.data?.voucherIssue?.message ? (
            <Text style={{ color: "#b45309", fontSize: typography.small, fontWeight: "700" }}>
              {quote.data.voucherIssue.message}
            </Text>
          ) : null}
        </Card>

        <SectionHeader title={t.booking.paymentMethod} />
        <View style={styles.actions}>
          {!quote.data?.requiresDeposit && <Chip label={t.booking.payAtCourt} active={paymentType === "PAY_AT_COURT"} onPress={() => setPaymentType("PAY_AT_COURT")} />}
          {quote.data?.requiresDeposit && <Chip label={`${t.booking.courtDeposit} ${quote.data.depositPercent}%`} active={paymentType === "DEPOSIT"} onPress={() => setPaymentType("DEPOSIT")} />}
          <Chip label={t.booking.fullPayment} active={paymentType === "FULL_PAYMENT"} onPress={() => setPaymentType("FULL_PAYMENT")} />
        </View>
        <FormInput label={t.booking.notePlaceholder} value={note} onChangeText={setNote} multiline maxLength={500} />

        <SectionHeader title={t.booking.summaryTitle} />
        <Card style={{ gap: 8 }}>
          {quote.isLoading ? (
            <LoadingState label="Đang tính toán tổng chi phí..." />
          ) : quote.isError ? (
            <ErrorState message={quote.error.message} onRetry={() => void quote.refetch()} />
          ) : quote.data ? (
            <>
              <SummaryRow label={t.booking.basePrice} value={formatCurrency(quote.data.courtSubtotal)} />
              <SummaryRow label={t.booking.serviceCharge} value={formatCurrency(quote.data.servicesSubtotal)} />
              <SummaryRow label={t.booking.voucherDiscount} value={`-${formatCurrency(quote.data.voucherDiscountAmount)}`} />
              <SummaryRow
                label={t.booking.payNow}
                value={formatCurrency(payNow)}
                strong
              />
              <SummaryRow label={t.booking.remainingAtCourt} value={formatCurrency(Math.max(0, quote.data.totalAmount - payNow))} />
              {quote.data.servicesSubtotal > 0 && <Text style={styles.meta}>{t.booking.servicesAtCourt}</Text>}
            </>
          ) : (
            <Text style={styles.meta}>Vui lòng chọn ít nhất 1 ô giờ để xem tổng giá.</Text>
          )}
        </Card>
      </Screen>

      <StickyBottomAction>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.meta}>{t.booking.totalAmount}</Text>
            <Text style={styles.bottomPrice}>{quote.data ? formatCurrency(quote.data.totalAmount) : "-"}</Text>
          </View>
          <Button
            loading={checkout.isPending}
            disabled={!quote.data || checkout.isPending}
            onPress={() => checkout.mutate({ ...quotePayload, paymentType, note: note.trim() || undefined })}
          >
            {t.booking.confirmBooking}
          </Button>
        </View>
      </StickyBottomAction>
    </View>
  );
}

function SummaryRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.rowBetween}>
      <Text style={styles.meta}>{label}</Text>
      <Text style={[styles.price, strong && styles.total]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md
  },
  body: {
    color: colors.ink,
    fontSize: typography.body,
    lineHeight: 22
  },
  meta: {
    color: colors.muted,
    fontSize: typography.small,
    lineHeight: 19
  },
  serviceName: {
    color: colors.ink,
    fontSize: typography.body,
    fontWeight: "900"
  },
  price: {
    color: colors.primaryDark,
    fontWeight: "900"
  },
  total: {
    fontSize: typography.h2,
    color: colors.ink
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  bottomPrice: {
    color: colors.ink,
    fontSize: typography.h2,
    fontWeight: "900"
  },
  selectedSlotRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#f0fdf4",
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#bbf7d0"
  }
});
