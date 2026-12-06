import { BookingStatus } from "@prisma/client";
import { env } from "../../config/env.js";
import { prisma } from "../../config/db.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors/AppError.js";
import { paginationMeta } from "../../shared/utils/response.js";
import { bookingStartsAt, parseLimit, parsePage, timeToDate, timeToMinutes, toDbDate } from "../../shared/utils/time.js";
import { courtRepository } from "../courts/court.repository.js";
import { paymentProvider } from "../payments/providers/index.js";
import { bookingRepository } from "./booking.repository.js";
import { canCreateBookingCheckout, customerCancelRefund, customerCancelRefundAdminEvent, findStartedSlot } from "./booking.calculations.js";
import { assertRepeatTemplate, expandWeeklyDays, seriesTemplateOf, splitAgreedOccurrences } from "./booking.recurrence.js";
import { enqueueAdminEvent } from "../notifications/notificationOutbox.repository.js";
import { dynamicPricingService } from "../dynamic-pricing/dynamicPricing.service.js";
import { realtimeService } from "../realtime/realtime.service.js";
import { realtimeEvents } from "../realtime/realtime.events.js";
import { announceCourtAvailability } from "../realtime/courtAvailability.js";
import { invalidateWeeklyScheduleCache } from "../weekly-schedule/weeklySchedule.service.js";
import { cashierService } from "../cashier/cashier.service.js";
import { cashierRepository } from "../cashier/cashier.repository.js";
import { checkoutRepository } from "../checkout/checkout.repository.js";
function bookingCode() {
    const stamp = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
    return `BK${stamp}${Math.floor(Math.random() * 900 + 100)}`;
}
function assertSlotsNotStarted(slots) {
    const started = findStartedSlot(slots);
    if (!started)
        return;
    const [year, month, day] = started.date.slice(0, 10).split("-");
    throw new ValidationError(`Khung giờ ${started.startTime.slice(0, 5)} ngày ${day}/${month}/${year} đã qua, vui lòng chọn khung giờ khác`);
}
function notifyCourtAvailabilityUpdated(courtId) {
    invalidateWeeklyScheduleCache(courtId);
    announceCourtAvailability(courtId);
    realtimeService.toCourt(courtId, "inventory:updated", { courtId });
    realtimeService.toPublic("inventory:updated", { courtId });
}
import { calculateBookingPrice } from "../pricing/bookingPricing.service.js";
import { notifyStockAlerts } from "../inventory/inventory.alerts.js";
import { holidayRepository } from "../holidays/holiday.repository.js";
import { piecesTotal, priceBands, priceOrThrow } from "../../shared/utils/courtPricing.js";
/**
 * Runs a booking write whose services take stock, then tells each partner which products it took to their reorder
 * level or out (only once the booking has committed; a failed booking tells no one).
 */
async function withStockAlerts(run) {
    const alerts = [];
    const result = await run(alerts);
    void notifyStockAlerts(alerts);
    return result;
}
/**
 * Every occurrence of a customer's weekly series with whether it can be booked: a slot overlapping a booking or a
 * rest/maintenance block takes its whole day out, and so does an hour without a price (it cannot be sold). Slots
 * without a sub-court get the court's first one, as pricing and checkout do, so this matches the checkout's check.
 */
async function planRecurring(input) {
    assertRepeatTemplate(input.days);
    const defaultSurfaceId = await bookingRepository.defaultSurfaceId(input.courtId);
    const templateDays = input.days.map((day) => ({
        bookingDate: day.bookingDate.slice(0, 10),
        slots: day.slots.map((slot) => ({
            startTime: slot.startTime.slice(0, 5),
            endTime: slot.endTime.slice(0, 5),
            courtSurfaceId: slot.courtSurfaceId || defaultSurfaceId || undefined
        }))
    }));
    const occurrences = expandWeeklyDays(templateDays, input.repeatWeeks);
    const flatSlots = occurrences.flatMap((occurrence, occurrenceIndex) => occurrence.slots.map((slot) => ({ ...slot, occurrenceIndex })));
    const [problems, pricing] = await Promise.all([
        bookingRepository.slotProblems(prisma, input.courtId, flatSlots),
        dynamicPricingService.prefetch(input.courtId)
    ]);
    const statuses = occurrences.map(() => "AVAILABLE");
    flatSlots.forEach((slot, index) => {
        const problem = problems[index];
        if (problem && statuses[slot.occurrenceIndex] === "AVAILABLE")
            statuses[slot.occurrenceIndex] = problem;
    });
    occurrences.forEach((occurrence, index) => {
        if (statuses[index] !== "AVAILABLE")
            return;
        const priced = occurrence.slots.every((slot) => {
            try {
                dynamicPricingService.resolveFromPrefetched(pricing, { date: occurrence.bookingDate, startTime: slot.startTime, endTime: slot.endTime });
                return true;
            }
            catch (error) {
                if (error instanceof ValidationError)
                    return false;
                throw error;
            }
        });
        if (!priced)
            statuses[index] = "NO_PRICE";
    });
    return { templateDays, occurrences: occurrences.map((occurrence, index) => ({ ...occurrence, status: statuses[index] })) };
}
function recurrenceSummary(weeks, occurrences, skipDates = []) {
    const skip = new Set(skipDates.map((date) => date.slice(0, 10)));
    return {
        weeks,
        occurrences: occurrences.map(({ bookingDate, week, templateIndex, status }) => ({
            bookingDate,
            week,
            templateIndex,
            status,
            skipped: skip.has(bookingDate)
        }))
    };
}
const OPEN_SERIES_STATUSES = [BookingStatus.PENDING, BookingStatus.PENDING_PAYMENT, BookingStatus.CONFIRMED, BookingStatus.DEPOSIT_PAID];
const CANCEL_NOTICE_MS = 2 * 60 * 60 * 1000;
/**
 * A series still waiting for its QR is not cancelled piecemeal: the QR amount would not go down, so the customer
 * would pay for the cancelled occurrence and wait for an admin refund of it (payment.repository.applyWebhook keeps
 * it cancelled). They pay first, or let the QR expire and the whole series is cancelled.
 */
function assertSeriesNotAwaitingPayment(bookings) {
    if (bookings.some((booking) => booking.bookingStatus === BookingStatus.PENDING_PAYMENT)) {
        throw new ValidationError("Lịch lặp đang chờ thanh toán. Hãy thanh toán xong, hoặc để mã QR hết hạn thì các buổi sẽ tự huỷ.");
    }
}
function announceSettlement(settlement) {
    if (!settlement)
        return;
    realtimeService.toPartner(settlement.partnerId, realtimeEvents.settlementUpdated, settlement);
    realtimeService.toAdmin(realtimeEvents.settlementUpdated, settlement);
    realtimeService.toPartner(settlement.partnerId, realtimeEvents.walletUpdated, { partnerId: settlement.partnerId });
    realtimeService.toAdmin(realtimeEvents.walletUpdated, { partnerId: settlement.partnerId });
}
/**
 * The customer cancels their own bookings (one, or occurrences of their weekly series), all in one transaction, by
 * the policies page's rule. Each one paid online and cancelled at least 24 hours ahead keeps its PAID status and
 * admins are told to refund it (as when the court cancels); otherwise nothing is refunded and the court keeps what was
 * paid online as a cancellation fee. Each booking moves only from the status it was read with: a payment landing or
 * the partner acting meanwhile makes the customer reload instead.
 */
async function cancelCustomerBookings(bookings, cancelReason) {
    const now = new Date();
    const results = await prisma.$transaction(async (tx) => {
        const done = [];
        for (const booking of bookings) {
            const refund = customerCancelRefund(bookingStartsAt(booking.bookingDate, booking.startTime), await bookingRepository.onlineCollectedAmount(tx, booking), now);
            const updated = await bookingRepository.cancelInTx(tx, booking.id, {
                cancelReason,
                refundAmount: 0,
                platformRetainedAmount: 0,
                paymentStatus: refund > 0 ? booking.paymentStatus : "CANCELLED",
                expectedStatus: booking.bookingStatus,
                // Not refunded: what was paid online is the court's cancellation fee.
                keepPaidAsFee: refund === 0
            });
            if (!updated)
                throw new ConflictError("Đơn vừa được cập nhật ở nơi khác, hãy tải lại trang");
            if (refund > 0)
                await enqueueAdminEvent(tx, customerCancelRefundAdminEvent(updated, refund));
            done.push({ ...updated, refundPendingAmount: refund });
        }
        return done;
    });
    for (const result of results)
        announceSettlement(result.settlement);
    for (const courtId of new Set(results.map((result) => result.courtId)))
        notifyCourtAvailabilityUpdated(courtId);
    return results;
}
export const bookingService = {
    /** Price of a selection; with `repeatWeeks`, of the occurrences of a weekly series still free and not skipped. */
    async quote(userId, input) {
        if (!input.repeatWeeks)
            return this.priceQuote(userId, input);
        const plan = await planRecurring({ ...input, repeatWeeks: input.repeatWeeks });
        const recurrence = recurrenceSummary(input.repeatWeeks, plan.occurrences, input.skipDates);
        const { bookable } = splitAgreedOccurrences(plan.occurrences, input.skipDates ?? []);
        if (!bookable.length) {
            const depositPercent = Number((await bookingRepository.courtDepositPercent(input.courtId)) ?? 0);
            return {
                court: null,
                days: [],
                services: [],
                courtSubtotal: 0,
                servicesSubtotal: 0,
                subtotal: 0,
                voucherDiscountAmount: 0,
                totalAmount: 0,
                depositBase: 0,
                minimumDepositAmount: 0,
                remainingAmount: 0,
                depositPercent,
                requiresDeposit: depositPercent > 0,
                currency: "VND",
                quoteExpiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
                voucherId: null,
                voucherIssue: null,
                recurrence
            };
        }
        const quote = await this.priceQuote(userId, { ...input, days: bookable.map((occurrence) => ({ bookingDate: occurrence.bookingDate, slots: occurrence.slots })) });
        return { ...quote, recurrence };
    },
    async priceQuote(userId, input) {
        const flatSlots = input.days.flatMap((day) => day.slots.map((s) => ({
            courtId: input.courtId,
            courtSurfaceId: s.courtSurfaceId || s.court_surface_id || s.courtSubId,
            date: s.date || day.bookingDate,
            startTime: s.startTime,
            endTime: s.endTime
        })));
        // Checkout and the chatbot both go through quote(), so this one check covers every online booking path.
        assertSlotsNotStarted(flatSlots);
        const calculated = await calculateBookingPrice({
            courtId: input.courtId,
            slots: flatSlots,
            services: input.services,
            voucherId: input.voucherId,
            voucherCode: input.voucherCode,
            userId
        });
        const daysMap = new Map();
        for (const item of calculated.items) {
            const list = daysMap.get(item.date) || [];
            list.push({
                courtSurfaceId: item.courtSurfaceId,
                courtSurfaceName: item.courtSurfaceName,
                startTime: item.startTime,
                endTime: item.endTime,
                basePrice: item.basePrice,
                dynamicAdjustment: item.dynamicAdjustment,
                price: item.finalPrice,
                finalPrice: item.finalPrice
            });
            daysMap.set(item.date, list);
        }
        const daysResult = Array.from(daysMap.entries()).map(([bookingDate, slots]) => {
            const dayCourtSub = slots.reduce((sum, s) => sum + s.price, 0);
            return {
                bookingDate,
                slots,
                courtSubtotal: dayCourtSub,
                subtotal: dayCourtSub,
                voucherDiscountAmount: 0,
                totalAmount: dayCourtSub
            };
        });
        return {
            court: calculated.court,
            days: daysResult,
            services: calculated.services,
            courtSubtotal: calculated.courtSubtotal,
            servicesSubtotal: calculated.servicesSubtotal,
            subtotal: calculated.subtotal,
            voucherDiscountAmount: calculated.voucherDiscountAmount,
            totalAmount: calculated.totalAmount,
            depositBase: calculated.depositBase,
            minimumDepositAmount: calculated.depositAmount,
            remainingAmount: calculated.remainingAmount,
            depositPercent: calculated.depositPercent,
            requiresDeposit: calculated.requiresDeposit,
            currency: "VND",
            quoteExpiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
            voucherId: calculated.voucherId,
            voucherIssue: calculated.voucherIssue
        };
    },
    async checkout(userId, input) {
        if (!input.days || !input.days.length) {
            throw new ValidationError("Vui lòng chọn ít nhất một ngày và khung giờ đặt sân");
        }
        // Weekly series: the customer saw every occurrence's status and chose what to skip; book exactly the rest.
        let series;
        let templateIndexByDate;
        if (input.repeatWeeks) {
            if (input.paymentType === "PAY_AT_COURT") {
                throw new ValidationError("Lịch lặp hàng tuần cần đặt cọc hoặc thanh toán trước qua mã QR");
            }
            const plan = await planRecurring({ ...input, repeatWeeks: input.repeatWeeks });
            const { bookable, changed } = splitAgreedOccurrences(plan.occurrences, input.skipDates ?? []);
            if (changed.length) {
                const dates = changed.map((occurrence) => occurrence.bookingDate.split("-").reverse().join("/")).join(", ");
                throw new ConflictError(`Lịch vừa thay đổi: buổi ngày ${dates} không còn đặt được. Hãy xem lại các buổi rồi đặt lại.`, "RECURRING_SCHEDULE_CHANGED");
            }
            if (!bookable.length)
                throw new ConflictError("Không còn buổi nào để đặt trong lịch lặp", "BOOKING_CONFLICT");
            const contact = await bookingRepository.customerContact(userId);
            series = {
                templates: plan.templateDays.map((day) => seriesTemplateOf(day)),
                occurrencesRequested: input.repeatWeeks,
                customerName: contact?.fullName ?? "Khách hàng",
                customerPhone: contact?.phone ?? ""
            };
            templateIndexByDate = new Map(bookable.map((occurrence) => [occurrence.bookingDate, occurrence.templateIndex]));
            input = { ...input, days: bookable.map((occurrence) => ({ bookingDate: occurrence.bookingDate, slots: occurrence.slots })) };
        }
        const quoteData = await this.priceQuote(userId, input);
        // A voucher the customer picked but that no longer applies must not silently vanish from the price.
        if (quoteData.voucherIssue) {
            throw new ValidationError(quoteData.voucherIssue.message, { voucher: [quoteData.voucherIssue.code] });
        }
        const { totalAmount, minimumDepositAmount, depositPercent } = quoteData;
        if (!canCreateBookingCheckout({ totalAmount, paymentType: input.paymentType, depositPercent })) {
            throw new ValidationError("Phương thức thanh toán không phù hợp với yêu cầu cọc của sân");
        }
        const paymentAmount = input.paymentType === "FULL_PAYMENT"
            ? quoteData.depositBase
            : input.paymentType === "DEPOSIT"
                ? minimumDepositAmount
                : 0;
        const remainingAmount = totalAmount - paymentAmount;
        // Single day booking (a weekly series always goes through an order, even with one occurrence left)
        if (input.days.length === 1 && !series) {
            const day = input.days[0];
            const dayQuote = quoteData.days[0];
            const bCode = bookingCode();
            if (input.paymentType === "PAY_AT_COURT" || paymentAmount === 0) {
                const result = await withStockAlerts((alerts) => bookingRepository.createPayAtCourtCheckout({
                    alerts,
                    bookingCode: bCode,
                    userId,
                    courtId: input.courtId,
                    bookingDate: day.bookingDate,
                    slots: dayQuote.slots,
                    services: quoteData.services.map((s) => ({ serviceId: s.serviceId, quantity: s.quantity, price: s.price })),
                    courtSubtotal: dayQuote.courtSubtotal,
                    subtotal: quoteData.subtotal,
                    voucherDiscountAmount: quoteData.voucherDiscountAmount,
                    totalAmount: quoteData.totalAmount,
                    voucherId: quoteData.voucherId ?? undefined,
                    note: input.note
                }));
                if ("conflict" in result && result.conflict) {
                    throw new ConflictError("Khung giờ này đã có người đặt.", "BOOKING_CONFLICT");
                }
                notifyCourtAvailabilityUpdated(input.courtId);
                return {
                    bookingId: result.booking.id,
                    bookingStatus: result.booking.bookingStatus,
                    paymentStatus: result.booking.paymentStatus,
                    paymentType: "PAY_AT_COURT",
                    totalAmount: result.booking.totalPrice,
                    paymentAmount: 0,
                    remainingAmount: result.booking.totalPrice,
                    providerConfigured: true
                };
            }
            // QR_TRANSFER / DEPOSIT / FULL_PAYMENT
            const extOrderId = Date.now().toString();
            const ref = `BK${extOrderId.slice(-6)}`;
            const expiresAt = new Date(Date.now() + env.PAYMENT_QR_EXPIRES_MINUTES * 60 * 1000);
            const providerResult = await paymentProvider.createQrPayment({
                amount: paymentAmount,
                currency: "VND",
                orderId: extOrderId,
                paymentReference: ref,
                description: `Thanh toan booking ${bCode}`,
                expiresAt
            });
            // Pay-at-court returned above: what is left is an online payment (kept narrowed inside the callback).
            const onlinePaymentType = input.paymentType;
            const result = await withStockAlerts((alerts) => bookingRepository.createCheckout({
                alerts,
                bookingCode: bCode,
                userId,
                courtId: input.courtId,
                bookingDate: day.bookingDate,
                slots: dayQuote.slots,
                services: quoteData.services.map((s) => ({ serviceId: s.serviceId, quantity: s.quantity, price: s.price })),
                courtSubtotal: dayQuote.courtSubtotal,
                subtotal: quoteData.subtotal,
                voucherDiscountAmount: quoteData.voucherDiscountAmount,
                totalAmount: quoteData.totalAmount,
                depositAmount: minimumDepositAmount,
                paymentType: onlinePaymentType,
                paymentAmount,
                voucherId: quoteData.voucherId ?? undefined,
                note: input.note,
                provider: providerResult.provider,
                externalOrderId: providerResult.externalOrderId,
                qrCodeUrl: providerResult.qrCodeUrl,
                qrPayload: providerResult.qrPayload,
                paymentReference: ref,
                expiresAt
            }));
            if ("conflict" in result && result.conflict) {
                throw new ConflictError("Khung giờ này đã có người đặt.", "BOOKING_CONFLICT");
            }
            notifyCourtAvailabilityUpdated(input.courtId);
            return {
                bookingId: result.booking.id,
                paymentId: result.payment.id,
                bookingStatus: result.booking.bookingStatus,
                paymentStatus: result.payment.status,
                paymentType: input.paymentType,
                totalAmount: quoteData.totalAmount,
                paymentAmount,
                remainingAmount,
                qrCodeUrl: result.payment.qrCodeUrl ?? null,
                qrPayload: result.payment.qrPayload ?? null,
                paymentReference: result.payment.paymentReference,
                expiresAt: result.payment.expiresAt?.toISOString() ?? null,
                providerConfigured: providerResult.providerConfigured
            };
        }
        // Multi-day booking
        const courtDiscount = Math.min(quoteData.voucherDiscountAmount, quoteData.courtSubtotal);
        let allocatedDiscount = 0;
        const daysData = quoteData.days.map((dayQuote, index) => {
            let discount = index === quoteData.days.length - 1
                ? courtDiscount - allocatedDiscount
                : Math.round(dayQuote.courtSubtotal / (quoteData.courtSubtotal || 1) * courtDiscount);
            allocatedDiscount += discount;
            if (index === 0)
                discount += quoteData.voucherDiscountAmount - courtDiscount;
            const services = index === 0 ? quoteData.services.map(s => ({ serviceId: s.serviceId, quantity: s.quantity, price: s.price })) : [];
            const subtotal = dayQuote.courtSubtotal + (index === 0 ? quoteData.servicesSubtotal : 0);
            return { bookingCode: bookingCode(), bookingDate: dayQuote.bookingDate, slots: dayQuote.slots,
                services, courtSubtotal: dayQuote.courtSubtotal, subtotal, voucherDiscountAmount: discount,
                totalAmount: Math.max(0, subtotal - discount), templateIndex: templateIndexByDate?.get(dayQuote.bookingDate) };
        });
        if (input.paymentType === "PAY_AT_COURT" || paymentAmount === 0) {
            const result = await withStockAlerts((alerts) => bookingRepository.createPayAtCourtOrderCheckout({
                alerts,
                userId,
                courtId: input.courtId,
                days: daysData,
                series,
                voucherId: quoteData.voucherId ?? undefined,
                note: input.note
            }));
            if ("conflict" in result && result.conflict) {
                throw new ConflictError(`Khung giờ ngày ${result.conflictDate} đã có người đặt.`, "BOOKING_CONFLICT");
            }
            notifyCourtAvailabilityUpdated(input.courtId);
            return {
                orderId: result.orderId,
                bookingId: result.bookings[0].id,
                bookings: result.bookings.map((b) => ({ bookingId: b.id, bookingDate: b.bookingDate.toISOString().slice(0, 10), totalAmount: b.totalPrice })),
                bookingStatus: "CONFIRMED",
                paymentStatus: "UNPAID",
                paymentType: "PAY_AT_COURT",
                totalAmount: quoteData.totalAmount,
                paymentAmount: 0,
                remainingAmount: quoteData.totalAmount,
                bookingCount: result.bookings.length,
                isMultiBooking: true,
                isRecurring: Boolean(series),
                providerConfigured: true
            };
        }
        // Multi-day QR payment
        const extOrderId = Date.now().toString();
        const ref = `BO${extOrderId.slice(-6)}`;
        const expiresAt = new Date(Date.now() + env.PAYMENT_QR_EXPIRES_MINUTES * 60 * 1000);
        const providerResult = await paymentProvider.createQrPayment({
            amount: paymentAmount,
            currency: "VND",
            orderId: extOrderId,
            paymentReference: ref,
            description: `Thanh toan booking order ${extOrderId}`,
            expiresAt
        });
        // Pay-at-court returned above: what is left is an online payment (kept narrowed inside the callback).
        const onlinePaymentType = input.paymentType;
        const result = await withStockAlerts((alerts) => bookingRepository.createOrderCheckout({
            alerts,
            userId,
            courtId: input.courtId,
            days: daysData,
            series,
            subtotal: quoteData.subtotal,
            voucherDiscountAmount: quoteData.voucherDiscountAmount,
            totalAmount: quoteData.totalAmount,
            paymentType: onlinePaymentType,
            paymentAmount,
            voucherId: quoteData.voucherId ?? undefined,
            note: input.note,
            provider: providerResult.provider,
            externalOrderId: providerResult.externalOrderId,
            qrCodeUrl: providerResult.qrCodeUrl,
            qrPayload: providerResult.qrPayload,
            paymentReference: ref,
            expiresAt
        }));
        if ("conflict" in result && result.conflict) {
            throw new ConflictError(`Khung giờ ngày ${result.conflictDate} đã có người đặt.`, "BOOKING_CONFLICT");
        }
        notifyCourtAvailabilityUpdated(input.courtId);
        return {
            orderId: result.orderId,
            bookingId: result.bookings[0].id,
            paymentId: result.payment.id,
            bookings: result.bookings.map((b) => ({ bookingId: b.id, bookingDate: b.bookingDate.toISOString().slice(0, 10), totalAmount: b.totalPrice })),
            bookingStatus: result.bookings[0].bookingStatus,
            paymentStatus: result.payment.status,
            paymentType: input.paymentType,
            totalAmount: quoteData.totalAmount,
            paymentAmount,
            remainingAmount,
            qrCodeUrl: result.payment.qrCodeUrl ?? null,
            qrPayload: result.payment.qrPayload ?? null,
            paymentReference: result.payment.paymentReference,
            expiresAt: result.payment.expiresAt?.toISOString() ?? null,
            bookingCount: result.bookings.length,
            isMultiBooking: true,
            isRecurring: Boolean(series),
            providerConfigured: providerResult.providerConfigured
        };
    },
    async create(userId, input) {
        if (timeToMinutes(input.startTime) >= timeToMinutes(input.endTime)) {
            throw new ValidationError("Gio bat dau phai nho hon gio ket thuc");
        }
        assertSlotsNotStarted([{ date: input.bookingDate, startTime: input.startTime }]);
        const conflict = await courtRepository.findConflict(input.courtId, input.bookingDate, input.startTime, input.endTime);
        if (conflict) {
            throw new ConflictError("Khung gio nay da co nguoi dat.", "BOOKING_CONFLICT");
        }
        const court = await bookingRepository.courtWithPricing(input.courtId);
        if (!court)
            throw new NotFoundError("San khong ton tai hoac chua duoc duyet");
        // Priced piece by piece like every booking (see coverWithPrices); an hour without a price refuses the booking.
        const pieces = priceOrThrow(priceBands(court.prices), input.bookingDate, timeToMinutes(input.startTime), timeToMinutes(input.endTime), await holidayRepository.all());
        const serviceIds = input.services.map((service) => service.serviceId);
        const services = serviceIds.length ? await bookingRepository.services(serviceIds, input.courtId) : [];
        if (services.length !== serviceIds.length)
            throw new ValidationError("Dich vu khong hop le");
        const serviceLines = input.services.map((line) => {
            const service = services.find((item) => item.id === line.serviceId);
            return { serviceId: line.serviceId, quantity: line.quantity, price: Number(service.price) };
        });
        const courtTotal = Math.round(piecesTotal(pieces));
        const serviceTotal = serviceLines.reduce((sum, line) => sum + line.price * line.quantity, 0);
        return withStockAlerts((alerts) => bookingRepository.createWithServices({
            alerts,
            bookingCode: bookingCode(),
            userId,
            courtId: input.courtId,
            bookingDate: toDbDate(input.bookingDate),
            startTime: timeToDate(input.startTime),
            endTime: timeToDate(input.endTime),
            basePrice: courtTotal,
            dynamicAdjustmentAmount: 0,
            subtotal: courtTotal + serviceTotal,
            voucherDiscountAmount: 0,
            totalPrice: courtTotal + serviceTotal,
            depositAmount: 0,
            paymentMethod: input.paymentMethod,
            services: serviceLines
        }));
    },
    async getForUser(userId, bookingId) {
        const booking = await bookingRepository.findById(bookingId);
        if (!booking)
            throw new NotFoundError("Khong tim thay don dat san");
        if (booking.userId !== userId)
            throw new ForbiddenError();
        if (!booking.bookingSeriesId)
            return booking;
        // A weekly series lists its occurrences, so each can be cancelled on its own from this page.
        const seriesBookings = (await bookingRepository.seriesSiblings(booking))
            .filter((item) => item.userId === userId)
            .map((item) => ({
            id: item.id,
            bookingCode: item.bookingCode,
            bookingDate: item.bookingDate.toISOString().slice(0, 10),
            startTime: item.startTime.toISOString().slice(11, 16),
            endTime: item.endTime.toISOString().slice(11, 16),
            bookingStatus: item.bookingStatus,
            paymentStatus: item.paymentStatus
        }));
        return { ...booking, seriesBookings };
    },
    async listForUser(userId, query) {
        const page = parsePage(query.page);
        const limit = parseLimit(query.limit);
        // Already checked against BookingStatus by myBookingsQuerySchema.
        const statuses = (query.status ?? "").split(",").map((item) => item.trim()).filter(Boolean);
        const [items, total] = await bookingRepository.listByUser(userId, page, limit, statuses);
        return { items, meta: paginationMeta(page, limit, total) };
    },
    async cancel(userId, bookingId, cancelReason) {
        const booking = await bookingRepository.findById(bookingId);
        if (!booking)
            throw new NotFoundError("Khong tim thay don dat san");
        if (booking.userId !== userId)
            throw new ForbiddenError();
        const blockedStatuses = [BookingStatus.COMPLETED, BookingStatus.NO_SHOW, BookingStatus.CANCELLED];
        if (blockedStatuses.includes(booking.bookingStatus)) {
            throw new ValidationError("Don nay khong the huy");
        }
        const startAt = bookingStartsAt(booking.bookingDate, booking.startTime);
        const minCancelAt = new Date(startAt.getTime() - CANCEL_NOTICE_MS);
        if (new Date() > minCancelAt)
            throw new ValidationError("Chi duoc huy truoc gio bat dau it nhat 2 gio");
        if (booking.bookingSeriesId)
            assertSeriesNotAwaitingPayment([booking]);
        // By the booking's own id: `bookingId` may be the order id or booking code the detail page was opened with.
        const [cancelled] = await cancelCustomerBookings([booking], cancelReason);
        return cancelled;
    },
    /**
     * Cancels every occurrence of the customer's weekly series that can still be cancelled (starting at least 2 hours
     * from now); `kept` lists the open ones too close to their start. Each is refunded as in `cancel`.
     */
    async cancelSeries(userId, bookingId, cancelReason) {
        const booking = await bookingRepository.findById(bookingId);
        if (!booking)
            throw new NotFoundError("Khong tim thay don dat san");
        if (booking.userId !== userId)
            throw new ForbiddenError();
        if (!booking.bookingSeriesId)
            throw new ValidationError("Đơn này không thuộc lịch lặp hàng tuần");
        const siblings = (await bookingRepository.seriesSiblings(booking)).filter((item) => item.userId === userId && OPEN_SERIES_STATUSES.includes(item.bookingStatus));
        assertSeriesNotAwaitingPayment(siblings);
        const cutoff = Date.now() + CANCEL_NOTICE_MS;
        const targets = siblings.filter((item) => bookingStartsAt(item.bookingDate, item.startTime).getTime() >= cutoff);
        const kept = siblings.filter((item) => !targets.includes(item));
        if (!targets.length)
            throw new ValidationError("Không còn buổi nào huỷ được: chỉ huỷ được trước giờ chơi ít nhất 2 giờ");
        const cancelled = await cancelCustomerBookings(targets, cancelReason);
        const day = (value) => value.toISOString().slice(0, 10);
        return {
            cancelled: cancelled.map((item) => ({ bookingId: item.id, bookingCode: item.bookingCode, bookingDate: day(item.bookingDate), refundPendingAmount: item.refundPendingAmount })),
            refundPendingAmount: cancelled.reduce((sum, item) => sum + item.refundPendingAmount, 0),
            kept: kept.map((item) => ({ bookingId: item.id, bookingCode: item.bookingCode, bookingDate: day(item.bookingDate) }))
        };
    },
    async assertBookingAccess(userId, bookingId, role) {
        const booking = await prisma.booking.findFirst({
            where: {
                OR: [
                    { id: bookingId },
                    { bookingCode: bookingId },
                    { bookingOrderId: bookingId }
                ]
            },
            include: {
                court: { select: { id: true, name: true, address: true, partnerId: true } },
                user: { select: { id: true, fullName: true, phone: true, email: true } }
            }
        });
        if (!booking)
            throw new NotFoundError("Không tìm thấy đơn đặt sân");
        if (role === "ADMIN" || role === "SYSTEM_ADMIN") {
            return booking;
        }
        if (role === "PARTNER") {
            const partner = await prisma.partnerProfile.findUnique({ where: { userId }, select: { id: true } });
            if (!partner || booking.court?.partnerId !== partner.id) {
                throw new ForbiddenError("Bạn không có quyền quản lý đơn đặt của sân này");
            }
            return booking;
        }
        if (role === "RECIPIENT") {
            const recipient = await prisma.user.findUnique({
                where: { id: userId },
                select: { managedCourtId: true, partnerId: true }
            });
            const matchesManagedCourt = recipient?.managedCourtId && recipient.managedCourtId === booking.courtId;
            const matchesPartner = recipient?.partnerId && recipient.partnerId === booking.court?.partnerId;
            if (!matchesManagedCourt && !matchesPartner) {
                throw new ForbiddenError("Bạn không có quyền quản lý đơn đặt của sân này");
            }
            return booking;
        }
        if (booking.userId !== userId) {
            throw new ForbiddenError("Bạn không có quyền truy cập đơn đặt này");
        }
        return booking;
    },
    async getBookingBill(userId, bookingId, role) {
        const booking = await this.assertBookingAccess(userId, bookingId, role);
        const detail = await cashierRepository.getBookingDetailForCashier(booking.id);
        const checkoutData = await checkoutRepository.getOrCreateCheckout(booking.id);
        // Compute status
        let paymentStatus = "UNPAID";
        const remaining = Number(checkoutData.breakdown.remainingAmount);
        const totalPaid = Number(checkoutData.breakdown.totalPaid);
        if (remaining <= 0) {
            paymentStatus = "PAID";
        }
        else {
            let isOverdue = false;
            try {
                const dateStr = booking.bookingDate instanceof Date
                    ? booking.bookingDate.toISOString().slice(0, 10)
                    : String(booking.bookingDate).slice(0, 10);
                const timeStr = booking.endTime instanceof Date
                    ? booking.endTime.toISOString().slice(11, 16)
                    : String(booking.endTime).slice(0, 5);
                const endDateTime = new Date(`${dateStr}T${timeStr}:00`);
                if (!isNaN(endDateTime.getTime()) && new Date() > endDateTime) {
                    isOverdue = true;
                }
            }
            catch {
                isOverdue = false;
            }
            if (isOverdue) {
                paymentStatus = "OVERDUE";
            }
            else if (totalPaid > 0) {
                paymentStatus = "PARTIAL";
            }
            else {
                paymentStatus = "UNPAID";
            }
        }
        return {
            bookingId: booking.id,
            bookingCode: booking.bookingCode,
            bookingStatus: booking.bookingStatus,
            paymentStatus,
            court: {
                id: booking.court?.id || booking.courtId,
                name: booking.court?.name || detail.booking.court?.name,
                address: booking.court?.address || ""
            },
            user: booking.user || detail.booking.user,
            bookingDate: booking.bookingDate,
            startTime: detail.booking.startTime,
            endTime: detail.booking.endTime,
            services: detail.activeServices || [],
            subtotalCourt: checkoutData.breakdown.subtotalCourt,
            serviceSubtotal: checkoutData.breakdown.subtotalService,
            voucherDiscount: checkoutData.breakdown.discount,
            depositPaid: checkoutData.breakdown.depositPaid,
            totalPaid: checkoutData.breakdown.totalPaid,
            remainingAmount: checkoutData.breakdown.remainingAmount,
            totalAmount: checkoutData.breakdown.totalAmount,
            grandTotal: checkoutData.breakdown.totalAmount,
            isFullyPaid: checkoutData.breakdown.isFullyPaid,
            checkoutId: checkoutData.checkout.id,
            checkoutStatus: checkoutData.checkout.status,
            payments: checkoutData.checkout.payments || []
        };
    },
    async getBookingServices(userId, bookingId, role) {
        const booking = await this.assertBookingAccess(userId, bookingId, role);
        const detail = await cashierRepository.getBookingDetailForCashier(booking.id);
        return detail.activeServices || [];
    },
    async addServiceToBooking(userId, bookingId, input, role) {
        const booking = await this.assertBookingAccess(userId, bookingId, role);
        const blockedStatuses = [BookingStatus.CANCELLED, BookingStatus.NO_SHOW];
        if (blockedStatuses.includes(booking.bookingStatus)) {
            throw new ValidationError("Không thể thêm dịch vụ vào đơn đã hủy hoặc vắng mặt");
        }
        const result = await cashierService.addServiceToBooking(booking.id, input, userId, { id: userId, role: role ?? "USER" });
        await checkoutRepository.getOrCreateCheckout(booking.id);
        return result;
    },
    async updateBookingServiceQuantity(userId, bookingId, serviceId, quantity, role) {
        const booking = await this.assertBookingAccess(userId, bookingId, role);
        const blockedStatuses = [BookingStatus.CANCELLED, BookingStatus.NO_SHOW];
        if (blockedStatuses.includes(booking.bookingStatus)) {
            throw new ValidationError("Không thể cập nhật dịch vụ của đơn đã hủy hoặc vắng mặt");
        }
        const result = await cashierService.updateBookingServiceQuantity(booking.id, serviceId, quantity, { id: userId, role: role ?? "USER" });
        await checkoutRepository.getOrCreateCheckout(booking.id);
        return result;
    },
    async removeBookingService(userId, bookingId, serviceId, role) {
        const booking = await this.assertBookingAccess(userId, bookingId, role);
        const blockedStatuses = [BookingStatus.CANCELLED, BookingStatus.NO_SHOW];
        if (blockedStatuses.includes(booking.bookingStatus)) {
            throw new ValidationError("Không thể xóa dịch vụ của đơn đã hủy hoặc vắng mặt");
        }
        const result = await cashierService.removeBookingService(booking.id, serviceId, { id: userId, role: role ?? "USER" });
        await checkoutRepository.getOrCreateCheckout(booking.id);
        return result;
    },
    async checkoutBooking(userId, bookingId, role) {
        const booking = await this.assertBookingAccess(userId, bookingId, role);
        return checkoutRepository.getOrCreateCheckout(booking.id);
    }
};
