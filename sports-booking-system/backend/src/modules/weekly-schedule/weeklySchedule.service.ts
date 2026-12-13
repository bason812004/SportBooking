import { Prisma } from "@prisma/client";
import { NotFoundError } from "../../shared/errors/AppError.js";
import { calculateDynamicPrice, PRICE_LIMIT_ADJUSTMENT } from "../../shared/utils/businessRules.js";
import { coverWithPrices, priceBands, priceDayTypes } from "../../shared/utils/courtPricing.js";
import { timeToMinutes, vietnamNow } from "../../shared/utils/time.js";
import { prisma } from "../../config/db.js";
import {
  WEEKLY_DEFAULT_CLOSE,
  WEEKLY_DEFAULT_OPEN,
  WEEKLY_SLOT_MINUTES,
  type InternalWeeklySlot,
  type WeeklyBookingEntry,
  type WeeklyDay,
  type WeeklyDynamicPriceEntry,
  type WeeklyMaintenanceEntry,
  type WeeklyScheduleResponse,
  type WeeklySlotRow,
  type WeeklyVoucherEntry
} from "./weeklySchedule.types.js";
import {
  startOfWeek,
  weeklyScheduleRepository
} from "./weeklySchedule.repository.js";
import { voucherRepository, type VoucherRow } from "../vouchers/voucher.repository.js";
import { voucherService } from "../vouchers/voucher.service.js";
import { evaluateVoucherEligibility } from "../vouchers/voucher.eligibility.js";
import { resolveSlotDemand, type DemandHistoryBundle } from "../demand-prediction/demandPrediction.features.js";
import { MemoryTtlCache } from "../../shared/utils/memoryCache.js";

// ---------------------------------------------------------------------------
// Short-lived response cache with in-flight request coalescing.
//
// Collapses concurrent duplicate `(court, week, surface)` queries into a single
// Supabase round-trip and keeps responses warm for 30 seconds until invalidated.
// ---------------------------------------------------------------------------
const scheduleCache = new MemoryTtlCache<WeeklyScheduleResponse>(250);
const RESPONSE_TTL_MS = 30_000;

function cacheKey(courtId: string, weekStart: string, surfaceId?: string) {
  return `${courtId}__${weekStart}__${surfaceId || "ALL"}`;
}

export function invalidateWeeklyScheduleCache(courtId?: string, weekStart?: string) {
  if (courtId && weekStart) {
    scheduleCache.invalidatePrefix(`${courtId}__${weekStart}__`);
  } else if (courtId) {
    scheduleCache.invalidatePrefix(`${courtId}__`);
  } else {
    scheduleCache.clear();
  }
}


/**
 * Batch-fetch all pending booking payments in ONE query instead of N queries
 * (one per pending booking/booking-slot).  Result is keyed by bookingId.
 */
async function fetchPendingPayments(bookingIds: string[]): Promise<Map<string, { expiresAt: Date | null; status: string }[]>> {
  if (bookingIds.length === 0) return new Map();
  const rows = await prisma.payment.findMany({
    where: {
      bookingId: { in: bookingIds },
      status: { in: ["PENDING", "UNPAID"] }
    },
    select: { bookingId: true, expiresAt: true, status: true }
  });
  const map = new Map<string, { expiresAt: Date | null; status: string }[]>();
  for (const row of rows) {
    const list = map.get(row.bookingId) ?? [];
    list.push({ expiresAt: row.expiresAt, status: row.status });
    map.set(row.bookingId, list);
  }
  return map;
}

/**
 * Check if a booking blocks the slot on the calendar.
 * CONFIRMED and COMPLETED bookings ALWAYS block.
 * PENDING or PENDING_PAYMENT bookings block as long as their payment is active / not expired.
 */
function hasActivePayment(
  bookingId: string,
  bookingStatus: string,
  paymentMap: Map<string, { expiresAt: Date | null; status: string }[]>
): boolean {
  if (
    bookingStatus === "CONFIRMED" ||
    bookingStatus === "DEPOSIT_PAID" ||
    bookingStatus === "IN_PROGRESS" ||
    bookingStatus === "CHECKOUT_PENDING" ||
    bookingStatus === "COMPLETED"
  ) {
    return true;
  }
  if (bookingStatus === "PENDING" || bookingStatus === "PENDING_PAYMENT") {
    const payments = paymentMap.get(bookingId);
    if (!payments || payments.length === 0) {
      return true;
    }
    const activePayment = payments.find((p) => p.status === "PENDING" || p.status === "UNPAID");
    if (!activePayment) {
      return true;
    }
    return !activePayment.expiresAt || activePayment.expiresAt.getTime() > Date.now();
  }
  return false;
}

function toIsoTime(value: Date | string | null | undefined): string {
  if (!value) return "";
  if (typeof value === "string") {
    if (value.includes("T")) return value.slice(11, 16);
    return value.length >= 5 ? value.slice(0, 5) : value;
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    return value.toISOString().slice(11, 16);
  }
  return "";
}

function toIsoDate(value: Date | string | null | undefined): string {
  if (!value) return "";
  if (typeof value === "string") return value.length >= 10 ? value.slice(0, 10) : value;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    return value.toISOString().slice(0, 10);
  }
  return "";
}

function addDays(date: string, days: number) {
  const dt = new Date(`${date}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function weekdayOf(date: string) {
  const [y, m, d] = date.split("-").map((n) => Number(n));
  const dt = new Date(Date.UTC(y, m - 1, d, 0, 0, 0));
  const wd = dt.getUTCDay(); // 0=Sun..6=Sat
  return wd === 0 ? 7 : wd; // ISO weekday: Mon=1..Sun=7
}

function overlaps(start: string, end: string, otherStart: string, otherEnd: string) {
  return start < otherEnd && end > otherStart;
}

/**
 * The hour's price by the same rule bookings are charged with (see coverWithPrices): the narrowest band covering
 * each piece, holiday bands first on a holiday, then the dynamic rules. Null when part of the hour has no price:
 * such an hour cannot be booked.
 */
function dynamicPriceForHour(
  bundle: WeekPricingBundle,
  date: string,
  startTime: string,
  endTime: string
) {
  const bands = priceBands([
    ...(bundle?.basePrices ?? []).map((row) => ({ ...row, price: row.basePrice })),
    ...(bundle?.legacyPrices ?? [])
  ]);
  const holidays = bundle?.holidays ?? [];
  const { pieces, missing } = coverWithPrices(bands, date, timeToMinutes(startTime), timeToMinutes(endTime), holidays);
  if (missing.length || !pieces.length) return null;
  const dayTypes = priceDayTypes(date, holidays);

  let basePrice = 0;
  let finalPrice = 0;
  const adjustments: Array<{ ruleName: string; type: "PERCENTAGE" | "FIXED_AMOUNT"; value: number; amount: number }> = [];
  for (const piece of pieces) {
    const share = (piece.end - piece.start) / (timeToMinutes(endTime) - timeToMinutes(startTime));
    const result = calculateDynamicPrice({
      basePrice: piece.price,
      rules: (bundle?.rules ?? [])
        .filter((rule) => {
          if (rule.dayType && !dayTypes.includes(rule.dayType)) return false;
          if (rule.startTime && rule.endTime) {
            const ruleEndMins = timeToMinutes(rule.endTime) || 24 * 60;
            return timeToMinutes(rule.startTime) <= piece.start && ruleEndMins >= piece.end;
          }
          return true;
        })
        .map((rule) => ({
          ruleName: rule.name,
          type: rule.priceAdjustmentType,
          value: rule.priceAdjustmentValue,
          minPrice: rule.minPrice,
          maxPrice: rule.maxPrice
        }))
    });
    basePrice += piece.price * share;
    finalPrice += result.finalPrice * share;
    for (const adjustment of result.adjustments) {
      const same = adjustments.find((item) => item.ruleName === adjustment.ruleName);
      if (same) same.amount += adjustment.amount * share;
      else adjustments.push({ ...adjustment, amount: adjustment.amount * share });
    }
  }

  return {
    basePrice,
    finalPrice,
    adjustmentsAmount: finalPrice - basePrice,
    adjustments,
    // The limit line keeps the amounts adding up; it is not a rule the customer should see listed.
    ruleNames: adjustments.map((a) => a.ruleName).filter((name) => name && name !== PRICE_LIMIT_ADJUSTMENT)
  };
}

type WeekPricingBundle = Awaited<
  ReturnType<typeof import("../dynamic-pricing/dynamicPricing.service.js").dynamicPricingService.calculateForWeek>
>;

function predictHour(
  bundle: DemandHistoryBundle,
  date: string,
  startTime: string,
  endTime: string
) {
  const { result, modelVersion } = resolveSlotDemand(bundle, date, startTime, endTime);

  return {
    predictedOccupancyRate: result.predictedOccupancyRate ?? null,
    predictionLevel: result.predictionLevel ?? null,
    predictionStatus: result.status,
    confidenceScore: result.status === "INSUFFICIENT_DATA" ? null : result.confidenceScore,
    predictionModel: result.status === "GENERATED" ? modelVersion : null
  };
}

function projectSlot(slot: InternalWeeklySlot): WeeklySlotRow {
  return {
    date: slot.date,
    startTime: slot.startTime,
    endTime: slot.endTime,
    courtSurfaceId: (slot as any).courtSurfaceId ?? null,
    courtSurfaceName: (slot as any).courtSurfaceName ?? null,
    status: slot.status,
    basePrice: slot.basePrice,
    finalPrice: slot.finalPrice,
    dynamicAdjustmentAmount: slot.dynamicAdjustmentAmount,
    adjustments: slot.adjustments,
    ruleNames: slot.ruleNames,
    predictionLevel: slot.predictionLevel,
    predictionStatus: slot.predictionStatus,
    predictedOccupancyRate: slot.predictedOccupancyRate,
    predictionModel: slot.predictionModel ?? null,
    blockReason: slot.blockReason,
    bookingCode: slot.bookingCode
  };
}

async function loadPricingBundle(
  courtId: string,
  court: { openingTime?: Date | null; closingTime?: Date | null; minPrice?: number },
  weekStart: string,
  weekEnd: string,
  openMins: number,
  closeMins: number
): Promise<WeekPricingBundle> {
  try {
    const { dynamicPricingService } = await import("../dynamic-pricing/dynamicPricing.service.js");
    const bundle = await dynamicPricingService.calculateForWeek({
      courtId,
      weekStart,
      weekEnd,
      openMinutes: openMins,
      closeMinutes: closeMins
    });
    if (bundle) return bundle;
  } catch (error) {
    if (process.env.NODE_ENV !== "production") {
      // eslint-disable-next-line no-console
      console.warn("[weekly-schedule] pricing bundle failed, using fallback", courtId, error);
    }
  }
  // Minimal fallback so the rest of the page still renders.
  return {
    courtId,
    partnerId: "",
    fallbackBasePrice: Number(court.minPrice ?? 0),
    rules: [],
    basePrices: [],
    legacyPrices: [],
    holidays: []
  } as WeekPricingBundle;
}

async function loadDemandBundle(
  courtId: string,
  weekStart: string,
  weekEnd: string,
  slots: Array<{ date: string; startTime: string }>
): Promise<DemandHistoryBundle> {
  try {
    const { demandPredictionService } = await import("../demand-prediction/demandPrediction.service.js");
    const bundle = await demandPredictionService.predictForWeek({ courtId, weekStart, weekEnd, slots });
    if (bundle) return bundle;
  } catch (error) {
    if (process.env.NODE_ENV !== "production") {
      // eslint-disable-next-line no-console
      console.warn("[weekly-schedule] demand bundle failed, using fallback", courtId, error);
    }
  }
  return {
    totalHistoricalBookings: 0,
    cancellationCount: 0,
    averageBookingsPerComparableSlot: 0,
    matchingCountsByWindow: {},
    mlPredictions: {}
  };
}

function buildVoucherEntry(row: VoucherRow): WeeklyVoucherEntry {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    discountType: row.discountType,
    discountValue: Number(row.discountValue),
    maxDiscountAmount: row.maxDiscountAmount ? Number(row.maxDiscountAmount) : null,
    minBookingAmount: Number(row.minBookingAmount),
    endDate: toIsoDate(row.endDate),
    usedCount: Number(row.usedCount),
    usageLimit: row.usageLimit,
    startDate: toIsoDate(row.startDate),
    applicableDays: row.applicableDays ?? null,
    startTime: row.startTime ?? null,
    endTime: row.endTime ?? null,
    holidayOnly: Boolean(row.holidayOnly),
    holidayDates: row.holidayDates ?? null,
    applicableStartDate: row.applicableStartDate ? toIsoDate(row.applicableStartDate) : null,
    applicableEndDate: row.applicableEndDate ? toIsoDate(row.applicableEndDate) : null,
    partnerName: row.partner?.businessName ?? null
  };
}

export const weeklyScheduleService = {
  async build(courtId: string, weekStart?: string, surfaceId?: string, versionTag?: string) {
    const baseDate = weekStart ?? vietnamNow().date;
    const monday = startOfWeek(baseDate);
    const key = versionTag ? `${cacheKey(courtId, monday, surfaceId)}__v=${versionTag}` : cacheKey(courtId, monday, surfaceId);

    return scheduleCache.getOrSet(key, RESPONSE_TTL_MS, async () => {
      const court = await weeklyScheduleRepository.court(courtId);
      if (!court) throw new NotFoundError("Sân không tồn tại hoặc chưa được duyệt");
      const sunday = addDays(monday, 6);
      const slotShape = weeklyScheduleRepository.buildSlots(court, monday, sunday);

      const currentSurfaceId = surfaceId || (court.surfaces?.[0]?.id ?? null);
      const currentSurfaceName = court.surfaces?.find((s: any) => s.id === currentSurfaceId)?.name || court.name;

      for (const slot of slotShape.slots) {
        (slot as any).courtSurfaceId = currentSurfaceId;
        (slot as any).courtSurfaceName = currentSurfaceName;
      }

      const querySurfaceId = currentSurfaceId ?? undefined;
      const [blocks, bookings, bookingSlots, pricingBundle, demandBundle, activeVouchers] = await Promise.all([
        weeklyScheduleRepository.availabilityBlocks(courtId, monday, sunday, querySurfaceId),
        weeklyScheduleRepository.bookings(courtId, monday, sunday, querySurfaceId),
        weeklyScheduleRepository.bookingSlots(courtId, monday, sunday, querySurfaceId),
        loadPricingBundle(courtId, court, monday, sunday, slotShape.openMins, slotShape.closeMins),
        loadDemandBundle(courtId, monday, sunday, slotShape.slots),
        voucherService.list(versionTag).catch(() => voucherRepository.listActive().catch(() => [] as VoucherRow[]))
      ]);

      // Seed payment map from payments already loaded with bookings, then only fetch missing slot-booking payments.
      const paymentMap = new Map<string, { expiresAt: Date | null; status: string }[]>();
      for (const b of bookings) {
        if (!b || (b.bookingStatus !== "PENDING" && b.bookingStatus !== "PENDING_PAYMENT")) continue;
        const rawPayments = (b as { payments?: Array<{ expiresAt: Date | null; status: string }> }).payments;
        if (Array.isArray(rawPayments)) {
          paymentMap.set(
            b.id,
            rawPayments.filter((p) => p.status === "PENDING" || p.status === "UNPAID")
          );
        }
      }
      const missingPendingIds = [
        ...bookings
          .filter((b) => b && (b.bookingStatus === "PENDING" || b.bookingStatus === "PENDING_PAYMENT") && !paymentMap.has(b.id))
          .map((b) => b.id),
        ...bookingSlots
          .filter((bs) => bs?.booking && (bs.booking.bookingStatus === "PENDING" || bs.booking.bookingStatus === "PENDING_PAYMENT") && !paymentMap.has(bs.bookingId))
          .map((bs) => bs.bookingId)
      ].filter((id): id is string => Boolean(id));
      if (missingPendingIds.length > 0) {
        const fetched = await fetchPendingPayments([...new Set(missingPendingIds)]);
        for (const [id, list] of fetched) paymentMap.set(id, list);
      }

    function applyToMatchingSlots(
      dateKey: string,
      startKey: string,
      endKey: string,
      mutator: (slot: InternalWeeklySlot) => void
    ) {
      for (const s of slotShape.slots) {
        if (s.date !== dateKey) continue;
        if (overlaps(s.startTime, s.endTime, startKey, endKey)) {
          mutator(s);
        }
      }
    }

    const bookingIdsWithSlots = new Set(bookingSlots.map((bs) => bs?.bookingId).filter(Boolean));

    // 1. Legacy whole-period bookings (only those without granular booking_slots; never clobber an already BOOKED slot).
    for (const booking of bookings) {
      if (bookingIdsWithSlots.has(booking.id)) continue;
      const dateKey = toIsoDate(booking.bookingDate);
      const startKey = toIsoTime(booking.startTime);
      const endKey = toIsoTime(booking.endTime);
      if (!startKey || !endKey) continue;
      const blocksSlot = hasActivePayment(booking.id, booking.bookingStatus, paymentMap);
      if (!blocksSlot) continue;
      applyToMatchingSlots(dateKey, startKey, endKey, (slot) => {
        slot.status = "BOOKED";
        slot.bookingId = booking.id;
        slot.bookingCode = booking.bookingCode ?? null;
        slot.bookingStatus = booking.bookingStatus;
      });
    }

    // 2. Granular booking slots.
    for (const bs of bookingSlots) {
      if (!bs || !bs.booking) continue;
      const dateKey = toIsoDate(bs.bookingDate);
      const startKey = toIsoTime(bs.startTime);
      const endKey = toIsoTime(bs.endTime);
      if (!startKey || !endKey) continue;
      const blocksSlot = hasActivePayment(bs.bookingId, bs.booking.bookingStatus, paymentMap);
      applyToMatchingSlots(dateKey, startKey, endKey, (slot) => {
        if (blocksSlot) {
          slot.status = "BOOKED";
          slot.bookingId = bs.bookingId;
          slot.bookingCode = null;
          slot.bookingStatus = bs.booking.bookingStatus;
        } else if (slot.status === "AVAILABLE") {
          // Leave price/demand intact.
        }
      });
    }

    // 3. Availability blocks override everything except OUTSIDE_HOURS.
    for (const block of blocks) {
      const dateKey = toIsoDate(block.blockDate);
      const startKey = toIsoTime(block.startTime);
      const endKey = toIsoTime(block.endTime);
      if (!startKey || !endKey) continue;
      const isMaintenance = (block.reason ?? "").toLowerCase().includes("maintenance");
      const status: InternalWeeklySlot["status"] = isMaintenance ? "MAINTENANCE" : "BLOCKED";
      applyToMatchingSlots(dateKey, startKey, endKey, (slot) => {
        if (slot.status !== "OUTSIDE_HOURS") {
          slot.status = status;
          slot.blockReason = block.reason ?? null;
        }
      });
    }

    // 4. Dynamic price + demand prediction for AVAILABLE slots (in-memory,
    //    uses the bundles fetched once above instead of one round-trip per
    //    slot — this is the change that keeps the Supabase pooler alive).
    for (const slot of slotShape.slots) {
      if (slot.status !== "AVAILABLE") continue;
      const price = dynamicPriceForHour(pricingBundle, slot.date, slot.startTime, slot.endTime);
      if (!price) {
        // No price for this hour: it is not for sale (the booking quote would refuse it too).
        slot.status = "BLOCKED";
        slot.blockReason = "Chưa có bảng giá";
        continue;
      }
      const demand = predictHour(demandBundle, slot.date, slot.startTime, slot.endTime);
      slot.basePrice = price.basePrice;
      slot.finalPrice = price.finalPrice;
      slot.dynamicAdjustmentAmount = price.adjustmentsAmount;
      slot.adjustments = price.adjustments;
      slot.ruleNames = price.ruleNames;
      slot.predictedOccupancyRate = demand.predictedOccupancyRate;
      slot.predictionLevel = demand.predictionLevel as
        | "LOW"
        | "MEDIUM"
        | "HIGH"
        | "VERY_HIGH"
        | null;
      slot.predictionStatus = demand.predictionStatus as
        | "INSUFFICIENT_DATA"
        | "GENERATED"
        | "FAILED";
      slot.confidenceScore = demand.confidenceScore;
      slot.predictionModel = demand.predictionModel;
    }

    // 5. Hide past dates and the hours of today that have already started (Vietnam time),
    //    matching the rule booking quote/checkout enforces.
    const now = vietnamNow();
    for (const slot of slotShape.slots) {
      if (slot.date < now.date || (slot.date === now.date && slot.startTime <= now.time)) slot.status = "OUTSIDE_HOURS";
    }

    // Build per-day buckets.
    const dayMap = new Map<string, InternalWeeklySlot[]>();
    for (const slot of slotShape.slots) {
      const bucket = dayMap.get(slot.date) ?? [];
      bucket.push(slot);
      dayMap.set(slot.date, bucket);
    }
    const days: WeeklyDay[] = Array.from(dayMap.entries()).map(([date, slots]) => ({
      date,
      weekday: weekdayOf(date),
      slots: slots.map(projectSlot)
    }));

    // Build flat maintenance list (from blocks) and sort by date/time.
    const maintenance: WeeklyMaintenanceEntry[] = blocks
      .map((b) => ({
        id: b.id,
        date: toIsoDate(b.blockDate),
        startTime: toIsoTime(b.startTime),
        endTime: toIsoTime(b.endTime),
        reason: b.reason ?? null,
        isMaintenance: (b.reason ?? "").toLowerCase().includes("maintenance")
      }))
      .sort((a, b) => (a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date)));

    // Build flat dynamicPricing list (only slots a rule moves, up or down).
    const dynamicPricing: WeeklyDynamicPriceEntry[] = slotShape.slots
      .filter((s) => s.dynamicAdjustmentAmount !== 0)
      .map((s) => ({
        date: s.date,
        startTime: s.startTime,
        endTime: s.endTime,
        basePrice: s.basePrice,
        finalPrice: s.finalPrice,
        dynamicAdjustmentAmount: s.dynamicAdjustmentAmount,
        adjustments: s.adjustments,
        ruleNames: s.ruleNames
      }))
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.startTime.localeCompare(b.startTime);
      });

    // Build flat booking list (only those that currently block).
    const bookingEntries: WeeklyBookingEntry[] = bookings
      .filter((b) => hasActivePayment(b.id, b.bookingStatus, paymentMap))
      .map((b) => ({
        id: b.id,
        bookingCode: b.bookingCode,
        date: toIsoDate(b.bookingDate),
        startTime: toIsoTime(b.startTime),
        endTime: toIsoTime(b.endTime),
        bookingStatus: b.bookingStatus,
        userFullName: null
      }));

      // Resolve active vouchers for the week, filtered by court eligibility.
      const availableVouchers: WeeklyVoucherEntry[] = [];
      try {
        const rows = activeVouchers as VoucherRow[];
        const candidateDays = days;
        for (const row of rows) {
          // Court-restricted voucher not for this court -> skip; a partner's voucher only shows on that partner's courts.
          const voucherCourtId = row.courtId ?? row.court?.id ?? null;
          if (voucherCourtId && voucherCourtId !== courtId) continue;
          const voucherPartnerId = (row as { partnerId?: string | null }).partnerId ?? row.partner?.id ?? null;
          if (voucherPartnerId && voucherPartnerId !== court.partnerId) continue;

          let applicableSomewhere = false;
          let bestSlot: WeeklySlotRow | null = null;
          for (const day of candidateDays) {
            for (const slot of day.slots) {
              if (slot.status !== "AVAILABLE") continue;
              const result = evaluateVoucherEligibility(row, {
                bookingDate: slot.date,
                startTime: slot.startTime,
                endTime: slot.endTime,
                courtId,
                subtotal: slot.finalPrice
              });
              if (result.eligible) {
                applicableSomewhere = true;
                if (!bestSlot) bestSlot = slot;
                break;
              }
            }
            if (bestSlot) break;
          }
          if (applicableSomewhere || !row.applicableDays) {
            availableVouchers.push(buildVoucherEntry(row));
          }
        }
        availableVouchers.sort((a, b) => a.endDate.localeCompare(b.endDate));
      } catch {
        // If the vouchers module fails to load we still return schedule.
      }

      const response: WeeklyScheduleResponse = {
        court: {
          id: court.id,
          name: court.name,
          address: court.address ?? null,
          district: court.district ?? null,
          city: court.city ?? null,
          openingTime: court.openingTime ? toIsoTime(court.openingTime) : WEEKLY_DEFAULT_OPEN,
          closingTime: court.closingTime ? toIsoTime(court.closingTime) : WEEKLY_DEFAULT_CLOSE,
          minPrice: Number(court.minPrice ?? 0),
          imageUrl: court.images?.[0]?.imageUrl ?? null,
          category: court.category?.name ?? null
        },
        weekStart: monday,
        weekEnd: sunday,
        slotMinutes: WEEKLY_SLOT_MINUTES,
        openingTime: court.openingTime ? toIsoTime(court.openingTime) : WEEKLY_DEFAULT_OPEN,
        closingTime: court.closingTime ? toIsoTime(court.closingTime) : WEEKLY_DEFAULT_CLOSE,
        days,
        dynamicPricing,
        bookings: bookingEntries,
        maintenance,
        availableVouchers
      };

      return response;
    });
  }
};