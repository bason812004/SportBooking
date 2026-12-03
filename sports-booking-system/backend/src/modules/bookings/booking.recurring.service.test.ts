import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";
import { createDynamicFakePrisma } from "../../shared/testing/fakePrisma.js";
import { ConflictError, ValidationError } from "../../shared/errors/AppError.js";
import { addWeeks, timeToDate, toDbDate, vietnamNow } from "../../shared/utils/time.js";

const fake = createDynamicFakePrisma();
mock.module("../../config/db.js", { namedExports: { prisma: fake.client } });
mock.module("../../config/env.js", { namedExports: { env: { PAYMENT_QR_EXPIRES_MINUTES: 15 } } });

// Occurrence date -> what the availability check reports for its slots, and dates with an hour without a price.
let takenDates: Record<string, "BOOKED" | "BLOCKED"> = {};
let unpricedDates: string[] = [];
const priced: string[][] = [];
let orderCheckout: any = null;
let onlineCollected = 0;
const cancelled: Array<{ id: string; data: any }> = [];
const adminEvents: any[] = [];
let booking: any = null;
let siblings: any[] = [];

mock.module("./booking.repository.js", { namedExports: { bookingRepository: {
  defaultSurfaceId: async () => "csf1",
  slotProblems: async (_client: unknown, _courtId: string, slots: Array<{ date: string }>) => slots.map((slot) => takenDates[slot.date] ?? null),
  customerContact: async () => ({ fullName: "Nguyễn Văn A", phone: null }),
  courtDepositPercent: async () => 0,
  createOrderCheckout: async (input: any) => {
    orderCheckout = input;
    return {
      conflict: false,
      orderId: "bo1",
      bookings: input.days.map((day: any, index: number) => ({ id: `b${index}`, bookingDate: toDbDate(day.bookingDate), totalPrice: day.totalAmount, bookingStatus: "PENDING_PAYMENT" })),
      payment: { id: "p1", status: "PENDING", qrCodeUrl: null, qrPayload: null, paymentReference: "BO1", expiresAt: null }
    };
  },
  findById: async () => booking,
  seriesSiblings: async () => siblings,
  onlineCollectedAmount: async () => onlineCollected,
  cancelInTx: async (_tx: unknown, id: string, data: any) => {
    cancelled.push({ id, data });
    return { id, courtId: "c1", bookingCode: `BK-${id}`, bookingDate: toDbDate("2026-12-08"), court: { name: "Sân A" }, user: null, settlement: null };
  }
} } });
mock.module("../dynamic-pricing/dynamicPricing.service.js", { namedExports: { dynamicPricingService: {
  prefetch: async () => ({}),
  resolveFromPrefetched: (_prefetched: unknown, input: { date: string }) => {
    if (unpricedDates.includes(input.date)) throw new ValidationError("Khung giờ chưa có giá");
    return { basePrice: 200000, dynamicAdjustmentAmount: 0, finalPrice: 200000 };
  }
} } });
mock.module("../pricing/bookingPricing.service.js", { namedExports: {
  calculateBookingPrice: async (input: { slots: Array<{ date: string; startTime: string; endTime: string; courtSurfaceId?: string }> }) => {
    priced.push(input.slots.map((slot) => slot.date));
    const courtSubtotal = input.slots.length * 200000;
    return {
      court: { id: "c1", name: "Sân A", address: "", imageUrl: null },
      items: input.slots.map((slot) => ({ ...slot, courtSurfaceName: "Sân 1", basePrice: 200000, dynamicAdjustment: 0, finalPrice: 200000 })),
      services: [],
      courtSubtotal,
      servicesSubtotal: 0,
      subtotal: courtSubtotal,
      voucherDiscountAmount: 0,
      totalAmount: courtSubtotal,
      depositBase: courtSubtotal,
      depositAmount: 0,
      remainingAmount: courtSubtotal,
      depositPercent: 0,
      requiresDeposit: false,
      voucherId: null,
      voucherIssue: null
    };
  }
} });
mock.module("../notifications/notificationOutbox.repository.js", { namedExports: { enqueueAdminEvent: async (_tx: unknown, event: any) => { adminEvents.push(event); } } });
mock.module("../payments/providers/index.js", { namedExports: { paymentProvider: {
  createQrPayment: async () => ({ provider: "LOCAL_QR", externalOrderId: "x1", qrCodeUrl: null, qrPayload: null, providerConfigured: true })
} } });
mock.module("../courts/court.repository.js", { namedExports: { courtRepository: {} } });
mock.module("../realtime/realtime.service.js", { namedExports: { realtimeService: { toCourt() {}, toPublic() {}, toPartner() {}, toAdmin() {}, toBooking() {} } } });
mock.module("../weekly-schedule/weeklySchedule.service.js", { namedExports: { invalidateWeeklyScheduleCache() {} } });
mock.module("../cashier/cashier.service.js", { namedExports: { cashierService: {} } });
mock.module("../cashier/cashier.repository.js", { namedExports: { cashierRepository: {} } });
mock.module("../checkout/checkout.repository.js", { namedExports: { checkoutRepository: {} } });
mock.module("../inventory/inventory.alerts.js", { namedExports: { notifyStockAlerts: async () => undefined } });
mock.module("../holidays/holiday.repository.js", { namedExports: { holidayRepository: {} } });

const { bookingService } = await import("./booking.service.js");

/** A Vietnam date `days` days from today. */
function inDays(days: number) {
  const base = new Date(`${vietnamNow().date}T00:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

/** Booking DATE/TIME columns for a start `ms` from now (Vietnam wall clock). */
function startingIn(ms: number) {
  const at = vietnamNow(new Date(Date.now() + ms));
  return { bookingDate: toDbDate(at.date), startTime: timeToDate(at.time) };
}

const first = inDays(3);
const weeks = [0, 1, 2, 3].map((week) => addWeeks(first, week));
const request = { courtId: "c1", days: [{ bookingDate: first, slots: [{ startTime: "18:00", endTime: "19:00" }] }], repeatWeeks: 4 };

beforeEach(() => {
  takenDates = {};
  unpricedDates = [];
  priced.length = 0;
  orderCheckout = null;
  onlineCollected = 0;
  cancelled.length = 0;
  adminEvents.length = 0;
});

describe("weekly series quote", () => {
  it("shows every occurrence's status and prices only the free ones not skipped", async () => {
    takenDates = { [weeks[1]]: "BOOKED" };
    unpricedDates = [weeks[2]];
    const quote: any = await bookingService.quote("u1", { ...request, skipDates: [weeks[3]] });
    assert.deepEqual(
      quote.recurrence.occurrences.map((item: any) => [item.bookingDate, item.status, item.skipped]),
      [
        [weeks[0], "AVAILABLE", false],
        [weeks[1], "BOOKED", false],
        [weeks[2], "NO_PRICE", false],
        [weeks[3], "AVAILABLE", true]
      ]
    );
    assert.deepEqual(priced, [[weeks[0]]]);
    assert.equal(quote.totalAmount, 200000);
  });

  it("returns the occurrences with nothing to pay when none can be booked", async () => {
    takenDates = Object.fromEntries(weeks.map((date) => [date, "BLOCKED" as const]));
    const quote: any = await bookingService.quote("u1", request);
    assert.equal(quote.totalAmount, 0);
    assert.equal(quote.recurrence.occurrences.every((item: any) => item.status === "BLOCKED"), true);
    assert.deepEqual(priced, []);
  });
});

describe("weekly series checkout", () => {
  it("is refused when paying at the court", async () => {
    await assert.rejects(bookingService.checkout("u1", { ...request, paymentType: "PAY_AT_COURT" }), ValidationError);
    assert.equal(orderCheckout, null);
  });

  it("is refused with RECURRING_SCHEDULE_CHANGED when a kept occurrence is no longer free", async () => {
    takenDates = { [weeks[2]]: "BOOKED" };
    await assert.rejects(
      bookingService.checkout("u1", { ...request, paymentType: "FULL_PAYMENT", skipDates: [] }),
      (error: unknown) => error instanceof ConflictError && (error as any).code === "RECURRING_SCHEDULE_CHANGED"
    );
    assert.equal(orderCheckout, null);
  });

  it("books the agreed occurrences as one order with one series and one QR", async () => {
    takenDates = { [weeks[1]]: "BOOKED" };
    const result: any = await bookingService.checkout("u1", { ...request, paymentType: "FULL_PAYMENT", skipDates: [weeks[1]] });
    assert.deepEqual(orderCheckout.days.map((day: any) => [day.bookingDate, day.templateIndex]), [
      [weeks[0], 0],
      [weeks[2], 0],
      [weeks[3], 0]
    ]);
    assert.deepEqual(orderCheckout.series, {
      templates: [{ courtSurfaceId: "csf1", startTime: "18:00", durationMinutes: 60, firstBookingDate: first }],
      occurrencesRequested: 4,
      customerName: "Nguyễn Văn A",
      customerPhone: ""
    });
    assert.equal(orderCheckout.paymentAmount, 600000);
    assert.equal(result.isRecurring, true);
    assert.equal(result.bookingCount, 3);
  });

  it("still makes an order and a series when one occurrence is left", async () => {
    await bookingService.checkout("u1", { ...request, paymentType: "FULL_PAYMENT", skipDates: weeks.slice(1) });
    assert.equal(orderCheckout.days.length, 1);
    assert.ok(orderCheckout.series);
  });
});

describe("cancelling a weekly series", () => {
  const occurrence = (id: string, ms: number, status = "CONFIRMED") => ({
    id,
    userId: "u1",
    courtId: "c1",
    bookingOrderId: "bo1",
    bookingSeriesId: "bs1",
    depositAmount: 200000,
    bookingStatus: status,
    paymentStatus: "PAID",
    ...startingIn(ms)
  });
  const HOUR = 60 * 60 * 1000;

  it("refunds an occurrence paid online and cancelled at least 24 hours ahead", async () => {
    onlineCollected = 200000;
    booking = occurrence("b1", 72 * HOUR);
    const result: any = await bookingService.cancel("u1", "b1");
    assert.equal(cancelled[0].data.paymentStatus, "PAID");
    assert.equal(cancelled[0].data.expectedStatus, "CONFIRMED");
    assert.equal(cancelled[0].data.keepPaidAsFee, false, "refunded money is not the court's");
    assert.equal(adminEvents.length, 1);
    assert.equal(adminEvents[0].metadata.amount, 200000);
    assert.equal(result.refundPendingAmount, 200000);
  });

  it("does not refund an occurrence cancelled less than 24 hours ahead", async () => {
    onlineCollected = 200000;
    booking = occurrence("b1", 5 * HOUR);
    await bookingService.cancel("u1", "b1");
    assert.equal(cancelled[0].data.paymentStatus, "CANCELLED");
    assert.equal(cancelled[0].data.keepPaidAsFee, true, "the court keeps it as a late cancellation fee");
    assert.equal(adminEvents.length, 0);
  });

  it("refunds a booking outside any series cancelled at least 24 hours ahead, as the policies page says", async () => {
    onlineCollected = 150000;
    booking = { ...occurrence("b9", 30 * HOUR), bookingSeriesId: null };
    const result: any = await bookingService.cancel("u1", "b9");
    assert.equal(cancelled[0].id, "b9");
    assert.equal(cancelled[0].data.paymentStatus, "PAID");
    assert.equal(cancelled[0].data.keepPaidAsFee, false);
    assert.equal(cancelled[0].data.expectedStatus, "CONFIRMED");
    assert.equal(adminEvents.length, 1);
    assert.equal(adminEvents[0].type, "REFUND_REQUIRED");
    assert.equal(adminEvents[0].metadata.amount, 150000);
    assert.equal(result.refundPendingAmount, 150000);
  });

  it("leaves what a booking outside any series paid online to the court when cancelled less than 24 hours ahead", async () => {
    onlineCollected = 150000;
    booking = { ...occurrence("b9", 20 * HOUR), bookingSeriesId: null };
    const result: any = await bookingService.cancel("u1", "b9");
    assert.equal(cancelled[0].data.paymentStatus, "CANCELLED");
    assert.equal(cancelled[0].data.keepPaidAsFee, true);
    assert.equal(adminEvents.length, 0);
    assert.equal(result.refundPendingAmount, 0);
  });

  it("still lets a booking outside any series be cancelled while its QR waits (nothing paid, nothing refunded)", async () => {
    onlineCollected = 0;
    booking = { ...occurrence("b9", 72 * HOUR, "PENDING_PAYMENT"), bookingSeriesId: null, paymentStatus: "PENDING" };
    await bookingService.cancel("u1", "b9");
    assert.equal(cancelled[0].data.paymentStatus, "CANCELLED");
    assert.equal(cancelled[0].data.expectedStatus, "PENDING_PAYMENT");
    assert.equal(adminEvents.length, 0);
  });

  it("cancels the rest of the series and keeps the occurrences starting within 2 hours", async () => {
    onlineCollected = 200000;
    booking = occurrence("b1", 72 * HOUR);
    siblings = [occurrence("b0", HOUR), occurrence("b1", 72 * HOUR), occurrence("b2", 240 * HOUR), occurrence("bx", 300 * HOUR, "COMPLETED")];
    const result = await bookingService.cancelSeries("u1", "b1", "Đổi lịch");
    assert.deepEqual(cancelled.map((item) => item.id), ["b1", "b2"]);
    assert.deepEqual(result.kept.map((item) => item.bookingId), ["b0"]);
    assert.equal(result.refundPendingAmount, 400000);
    assert.deepEqual(cancelled.map((item) => item.data.keepPaidAsFee), [false, false]);
  });

  it("is refused while the series still waits for its QR payment", async () => {
    booking = occurrence("b1", 72 * HOUR, "PENDING_PAYMENT");
    siblings = [booking];
    await assert.rejects(bookingService.cancelSeries("u1", "b1"), ValidationError);
    await assert.rejects(bookingService.cancel("u1", "b1"), ValidationError);
    assert.equal(cancelled.length, 0);
  });
});
