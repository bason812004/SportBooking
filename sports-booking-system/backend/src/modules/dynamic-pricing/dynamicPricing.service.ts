import { ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors/AppError.js";
import { calculateDynamicPrice } from "../../shared/utils/businessRules.js";
import { priceBands, priceDayTypes, priceOrThrow, minutesClock, type HolidayDay } from "../../shared/utils/courtPricing.js";
import { timeToDate, timeToMinutes } from "../../shared/utils/time.js";
import { logger } from "../../shared/utils/logger.js";
import { trackEvent } from "../analytics/analytics.service.js";
import { holidayRepository } from "../holidays/holiday.repository.js";
import { liveSyncService } from "../live-sync/liveSync.service.js";
import { announceCourtAvailability } from "../realtime/courtAvailability.js";
import { invalidateWeeklyScheduleCache } from "../weekly-schedule/weeklySchedule.service.js";
import { dynamicPricingRepository } from "./dynamicPricing.repository.js";
import { pricingRuleProblem } from "./dynamicPricing.rules.js";

function dbTime(value: Date | null) {
  return value ? value.toISOString().slice(11, 16) : null;
}

/** Undefined leaves a field as it is, null clears it ("HH:MM" times become the stored time-of-day). */
function timeField(value: string | null | undefined) {
  if (value === undefined) return undefined;
  return value === null ? null : timeToDate(value);
}

function assertRuleShape(rule: Parameters<typeof pricingRuleProblem>[0]) {
  const problem = pricingRuleProblem(rule);
  if (problem) throw new ValidationError(problem);
}

function endMinutesOf(time: string) {
  const mins = timeToMinutes(time);
  return mins === 0 ? 24 * 60 : mins;
}

function overlapsWindow(ruleStart: Date | null, ruleEnd: Date | null, pieceStartMins: number, pieceEndMins: number) {
  if (!ruleStart || !ruleEnd) return true;
  const rs = timeToMinutes(dbTime(ruleStart)!);
  const re = endMinutesOf(dbTime(ruleEnd)!);
  return rs <= pieceStartMins && re >= pieceEndMins;
}

async function partnerProfile(userId: string) {
  const profile = await dynamicPricingRepository.partnerProfile(userId);
  if (!profile) throw new ForbiddenError("Tài khoản đối tác chưa có hồ sơ");
  return profile;
}

type PricingPrefetch = {
  court: NonNullable<Awaited<ReturnType<typeof dynamicPricingRepository.courtWithBasePrices>>>;
  rules: Awaited<ReturnType<typeof dynamicPricingRepository.activeRules>>;
  holidays: HolidayDay[];
};

export const dynamicPricingService = {
  /** Fetches the court's base prices + active rules once — reuse across many `resolveFromPrefetched`
   * calls (e.g. one per week of a recurring booking) instead of re-querying per call. The three reads go out
   * together: each is a round trip to the remote database. */
  async prefetch(courtId: string): Promise<PricingPrefetch> {
    const [court, rules, holidays] = await Promise.all([
      dynamicPricingRepository.courtWithBasePrices(courtId),
      dynamicPricingRepository.activeRules(courtId),
      holidayRepository.all()
    ]);
    if (!court) throw new NotFoundError("Sân không tồn tại hoặc chưa được duyệt");
    return { court, rules, holidays };
  },

  /**
   * Pure price resolution from already-fetched court/rules — no DB I/O, no analytics event. The window is priced
   * piece by piece (see coverWithPrices) and the dynamic rules apply to each piece; the result is per hour, averaged
   * over the window, so callers multiply it by the window's hours as before. Part of the window without a price
   * refuses the whole booking.
   */
  resolveFromPrefetched(prefetched: PricingPrefetch, input: { date: string; startTime: string; endTime: string }) {
    const startMins = timeToMinutes(input.startTime);
    const endMins = endMinutesOf(input.endTime);
    if (startMins >= endMins) throw new ValidationError("Giờ bắt đầu phải nhỏ hơn giờ kết thúc");
    const { court, rules, holidays } = prefetched;
    const bands = priceBands([
      ...court.basePrices.map((row) => ({ ...row, price: row.basePrice })),
      ...court.prices
    ]);
    const basePieces = priceOrThrow(bands, input.date, startMins, endMins, holidays);
    const dayTypes = priceDayTypes(input.date, holidays);
    const dayRules = rules.filter((rule) => !rule.dayType || dayTypes.includes(rule.dayType));

    // Cut each base-price piece at active dynamic-rule boundaries so multi-hour slots (e.g. 17:00-19:00)
    // apply peak rules (e.g. 18:00-21:00) identically to hourly slots on weekly-schedule.
    const ruleBoundaries = new Set<number>();
    for (const rule of dayRules) {
      if (rule.startTime && rule.endTime) {
        ruleBoundaries.add(timeToMinutes(dbTime(rule.startTime)!));
        ruleBoundaries.add(endMinutesOf(dbTime(rule.endTime)!));
      }
    }
    const pieces: Array<{ start: number; end: number; price: number }> = [];
    for (const piece of basePieces) {
      const cuts = [
        piece.start,
        ...[...ruleBoundaries].filter((b) => b > piece.start && b < piece.end).sort((a, b) => a - b),
        piece.end
      ];
      for (let i = 0; i < cuts.length - 1; i++) {
        pieces.push({ start: cuts[i], end: cuts[i + 1], price: piece.price });
      }
    }

    let base = 0;
    let final = 0;
    const adjustments: ReturnType<typeof calculateDynamicPrice>["adjustments"] = [];
    for (const piece of pieces) {
      const hours = (piece.end - piece.start) / 60;
      let finalPrice = piece.price;
      try {
        const result = calculateDynamicPrice({
          basePrice: piece.price,
          rules: dayRules
            .filter((rule) => overlapsWindow(rule.startTime, rule.endTime, piece.start, piece.end))
            .map((rule) => ({
              ruleName: rule.name,
              type: rule.priceAdjustmentType,
              value: Number(rule.priceAdjustmentValue),
              minPrice: rule.minPrice == null ? null : Number(rule.minPrice),
              maxPrice: rule.maxPrice == null ? null : Number(rule.maxPrice)
            }))
        });
        finalPrice = result.finalPrice;
        for (const adjustment of result.adjustments) {
          const same = adjustments.find((item) => item.ruleName === adjustment.ruleName);
          if (same) same.amount += adjustment.amount * hours;
          else adjustments.push({ ...adjustment, amount: adjustment.amount * hours });
        }
      } catch (error) {
        logger.warn("dynamic_price_fallback_base_price", { courtId: court.id, error: error instanceof Error ? error.message : String(error) });
      }
      base += piece.price * hours;
      final += finalPrice * hours;
    }

    const hours = (endMins - startMins) / 60;
    return {
      courtId: court.id,
      basePrice: base / hours,
      adjustments: adjustments.map((item) => ({ ...item, amount: item.amount / hours })),
      dynamicAdjustmentAmount: (final - base) / hours,
      finalPrice: final / hours,
      currency: "VND"
    };
  },

  async calculate(courtId: string, input: { date: string; startTime: string; endTime: string }) {
    const prefetched = await this.prefetch(courtId);
    return this.resolveFromPrefetched(prefetched, input);
  },

  async listRules(userId: string) {
    const profile = await partnerProfile(userId);
    return dynamicPricingRepository.listPartnerRules(profile.id);
  },

  /**
   * Bulk pricing resolution for one court across a whole week. Fetches the
   * court, its base price table, and all active rules exactly once, then
   * computes the per-slot price entirely in memory. Replaces the previous
   * N+1 implementation that called `calculate()` for every slot (which
   * hammered the Supabase pooler and triggered P2024 timeouts).
   */
  async calculateForWeek(input: {
    courtId: string;
    weekStart: string;
    weekEnd: string;
    openMinutes: number;
    closeMinutes: number;
  }) {
    const court = await dynamicPricingRepository.courtWithBasePrices(input.courtId);
    if (!court) throw new NotFoundError("Sân không tồn tại hoặc chưa được duyệt");

    const [activeRules, holidays] = await Promise.all([dynamicPricingRepository.activeRules(input.courtId), holidayRepository.all()]);
    const basePriceRows = court.basePrices ?? [];
    const fallbackPriceRows = court.prices ?? [];

    return {
      courtId: input.courtId,
      partnerId: court.partnerId,
      fallbackBasePrice:
        fallbackPriceRows.length > 0
          ? Math.min(...fallbackPriceRows.map((row) => Number(row.price)))
          : 0,
      rules: activeRules.map((rule) => ({
        id: rule.id,
        name: rule.name,
        ruleType: rule.ruleType,
        dayType: rule.dayType,
        startTime: rule.startTime ? dbTime(rule.startTime) : null,
        endTime: rule.endTime ? dbTime(rule.endTime) : null,
        priceAdjustmentType: rule.priceAdjustmentType,
        priceAdjustmentValue: Number(rule.priceAdjustmentValue),
        minPrice: rule.minPrice == null ? null : Number(rule.minPrice),
        maxPrice: rule.maxPrice == null ? null : Number(rule.maxPrice),
        priority: rule.priority,
        status: rule.status
      })),
      basePrices: basePriceRows.map((row) => ({
        dayType: row.dayType,
        startTime: dbTime(row.startTime)!,
        endTime: dbTime(row.endTime)!,
        basePrice: Number(row.basePrice),
        createdAt: row.createdAt
      })),
      legacyPrices: fallbackPriceRows.map((row) => ({
        dayType: row.dayType,
        startTime: dbTime(row.startTime)!,
        endTime: dbTime(row.endTime)!,
        price: Number(row.price),
        createdAt: row.createdAt
      })),
      holidays
    };
  },

  async getRule(userId: string, id: string) {
    const profile = await partnerProfile(userId);
    const rule = await dynamicPricingRepository.findPartnerRule(id, profile.id);
    if (!rule) throw new NotFoundError("Không tìm thấy quy tắc giá");
    return rule;
  },

  async createRule(userId: string, input: any) {
    const profile = await partnerProfile(userId);
    const court = await dynamicPricingRepository.partnerCourt(input.courtId, profile.id);
    if (!court) throw new ForbiddenError("Chỉ được tạo quy tắc cho sân của bạn");
    assertRuleShape(input);
    const rule = await dynamicPricingRepository.createRule({
      partnerId: profile.id,
      courtId: input.courtId,
      name: input.name,
      description: input.description ?? null,
      ruleType: input.ruleType,
      dayType: input.dayType ?? null,
      startTime: timeField(input.startTime) ?? null,
      endTime: timeField(input.endTime) ?? null,
      priceAdjustmentType: input.priceAdjustmentType,
      priceAdjustmentValue: input.priceAdjustmentValue,
      minPrice: input.minPrice ?? null,
      maxPrice: input.maxPrice ?? null,
      priority: input.priority,
      status: input.status
    });
    invalidateWeeklyScheduleCache(rule.courtId);
    announceCourtAvailability(rule.courtId);
    await liveSyncService.bump(["courts"], { entityId: rule.courtId, action: "DYNAMIC_PRICING_CREATED" });
    return rule;
  },

  async updateRule(userId: string, id: string, input: any) {
    const profile = await partnerProfile(userId);
    const existing = await dynamicPricingRepository.findPartnerRule(id, profile.id);
    if (!existing) throw new NotFoundError("Không tìm thấy quy tắc giá");
    if (input.courtId && !(await dynamicPricingRepository.partnerCourt(input.courtId, profile.id))) {
      throw new ForbiddenError("Chỉ được cập nhật quy tắc cho sân của bạn");
    }
    // The rule as it will be saved, checked as a whole (an update may send only the field that changes).
    const pick = <T>(field: string, saved: T) => (input[field] === undefined ? saved : input[field]);
    assertRuleShape({
      ruleType: pick("ruleType", existing.ruleType),
      startTime: pick("startTime", dbTime(existing.startTime)),
      endTime: pick("endTime", dbTime(existing.endTime)),
      priceAdjustmentType: pick("priceAdjustmentType", existing.priceAdjustmentType),
      priceAdjustmentValue: Number(pick("priceAdjustmentValue", existing.priceAdjustmentValue)),
      minPrice: pick("minPrice", existing.minPrice == null ? null : Number(existing.minPrice)),
      maxPrice: pick("maxPrice", existing.maxPrice == null ? null : Number(existing.maxPrice))
    });
    const rule = await dynamicPricingRepository.updateRule(id, {
      ...input,
      startTime: timeField(input.startTime),
      endTime: timeField(input.endTime)
    });
    invalidateWeeklyScheduleCache(existing.courtId);
    announceCourtAvailability(existing.courtId);
    if (rule.courtId !== existing.courtId) {
      invalidateWeeklyScheduleCache(rule.courtId);
      announceCourtAvailability(rule.courtId);
    }
    await liveSyncService.bump(["courts"], { entityId: rule.courtId, action: "DYNAMIC_PRICING_UPDATED" });
    return rule;
  },

  async deleteRule(userId: string, id: string) {
    const rule = await this.getRule(userId, id);
    const deleted = await dynamicPricingRepository.deleteRule(id);
    invalidateWeeklyScheduleCache(rule.courtId);
    announceCourtAvailability(rule.courtId);
    await liveSyncService.bump(["courts"], { entityId: rule.courtId, action: "DYNAMIC_PRICING_DELETED" });
    return deleted;
  },

  async setStatus(userId: string, id: string, status: "ACTIVE" | "INACTIVE") {
    const rule = await this.getRule(userId, id);
    const updated = await dynamicPricingRepository.updateRule(id, { status });
    invalidateWeeklyScheduleCache(rule.courtId);
    announceCourtAvailability(rule.courtId);
    await liveSyncService.bump(["courts"], { entityId: rule.courtId, action: "DYNAMIC_PRICING_STATUS" });
    return updated;
  }
};
