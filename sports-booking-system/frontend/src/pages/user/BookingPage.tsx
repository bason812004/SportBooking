import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ChevronLeft, Clock3, LayoutGrid, Loader2, MapPin, Star, Tag } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "../../components/common/States";
import { useCourt } from "../../features/courts/hooks/useCourts";
import { useLanguage } from "../../lib/i18n";
import { useAuth } from "../../features/auth/hooks/useAuth";
import { courtAddress, formatCurrency, timeText } from "../../lib/format";
import { usePrefetchAdjacentWeeks, useWeeklySchedule } from "../../features/bookings/hooks/useBookingSchedule";
import {
  bookingApi,
  type BookingCheckoutPayload,
  type BookingCheckoutResult,
  type BookingDayPayload
} from "../../features/bookings/api/bookingApi";
import { BookingSummary, RecurringOccurrences, WeeklyCalendarSection, formatYmd } from "../../features/bookings/components/BookingCalendar";
import type { WeeklyScheduleSlot, WeeklyScheduleVoucher } from "../../types/api";
import { getSocket } from "../../lib/socket";
import { subscribeSupabaseTopic } from "../../lib/supabaseRealtime";
import { useBookingContext } from "../../context/BookingContext";
import { BookingServiceSelector } from "../../features/services/components/BookingServiceSelector";
import type { ServiceItem } from "../../features/services/api/serviceApi";

function isVoucherApplicableToSlot(voucher: WeeklyScheduleVoucher, subtotal: number) {
  if (subtotal < voucher.minBookingAmount) return { applicable: false, estimatedDiscount: 0 };
  const cap = voucher.maxDiscountAmount ?? Number.POSITIVE_INFINITY;
  const raw =
    voucher.discountType === "PERCENTAGE"
      ? Math.round((subtotal * voucher.discountValue) / 100)
      : voucher.discountValue;
  return { applicable: true, estimatedDiscount: Math.min(cap, raw) };
}

export function BookingPage() {
  const { courtId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { language } = useLanguage();
  const { token } = useAuth();
  const queryClient = useQueryClient();
  const court = useCourt(courtId);

  // ── Global booking context — single source of truth for ALL booking state ──
  // Slots, week navigation, court info, voucher, payment type are shared with CourtDetailPage.
  const {
    state: bookingState,
    toggleSlot,
    removeSlot,
    clearSlots,
    restoreSlots,
    setWeekStart: ctxSetWeekStart,
    setFocusedDate: ctxSetFocusedDate,
    setCourt: ctxSetCourt,
    setVoucherInput,
    applyVoucher,
    removeVoucher,
    setPaymentType,
    setAgreedToPolicies,
    setNote: ctxSetNote,
    setRepeatWeeks,
    setSkipDates,
    subtotal: contextSubtotal,
    finalTotal: contextFinalTotal,
    weekGroups
  } = useBookingContext();

  const subtotal = contextSubtotal;

  const {
    selectedSlots,
    appliedVoucher,
    voucherInput,
    paymentType,
    agreedToPolicies,
    note,
    repeatWeeks,
    skipDates
  } = bookingState;
  const { t } = useTranslation("booking");

  // ── Sync calendar week state with global context ───────────────────────────
  const weekStartDate = bookingState.weekStart;
  const setWeekStartDate = ctxSetWeekStart;

  const [selectedServices, setSelectedServices] = useState<Map<string, { service: ServiceItem; quantity: number }>>(new Map());

  const handleUpdateServiceQuantity = useCallback((service: ServiceItem, quantity: number) => {
    setSelectedServices((prev) => {
      const next = new Map(prev);
      if (quantity <= 0) {
        next.delete(service.id);
      } else {
        next.set(service.id, { service, quantity });
      }
      return next;
    });
  }, []);

  const servicesSubtotal = useMemo(() => {
    let sum = 0;
    selectedServices.forEach((item) => {
      sum += item.service.price * item.quantity;
    });
    return sum;
  }, [selectedServices]);

  const [selectedSurfaceId, setSelectedSurfaceId] = useState<string | null>(
    () => selectedSlots[0]?.courtSurfaceId || searchParams.get("surface") || null
  );

  const surfaces = court.data?.surfaces;
  const activeSurface = useMemo(() => {
    if (!surfaces?.length) return null;
    return surfaces.find((s: any) => s.id === selectedSurfaceId) || surfaces[0];
  }, [surfaces, selectedSurfaceId]);
  const activeSurfaceId = activeSurface?.id;

  const [focusedDate, setFocusedDate] = useState<Date>(() => {
    const fromUrl = searchParams.get("date") ?? undefined;
    return fromUrl ? new Date(`${fromUrl}T00:00:00`) : new Date();
  });

  const weekStart = formatYmd(weekStartDate);
  const scheduleReady = court.isSuccess;
  const schedule = useWeeklySchedule(courtId, weekStart, activeSurfaceId, scheduleReady);
  const response = schedule.data;

  usePrefetchAdjacentWeeks(courtId, weekStart, activeSurfaceId, schedule.isSuccess);

  const handleToggleSlot = useCallback(
    (slot: WeeklyScheduleSlot) => {
      const enrichedSlot: WeeklyScheduleSlot = {
        ...slot,
        courtSurfaceId: slot.courtSurfaceId || activeSurfaceId || null,
        courtSurfaceName: slot.courtSurfaceName || activeSurface?.name || court.data?.name || ""
      };
      toggleSlot(enrichedSlot);
    },
    [activeSurfaceId, activeSurface?.name, court.data?.name, toggleSlot]
  );

  // ── Sync court info to global context when court data loads ──────────────────
  useEffect(() => {
    if (court.data?.id && court.data?.name) {
      ctxSetCourt(court.data.id, court.data.name);
    }
  }, [court.data?.id, court.data?.name, ctxSetCourt]);

  // ── Restore multi-week slots from URL params if context is empty ──────────────
  useEffect(() => {
    if (selectedSlots.length > 0) return;
    if (!court.data) return;
    const dateParams = searchParams.getAll("date");
    const slotParams = searchParams.getAll("slot");
    const surfaceParams = searchParams.getAll("surface");
    if (dateParams.length === 0 || slotParams.length === 0) return;

    const restored: WeeklyScheduleSlot[] = [];
    dateParams.forEach((dateStr, idx) => {
      const slotTimeStr = slotParams[idx];
      if (!dateStr || !slotTimeStr) return;
      const [startTime, endTime] = slotTimeStr.split("-");
      if (!startTime || !endTime) return;

      const requestedSurfaceId = surfaceParams[idx] || activeSurfaceId || null;
      const matchedSurface = surfaces?.find((s: any) => s.id === requestedSurfaceId) || activeSurface;
      const resolvedSurfaceId = matchedSurface?.id ?? requestedSurfaceId;
      const resolvedSurfaceName = matchedSurface?.name ?? court.data?.name ?? "";

      const day = response?.days.find((d) => d.date === dateStr);
      const foundSlot =
        resolvedSurfaceId === activeSurfaceId
          ? day?.slots.find((s) => s.startTime === startTime && s.endTime === endTime)
          : undefined;
      if (foundSlot) {
        restored.push({
          ...foundSlot,
          courtSurfaceId: foundSlot.courtSurfaceId || resolvedSurfaceId,
          courtSurfaceName: foundSlot.courtSurfaceName || resolvedSurfaceName
        });
      } else {
        restored.push({
          date: dateStr,
          startTime,
          endTime,
          courtSurfaceId: resolvedSurfaceId,
          courtSurfaceName: resolvedSurfaceName,
          basePrice: court.data?.minPrice ?? 0,
          finalPrice: court.data?.minPrice ?? 0,
          dynamicAdjustmentAmount: 0,
          adjustments: [],
          ruleNames: [],
          status: "AVAILABLE",
          predictionLevel: null,
          predictionStatus: "INSUFFICIENT_DATA",
          predictedOccupancyRate: null,
          blockReason: null,
          bookingCode: null
        });
      }
    });

    if (restored.length > 0) {
      restoreSlots(restored);
    }
  }, [response, searchParams, selectedSlots.length, courtId, court.data, surfaces, activeSurface, activeSurfaceId, restoreSlots]);

  // ── Warn if selected slots in currently loaded week become unavailable ────────
  useEffect(() => {
    if (!response || selectedSlots.length === 0) return;
    const loadedDates = new Set(response.days.map((d) => d.date));
    const slotsInLoadedWeek = selectedSlots.filter((s) => loadedDates.has(s.date));

    const unavailableInLoadedWeek = slotsInLoadedWeek.filter((s) => {
      if (s.courtSurfaceId && activeSurfaceId && s.courtSurfaceId !== activeSurfaceId) return false;
      const day = response.days.find((d) => d.date === s.date);
      const serverSlot = day?.slots.find((st) => st.startTime === s.startTime && st.endTime === s.endTime);
      return serverSlot ? serverSlot.status !== "AVAILABLE" : false;
    });

    if (unavailableInLoadedWeek.length > 0) {
      toast.warning(
        language === "vi"
          ? "Một số khung giờ bạn đã chọn không còn khả dụng."
          : "Some slots you selected are no longer available."
      );
      unavailableInLoadedWeek.forEach((s) => removeSlot(s));
    }
  }, [response, selectedSlots, language, removeSlot]);

  // ── Auto-remove applied voucher if subtotal drops below minBookingAmount ──────
  useEffect(() => {
    if (!appliedVoucher) return;
    const min = appliedVoucher.minBookingAmount ?? 0;
    if (min > 0 && subtotal < min) {
      removeVoucher();
      toast.warning(
        language === "en"
          ? `Voucher ${appliedVoucher.code} was removed because order total (${formatCurrency(subtotal)}) is below minimum required (${formatCurrency(min)}).`
          : `Voucher ${appliedVoucher.code} đã tự động bỏ do tổng tiền đơn hàng (${formatCurrency(subtotal)}) không đủ giá trị tối thiểu (${formatCurrency(min)}).`
      );
    }
  }, [appliedVoucher, subtotal, language, removeVoucher]);

  // ── Update URL when week changes ───────────────────────────────
  useEffect(() => {
    const params = new URLSearchParams(searchParams);
    params.set("week", formatYmd(weekStartDate));
    // Don't clear slot params — multi-week selections persist in context, not URL
    const newUrl = `${location.pathname}?${params.toString()}`;
    window.history.replaceState(null, "", newUrl);
  }, [weekStartDate]);

  // ── Realtime invalidation ───────────────────────────────────────
  useEffect(() => {
    if (!courtId) return;
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ["weekly-schedule", courtId] });
      void queryClient.invalidateQueries({ queryKey: ["booking-quote"] });
    };

    const unsubSupabase = subscribeSupabaseTopic(`sportbooking:court:${courtId}`, refresh);
    if (!token) {
      return () => {
        unsubSupabase();
      };
    }

    const socket = getSocket(token);
    socket.emit("court:subscribe", courtId);
    socket.on("court:availability-updated", refresh);
    socket.on("court:availability:updated", refresh);
    socket.on("booking:created", refresh);
    socket.on("booking:cancelled", refresh);
    socket.on("booking:confirmed", refresh);
    return () => {
      unsubSupabase();
      socket.emit("court:unsubscribe", courtId);
      socket.off("court:availability-updated", refresh);
      socket.off("court:availability:updated", refresh);
      socket.off("booking:created", refresh);
      socket.off("booking:cancelled", refresh);
      socket.off("booking:confirmed", refresh);
    };
  }, [courtId, queryClient, token]);

  // ── Selection as the API's days (date order) ────────────────────
  const days = useMemo<BookingDayPayload[]>(() => {
    const sorted = [...selectedSlots].sort((a, b) => {
      const dc = a.date.localeCompare(b.date);
      return dc !== 0 ? dc : a.startTime.localeCompare(b.startTime);
    });
    const daysMap = new Map<string, Array<{ startTime: string; endTime: string; courtSurfaceId?: string }>>();
    for (const s of sorted) {
      const list = daysMap.get(s.date) ?? [];
      list.push({
        startTime: s.startTime.slice(0, 5),
        endTime: s.endTime.slice(0, 5),
        courtSurfaceId: s.courtSurfaceId || undefined
      });
      daysMap.set(s.date, list);
    }
    return Array.from(daysMap.entries()).map(([bookingDate, slots]) => ({ bookingDate, slots }));
  }, [selectedSlots]);

  const servicesPayload = useMemo(
    () => Array.from(selectedServices.values()).map((item) => ({ serviceId: item.service.id, quantity: item.quantity })),
    [selectedServices]
  );

  // ── Weekly series ───────────────────────────────────────────────
  // The picked days are the first week: they must fall within 7 days in a row (the backend checks it too).
  const repeatDisabledReason = useMemo(() => {
    if (days.length === 0) return t("recurring.needSlots");
    const first = new Date(`${days[0].bookingDate}T00:00:00Z`).getTime();
    const last = new Date(`${days[days.length - 1].bookingDate}T00:00:00Z`).getTime();
    return (last - first) / 86_400_000 > 6 ? t("recurring.needOneWeek") : null;
  }, [days, t]);
  const repeating = repeatWeeks !== null && !repeatDisabledReason;
  const rawDepositPercent = court.data?.depositPercent ?? (court.data as { deposit_percent?: number | string | null } | undefined)?.deposit_percent;
  const depositPercent = rawDepositPercent != null && Number(rawDepositPercent) > 0 ? Number(rawDepositPercent) : 0;
  const requiresDeposit = depositPercent > 0;

  useEffect(() => {
    if (repeatWeeks !== null && repeatDisabledReason) setRepeatWeeks(null);
  }, [repeatWeeks, repeatDisabledReason, setRepeatWeeks]);

  // Keep paymentType valid for the current court's deposit policy and weekly repeat mode.
  useEffect(() => {
    if (!court.isSuccess) return;
    if (requiresDeposit) {
      if (paymentType === "PAY_AT_COURT") setPaymentType("DEPOSIT");
    } else {
      if (paymentType === "DEPOSIT") setPaymentType(repeating ? "FULL_PAYMENT" : "PAY_AT_COURT");
      else if (repeating && paymentType === "PAY_AT_COURT") setPaymentType("FULL_PAYMENT");
    }
  }, [court.isSuccess, repeating, paymentType, requiresDeposit, setPaymentType]);

  const seriesQuoteKey = ["booking-quote", courtId, days, servicesPayload, appliedVoucher?.code ?? null, repeatWeeks, skipDates] as const;
  const seriesQuote = useQuery({
    queryKey: seriesQuoteKey,
    queryFn: () =>
      bookingApi.quote({
        courtId: courtId!,
        days,
        services: servicesPayload,
        voucherCode: appliedVoucher?.code,
        repeatWeeks: repeatWeeks!,
        skipDates
      }),
    enabled: Boolean(courtId) && repeating,
    placeholderData: keepPreviousData,
    retry: false
  });
  const occurrences = repeating ? seriesQuote.data?.recurrence?.occurrences ?? [] : [];
  const bookableCount = occurrences.filter((item) => item.status === "AVAILABLE" && !skipDates.includes(item.bookingDate)).length;
  const templateLabels = useMemo(
    () => days.map((day) => day.slots.map((slot) => `${slot.startTime}–${slot.endTime}`).join(", ")),
    [days]
  );

  function toggleSkipDate(date: string) {
    setSkipDates(skipDates.includes(date) ? skipDates.filter((item) => item !== date) : [...skipDates, date]);
  }

  // ── Checkout ───────────────────────────────────────────────────
  const checkout = useMutation<BookingCheckoutResult, Error & { code?: string }>({
    mutationFn: async () => {
      if (!courtId) throw new Error("Không tìm thấy sân.");
      if (selectedSlots.length === 0) throw new Error("Vui lòng chọn ít nhất một khung giờ.");

      const payload: BookingCheckoutPayload = {
        courtId,
        days,
        paymentType,
        services: servicesPayload,
        voucherCode: appliedVoucher?.code,
        note: note || undefined
      };
      if (repeating) {
        // Occurrences seen as taken are left out with the ones the customer unticked.
        const unavailable = occurrences.filter((item) => item.status !== "AVAILABLE").map((item) => item.bookingDate);
        payload.repeatWeeks = repeatWeeks!;
        payload.skipDates = [...new Set([...skipDates, ...unavailable])];
      }

      return bookingApi.checkout(payload);
    },
    onSuccess: (result) => {
      toast.success(`Đặt sân thành công. Tổng: ${formatCurrency(result.totalAmount)}.`);
      clearSlots(); // Clear global context after successful booking
      if (result.paymentId) navigate(`/payment/${result.paymentId}`, { state: { bookings: result.bookings ?? [], isRecurring: Boolean(result.isRecurring) } });
      else if (result.bookingId) navigate(`/user/bookings/${result.bookingId}`);
      else navigate("/user/bookings");
    },
    onError: (error) => {
      if (error.code === "RECURRING_SCHEDULE_CHANGED") {
        toast.error(error.message || t("recurring.scheduleChanged"));
        void seriesQuote.refetch();
        return;
      }
      toast.error(error.message || "Không thể tạo đơn đặt sân.");
    }
  });

  function clearSelection() {
    clearSlots();
  }

  const highestDemandSlot = useMemo<WeeklyScheduleSlot | null>(() => {
    if (!response) return null;
    let best: WeeklyScheduleSlot | null = null;
    const order = { LOW: 1, MEDIUM: 2, HIGH: 3, VERY_HIGH: 4 } as const;
    for (const day of response.days) {
      for (const slot of day.slots) {
        if (slot.status !== "AVAILABLE") continue;
        if (slot.predictionStatus !== "GENERATED") continue;
        if (!slot.predictionLevel) continue;
        if (!best) { best = slot; continue; }
        if (!best.predictionLevel) { best = slot; continue; }
        if (order[slot.predictionLevel] > order[best.predictionLevel]) best = slot;
      }
    }
    return best;
  }, [response]);

  // ── Derived ─────────────────────────────────────────────────────
  if (!courtId) return <ErrorState message="Không tìm thấy sân." />;
  if (court.isLoading) return <LoadingState />;
  if (court.isError) return <ErrorState message={court.error.message} onRetry={() => court.refetch()} />;
  if (!court.data) return <EmptyState title="Sân không tồn tại." />;

  const c = court.data;
  const openingTime = timeText(c.openingTime) || response?.openingTime || "05:00";
  const closingTime = timeText(c.closingTime) || response?.closingTime || "23:00";
  const firstImage = c.images?.[0]?.imageUrl;

  const summaryPanel = response ? (
    <BookingSummary
      slots={selectedSlots}
      courtName={response.court.name}
      appliedVoucher={appliedVoucher}
      voucherInput={voucherInput}
      onChangeVoucherInput={setVoucherInput}
      onApplyVoucher={() => {
        const code = voucherInput.trim().toUpperCase();
        if (!code) return;
        const found = response?.availableVouchers?.find((v) => v.code.toUpperCase() === code);
        if (found && subtotal < found.minBookingAmount) {
          toast.error(
            language === "en"
              ? `Minimum order amount of ${formatCurrency(found.minBookingAmount)} not reached.`
              : `Chưa đạt giá trị đơn hàng tối thiểu (${formatCurrency(found.minBookingAmount)}).`
          );
          return;
        }
        applyVoucher({ code, discountAmount: 0, minBookingAmount: found?.minBookingAmount });
        toast.success("Đã áp dụng mã giảm giá.");
      }}
      onApplyFromList={(voucher) => {
        if (subtotal < voucher.minBookingAmount) {
          toast.error(
            language === "en"
              ? `Minimum order amount of ${formatCurrency(voucher.minBookingAmount)} not reached.`
              : `Chưa đạt giá trị đơn hàng tối thiểu (${formatCurrency(voucher.minBookingAmount)}).`
          );
          return;
        }
        const { estimatedDiscount } = isVoucherApplicableToSlot(voucher, subtotal);
        applyVoucher({
          id: voucher.id,
          code: voucher.code,
          title: voucher.title,
          description: voucher.description ?? undefined,
          discountAmount: estimatedDiscount,
          minBookingAmount: voucher.minBookingAmount
        });
        setVoucherInput(voucher.code);
        toast.success(
          language === "en"
            ? `Voucher ${voucher.code} applied.`
            : `Đã áp dụng voucher ${voucher.code}.`
        );
      }}
      onRemoveVoucher={() => {
        removeVoucher();
      }}
      onClearSelection={clearSelection}
      onRemoveSlot={removeSlot}
      paymentType={paymentType}
      onChangePaymentType={setPaymentType}
      requiresDeposit={requiresDeposit}
      depositPercent={depositPercent}
      agreedToPolicies={agreedToPolicies}
      onToggleAgreed={setAgreedToPolicies}
      onCheckout={() => checkout.mutate()}
      pending={checkout.isPending}
      language={language}
      availableVouchers={response.availableVouchers}
      highestDemandSlot={highestDemandSlot}
      servicesSubtotal={servicesSubtotal}
      recurring={repeating ? { quote: seriesQuote.data, bookableCount, ready: seriesQuote.isSuccess && !seriesQuote.isFetching } : null}
      recurringPanel={
        <RecurringOccurrences
          repeatWeeks={repeating ? repeatWeeks : null}
          onChangeRepeatWeeks={setRepeatWeeks}
          disabledReason={repeatDisabledReason}
          occurrences={occurrences}
          templateLabels={templateLabels}
          skipDates={skipDates}
          onToggleSkip={toggleSkipDate}
          loading={seriesQuote.isFetching}
          error={seriesQuote.isError ? seriesQuote.error.message : null}
          language={language}
        />
      }
    />
  ) : null;

  return (
    <div className="min-h-screen bg-[#f4f8f6] py-4 sm:py-6 text-slate-950">
      <div className="mx-auto max-w-7xl px-3 sm:px-4">
        <Link
          to={`/courts/${c.id}`}
          className="inline-flex items-center gap-1 text-sm font-bold text-emerald-700 hover:text-emerald-800"
        >
          <ChevronLeft className="h-4 w-4" />
          {language === "en" ? "Court / Detail / Book" : "Sân / Chi tiết sân / Đặt sân"}
        </Link>

        <header className="mt-4 overflow-hidden rounded-2xl border border-emerald-100 bg-white shadow-sm">
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
            <div className="h-24 w-full overflow-hidden rounded-xl bg-slate-100 sm:w-36">
              {firstImage ? (
                <img src={firstImage} alt={c.name} className="h-full w-full object-cover" />
              ) : (
                <div className="grid h-full w-full place-items-center text-slate-400">
                  <MapPin className="h-6 w-6" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-emerald-700">
                {c.category?.name ?? "Sân thể thao"}
              </p>
              <h1 className="mt-1 text-2xl font-black text-slate-950 sm:text-3xl">{c.name}</h1>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
                <MapPin className="h-4 w-4 shrink-0 text-emerald-600" />
                {courtAddress(c) ||
                  (language === "en" ? "No address yet" : "Chưa cập nhật địa chỉ")}
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-amber-700">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  {Number(c.averageRating ?? 0).toFixed(1)} ({c.reviewCount ?? 0})
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
                  <Clock3 className="h-3.5 w-3.5" />
                  {openingTime} - {closingTime}
                </span>
                {c.minPrice && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">
                    <Tag className="h-3.5 w-3.5" />
                    {language === "en" ? "From" : "Từ"} {formatCurrency(c.minPrice)}/
                    {language === "en" ? "h" : "giờ"}
                  </span>
                )}
              </div>
            </div>
          </div>
        </header>

        <div className="mt-6 min-w-0 space-y-6">
          <BookingServiceSelector
            courtId={c.id}
            selectedServices={selectedServices}
            onUpdateQuantity={handleUpdateServiceQuantity}
            onClearServices={() => setSelectedServices(new Map())}
            collapsible
          />

          {surfaces && surfaces.length > 0 && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-2 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-900">
                  <LayoutGrid className="h-4 w-4 text-emerald-600" />
                  Chọn Sân Con:
                </span>
                {surfaces.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSurfaceId(s.id)}
                    className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-black transition ${
                      activeSurfaceId === s.id
                        ? "border-[#02712a] bg-[#02712a] text-white shadow-md"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-emerald-100/60"
                    }`}
                  >
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    {s.name} ({s.code})
                  </button>
                ))}
              </div>
            </div>
          )}

          <WeeklyCalendarSection
            response={response}
            isLoading={schedule.isLoading}
            isError={schedule.isError}
            error={schedule.error as Error | null}
            onRetry={() => schedule.refetch()}
            weekStart={weekStartDate}
            onWeekStartChange={(date) => {
              setWeekStartDate(date);
              ctxSetWeekStart(date);
            }}
            focusedDate={focusedDate}
            onFocusedDateChange={(date) => {
              setFocusedDate(date);
              ctxSetFocusedDate(date);
            }}
            selected={selectedSlots}
            onSelectedChange={() => {
              // Slots are managed via onToggleSlot (global context)
            }}
            onToggleSlot={handleToggleSlot}
            language={language}
            forceDayOnCompact
            rightSlot={
              <div className="space-y-4">
                {summaryPanel}
                {response && (
                  <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <label className="text-xs font-black uppercase tracking-wide text-slate-500">
                      {language === "en" ? "Note for partner" : "Ghi chú cho chủ sân"}
                    </label>
                    <textarea
                      value={note}
                      onChange={(e) => ctxSetNote(e.target.value)}
                      rows={2}
                      placeholder={language === "en" ? "Optional note…" : "Ví dụ: mình đến trước 10 phút…"}
                      className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                    />
                  </section>
                )}
              </div>
            }
          />
        </div>
      </div>

      {checkout.isPending && (
        <div className="pointer-events-none fixed inset-x-3 bottom-6 z-50 mx-auto flex max-w-md items-center justify-center gap-2 rounded-2xl bg-slate-950/95 px-4 py-3 text-sm font-black text-white shadow-lg sm:inset-x-0">
          <Loader2 className="h-4 w-4 animate-spin" />
          {language === "en" ? "Submitting your booking…" : "Đang gửi đặt sân…"}
        </div>
      )}
    </div>
  );
}