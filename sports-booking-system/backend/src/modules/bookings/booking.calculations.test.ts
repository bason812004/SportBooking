import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateBookingQuote,
  calculateDistanceKm,
  calculateMinimumDeposit,
  canCreateBookingCheckout,
  checkBookingOverlap,
  COURT_BOOKING_TRANSITIONS,
  counterCollectedAmount,
  courtCancellationPayment,
  customerCancelRefund,
  customerCancelRefundAdminEvent,
  expirePendingPaymentAndReleaseSlots,
  refundRequiredAdminEvent,
  findStartedSlot,
  validateSelectedSlots,
  verifyPaymentWebhookIdempotency
} from "./booking.calculations.js";
import { vietnamNow } from "../../shared/utils/time.js";

test("adjacent slots do not overlap", () => {
  assert.equal(checkBookingOverlap({ startTime: "18:00", endTime: "19:00" }, { startTime: "19:00", endTime: "20:00" }), false);
});

test("intersecting slots overlap", () => {
  assert.equal(checkBookingOverlap({ startTime: "18:00", endTime: "20:00" }, { startTime: "19:00", endTime: "21:00" }), true);
});

test("minimum deposit is 50 percent", () => {
  assert.equal(calculateMinimumDeposit(400000), 200000);
});

test("full payment checkout can use the full total", () => {
  assert.equal(canCreateBookingCheckout({ totalAmount: 400000, paymentType: "FULL_PAYMENT" }), true);
  assert.equal(calculateBookingQuote([{ startTime: "18:00", endTime: "20:00", price: 400000 }]).totalAmount, 400000);
});

test("expired pending payment should release the slot", () => {
  assert.equal(expirePendingPaymentAndReleaseSlots(new Date("2026-06-24T10:00:00.000Z"), new Date("2026-06-24T10:01:00.000Z")), true);
});

test("duplicate webhook transaction is idempotent", () => {
  assert.equal(verifyPaymentWebhookIdempotency("provider-tx-1"), true);
});

test("nearby distance is reasonable", () => {
  const distance = calculateDistanceKm({ latitude: 10.8231, longitude: 106.6297 }, { latitude: 10.8448, longitude: 106.6308 });
  assert.ok(distance > 2.2 && distance < 2.8);
});

test("selected slots must have valid time ranges", () => {
  assert.equal(validateSelectedSlots([{ startTime: "18:00", endTime: "19:00" }]), true);
  assert.equal(validateSelectedSlots([{ startTime: "19:00", endTime: "18:00" }]), false);
});

test("calculates multiple slot totals accurately with voucher discount", () => {
  const slots = [
    { startTime: "06:00", endTime: "07:00", price: 130000 },
    { startTime: "06:00", endTime: "07:00", price: 130000 },
    { startTime: "06:00", endTime: "07:00", price: 210000 }
  ];
  const quote = calculateBookingQuote(slots, 50000);
  assert.equal(quote.subtotal, 470000);
  assert.equal(quote.voucherDiscountAmount, 50000);
  assert.equal(quote.totalAmount, 420000);
});


test("services are deferred and only discounted court charges require a deposit", () => {
  const quote = calculateBookingQuote([{ startTime: "18:00", endTime: "19:00", price: 200000 }], 20000, 100000, 50);
  assert.equal(quote.minimumDepositAmount, 90000);
  assert.equal(quote.remainingAmount, 190000);
});

test("online booking closes at the slot's start, in Vietnam time", () => {
  const slots = [{ date: "2026-10-01", startTime: "18:00" }];
  assert.equal(findStartedSlot(slots, new Date("2026-10-01T17:59:59+07:00")), undefined);
  assert.deepEqual(findStartedSlot(slots, new Date("2026-10-01T18:00:00+07:00")), slots[0]);
  assert.deepEqual(findStartedSlot(slots, new Date("2026-10-01T18:30:00+07:00")), slots[0]);
  // 18:00 Vietnam is 11:00 UTC; a server reading the wall clock as UTC would wrongly accept this.
  assert.deepEqual(findStartedSlot(slots, new Date("2026-10-01T11:00:00Z")), slots[0]);
});

test("only the slots that have started are flagged, across days", () => {
  const now = new Date("2026-10-01T09:30:00+07:00");
  const slots = [
    { date: "2026-10-02", startTime: "06:00" },
    { date: "2026-10-01", startTime: "10:00" },
    { date: "2026-10-01", startTime: "09:00" }
  ];
  assert.deepEqual(findStartedSlot(slots, now), slots[2]);
  assert.equal(findStartedSlot(slots.slice(0, 2), now), undefined);
});

test("court cancellation: online money stays PAID for an admin refund, counter money is refunded on the spot", () => {
  assert.deepEqual(courtCancellationPayment("PAID", 300000, 150000), { paymentStatus: "PAID", refundAmount: 0, refundByAdmin: 150000 });
  assert.deepEqual(courtCancellationPayment("PAID", 300000, 0), { paymentStatus: "REFUNDED", refundAmount: 300000, refundByAdmin: 0 });
  assert.deepEqual(courtCancellationPayment("UNPAID", 300000, 0), { paymentStatus: "UNPAID", refundAmount: 0, refundByAdmin: 0 });
});

test("the counter refunds what it took: the deposit or court charge, not services still on the tab", () => {
  assert.equal(counterCollectedAmount({ depositAmount: 100000, totalPrice: 450000 }), 100000);
  assert.equal(counterCollectedAmount({ depositAmount: "0", totalPrice: "300000" }), 300000);
});

test("a court finishes, cancels or marks no-show only from the statuses that allow it", () => {
  assert.deepEqual(COURT_BOOKING_TRANSITIONS.DEPOSIT_PAID, ["COMPLETED", "NO_SHOW", "CANCELLED"]);
  assert.deepEqual(COURT_BOOKING_TRANSITIONS.IN_PROGRESS, ["COMPLETED"]);
  assert.equal(COURT_BOOKING_TRANSITIONS.COMPLETED, undefined);
});

test("refund notice names the court, booking, customer and amount", () => {
  const event = refundRequiredAdminEvent(
    { id: "b1", bookingCode: "BK1", courtId: "c1", court: { name: "Sân A" }, user: { fullName: "Nguyễn Văn A", phone: "0900000000" } },
    150000,
    "Đối tác"
  );
  assert.equal(event.type, "REFUND_REQUIRED");
  assert.equal(event.content, "Đối tác Sân A đã huỷ đơn BK1 mà Nguyễn Văn A (0900000000) đã thanh toán online 150.000đ. Hãy hoàn tiền rồi cập nhật đơn sang Đã hoàn tiền.");
  assert.deepEqual(event.metadata, { bookingId: "b1", bookingCode: "BK1", courtId: "c1", amount: 150000 });
});

test("a customer's series refund notice names the customer, occurrence date, court and amount", () => {
  const event = customerCancelRefundAdminEvent(
    {
      id: "b2",
      bookingCode: "BK2",
      courtId: "c1",
      bookingDate: new Date("2026-12-08T00:00:00.000Z"),
      bookingSeriesId: "bs1",
      court: { name: "Sân A" },
      user: { fullName: "Nguyễn Văn A", phone: null }
    },
    200000
  );
  assert.equal(event.type, "REFUND_REQUIRED");
  assert.equal(
    event.content,
    "Nguyễn Văn A đã huỷ buổi BK2 ngày 08/12/2026 của lịch lặp hàng tuần tại Sân A trước giờ chơi ít nhất 24 giờ và đã thanh toán online 200.000đ. Hãy hoàn tiền rồi cập nhật đơn sang Đã hoàn tiền."
  );
  assert.deepEqual(event.metadata, { bookingId: "b2", bookingCode: "BK2", courtId: "c1", amount: 200000 });
});

test("a customer's refund notice for a booking outside any series names the booking", () => {
  const event = customerCancelRefundAdminEvent(
    { id: "b3", bookingCode: "BK3", courtId: "c1", bookingDate: new Date("2026-12-09T00:00:00.000Z"), bookingSeriesId: null, court: { name: "Sân A" }, user: null },
    150000
  );
  assert.equal(
    event.content,
    "Khách đã huỷ đơn BK3 ngày 09/12/2026 tại Sân A trước giờ chơi ít nhất 24 giờ và đã thanh toán online 150.000đ. Hãy hoàn tiền rồi cập nhật đơn sang Đã hoàn tiền."
  );
});

test("a customer's cancellation refunds everything paid online at least 24 hours ahead, nothing later", () => {
  const startAt = new Date("2026-12-08T11:00:00Z");
  assert.equal(customerCancelRefund(startAt, 200000, new Date("2026-12-07T11:00:00Z")), 200000);
  assert.equal(customerCancelRefund(startAt, 200000, new Date("2026-12-07T11:00:01Z")), 0);
  assert.equal(customerCancelRefund(startAt, 0, new Date("2026-12-01T00:00:00Z")), 0);
});

test("vietnamNow rolls the date over at Vietnam midnight, not UTC midnight", () => {
  assert.deepEqual(vietnamNow(new Date("2026-09-30T17:30:00Z")), { date: "2026-10-01", time: "00:30" });
  assert.deepEqual(vietnamNow(new Date("2026-10-01T16:59:00Z")), { date: "2026-10-01", time: "23:59" });
});
