import { timeToMinutes } from "./time.js";
/** The line a capped result adds so the adjustments still add up to the final price. */
export const PRICE_LIMIT_ADJUSTMENT = "Giới hạn giá";
/**
 * Every rule that applies adds its own amount, a percentage always taken of the base price (two +20% rules make
 * +40%; a negative value is a discount). The limits are applied once, to that total: the price stays at or above the
 * highest minimum and at or below the lowest maximum of the rules that apply. A limit only stops the move the rules
 * make; it never pushes the price the other way (a +20% rule capped at 300k leaves a 350k hour at 350k).
 */
export function calculateDynamicPrice(input) {
    const adjustments = input.rules.map((rule) => ({
        ruleName: rule.ruleName,
        type: rule.type,
        value: rule.value,
        amount: rule.type === "PERCENTAGE" ? Math.round((input.basePrice * rule.value) / 100) : rule.value
    }));
    const raw = input.basePrice + adjustments.reduce((sum, item) => sum + item.amount, 0);
    const floors = input.rules.map((rule) => rule.minPrice).filter((value) => value != null);
    const ceilings = input.rules.map((rule) => rule.maxPrice).filter((value) => value != null);
    let limited = raw;
    if (floors.length)
        limited = Math.max(limited, Math.max(...floors));
    if (ceilings.length)
        limited = Math.min(limited, Math.min(...ceilings));
    limited = raw >= input.basePrice ? Math.max(limited, input.basePrice) : Math.min(limited, input.basePrice);
    const finalPrice = Math.max(0, Math.round(limited));
    if (finalPrice !== Math.round(raw) && adjustments.length) {
        const amount = finalPrice - Math.round(raw);
        adjustments.push({ ruleName: PRICE_LIMIT_ADJUSTMENT, type: "FIXED_AMOUNT", value: amount, amount });
    }
    return {
        basePrice: input.basePrice,
        adjustments,
        dynamicAdjustmentAmount: finalPrice - input.basePrice,
        finalPrice
    };
}
export function calculateVoucherDiscount(input) {
    if (input.subtotal < (input.minBookingAmount ?? 0)) {
        return { discountAmount: 0, finalTotal: input.subtotal };
    }
    const rawDiscount = input.discountType === "PERCENTAGE" ? Math.round((input.subtotal * input.discountValue) / 100) : input.discountValue;
    const cappedDiscount = input.maxDiscountAmount == null ? rawDiscount : Math.min(rawDiscount, input.maxDiscountAmount);
    const discountAmount = Math.max(0, Math.min(input.subtotal, Math.round(cappedDiscount)));
    return {
        discountAmount,
        finalTotal: Math.max(0, Math.round(input.subtotal - discountAmount))
    };
}
export function calculateDemandScore(input) {
    const minHistory = input.minHistory ?? 20;
    if (input.totalHistoricalBookings < minHistory) {
        return {
            status: "INSUFFICIENT_DATA",
            predictedDemandScore: null,
            predictedOccupancyRate: null,
            predictionLevel: null,
            confidenceScore: 0
        };
    }
    const comparable = Math.max(input.averageBookingsPerComparableSlot, 1);
    const relativeDemand = Math.min(input.matchingSlotBookings / comparable, 2);
    const weekendBoost = input.isWeekend ? 12 : 0;
    const peakBoost = input.isPeakHour ? 18 : 0;
    const cancellationPenalty = Math.min(input.cancellationCount ?? 0, 10);
    const predictedDemandScore = Math.max(0, Math.min(100, Math.round(relativeDemand * 35 + weekendBoost + peakBoost - cancellationPenalty)));
    const predictedOccupancyRate = Math.max(0, Math.min(1, Number((predictedDemandScore / 100).toFixed(2))));
    const predictionLevel = predictedDemandScore >= 80 ? "VERY_HIGH" : predictedDemandScore >= 60 ? "HIGH" : predictedDemandScore >= 35 ? "MEDIUM" : "LOW";
    return {
        status: "GENERATED",
        predictedDemandScore,
        predictedOccupancyRate,
        predictionLevel,
        confidenceScore: Number(Math.min(0.95, 0.45 + input.totalHistoricalBookings / 200).toFixed(2))
    };
}
export function predictCourtDemand(input) {
    return calculateDemandScore(input);
}
export function calculateOccupancyRate(input) {
    if (input.totalSlots <= 0)
        return 0;
    return Number(Math.min(1, Math.max(0, input.bookedSlots / input.totalSlots)).toFixed(4));
}
export function calculateRevenueLift(input) {
    if (input.fixedRevenue <= 0)
        return input.dynamicRevenue > 0 ? 1 : 0;
    return Number(((input.dynamicRevenue - input.fixedRevenue) / input.fixedRevenue).toFixed(4));
}
export function checkBookingOverlap(input) {
    const start = timeToMinutes(input.startTime);
    const end = timeToMinutes(input.endTime);
    return input.existing.some((booking) => start < timeToMinutes(booking.endTime) && end > timeToMinutes(booking.startTime));
}
export function calculateBookingPrice(input) {
    const courtTotal = (input.basePrice + (input.dynamicAdjustmentAmount ?? 0)) * input.hours;
    const subtotal = Math.max(0, Math.round(courtTotal + (input.serviceTotal ?? 0)));
    const totalPrice = Math.max(0, Math.round(subtotal - (input.voucherDiscountAmount ?? 0)));
    return {
        basePrice: Math.round(input.basePrice * input.hours),
        dynamicAdjustmentAmount: Math.round((input.dynamicAdjustmentAmount ?? 0) * input.hours),
        subtotal,
        voucherDiscountAmount: Math.min(subtotal, Math.max(0, input.voucherDiscountAmount ?? 0)),
        totalPrice
    };
}
export function canCancelBooking(input) {
    const now = input.now ?? new Date();
    return (input.startsAt.getTime() - now.getTime()) / (60 * 60 * 1000) >= input.minimumHoursBeforeStart;
}
export function canCreateReview(input) {
    return input.bookingStatus === "COMPLETED" && !input.existingReviewForBooking;
}
export function isTournamentRegistrationAllowed(input) {
    const now = input.now ?? new Date();
    if (input.alreadyRegistered)
        return { allowed: false, reason: "ALREADY_REGISTERED" };
    if (!["OPEN", "APPROVED"].includes(input.status))
        return { allowed: false, reason: "NOT_OPEN" };
    if (now > input.registrationDeadline)
        return { allowed: false, reason: "DEADLINE_PASSED" };
    if (input.currentParticipants >= input.maxParticipants)
        return { allowed: false, reason: "FULL" };
    return { allowed: true, reason: null };
}
