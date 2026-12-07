import type { BookingStatus, PaymentStatus } from "@prisma/client";
import { isFullHour, timeToMinutes, vietnamWallClock } from "../../shared/utils/time.js";

export type SlotInput = {
  date?: string;
  startTime: string;
  endTime: string;
};

export type PricedSlot = SlotInput & {
  price: number;
};

export type BlockingStatus = "PENDING" | "CONFIRMED" | "COMPLETED";

export function calculateDistanceKm(from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }) {
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const latitudeDelta = toRadians(to.latitude - from.latitude);
  const longitudeDelta = toRadians(to.longitude - from.longitude);
  const fromLatitude = toRadians(from.latitude);
  const toLatitude = toRadians(to.latitude);

  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((earthRadiusKm * c).toFixed(2));
}

export function checkBookingOverlap(left: SlotInput, right: SlotInput) {
  if (left.date && right.date && left.date !== right.date) {
    return false;
  }
  return timeToMinutes(left.startTime) < timeToMinutes(right.endTime) && timeToMinutes(left.endTime) > timeToMinutes(right.startTime);
}

export function validateSelectedSlots(slots: SlotInput[]) {
  if (!slots.length) return false;
  return slots.every((slot) => {
    const start = timeToMinutes(slot.startTime);
    const end = timeToMinutes(slot.endTime);
    return isFullHour(slot.startTime) && isFullHour(slot.endTime) && start < end && (end - start) % 60 === 0;
  });
}

export function calculateBookingQuote(slots: PricedSlot[], voucherDiscountAmount = 0, extraSubtotal = 0, depositPercent = 50) {
  const subtotal = slots.reduce((sum, slot) => sum + slot.price, 0) + extraSubtotal;
  const discount = Math.min(Math.max(voucherDiscountAmount, 0), subtotal);
  const totalAmount = subtotal - discount;
  const depositBase = Math.max(0, subtotal - extraSubtotal - discount);
  const minimumDepositAmount = calculateMinimumDeposit(depositBase, depositPercent);
  return {
    subtotal,
    voucherDiscountAmount: discount,
    totalAmount,
    minimumDepositAmount,
    remainingAmount: totalAmount - minimumDepositAmount
  };
}

export function calculateMinimumDeposit(totalAmount: number, depositPercent = 50) {
  if (depositPercent <= 0) return 0;
  return Math.ceil(totalAmount * (depositPercent / 100));
}

export function canCreateBookingCheckout(input: { totalAmount: number; paymentType: "DEPOSIT" | "FULL_PAYMENT" | "PAY_AT_COURT"; depositPercent?: number }) {
  if (input.totalAmount <= 0) return false;
  const requiresDeposit = Number(input.depositPercent ?? 0) > 0;
  if (input.paymentType === "FULL_PAYMENT") return true;
  if (input.paymentType === "DEPOSIT") return requiresDeposit;
  if (input.paymentType === "PAY_AT_COURT") return !requiresDeposit;
  return false;
}

/** First slot whose start time has already been reached; online booking closes at the slot's start. */
export function findStartedSlot<T extends { date: string; startTime: string }>(slots: T[], now = new Date()) {
  return slots.find((slot) => vietnamWallClock(slot.date, slot.startTime).getTime() <= now.getTime());
}

export function expirePendingPaymentAndReleaseSlots(expiresAt: Date, now = new Date()) {
  return expiresAt.getTime() <= now.getTime();
}

export function verifyPaymentWebhookIdempotency(existingTransactionId?: string | null) {
  return Boolean(existingTransactionId);
}

/**
 * Payment fields when the court (partner or its staff) cancels a booking. Money collected online sits in
 * the platform's account and nothing returns it automatically, so the booking stays PAID and an admin
 * refunds `refundByAdmin`, then marks it REFUNDED (the late-payment flow works the same way). Money taken
 * at the counter is handed back by the court on the spot, so the booking is REFUNDED immediately.
 */
export function courtCancellationPayment(paymentStatus: PaymentStatus, collectedAtCounter: number, onlineCollected: number) {
  if (paymentStatus !== "PAID") return { paymentStatus, refundAmount: 0, refundByAdmin: 0 };
  if (onlineCollected > 0) return { paymentStatus, refundAmount: 0, refundByAdmin: onlineCollected };
  return { paymentStatus: "REFUNDED" as PaymentStatus, refundAmount: collectedAtCounter, refundByAdmin: 0 };
}

/**
 * What the counter took for a booking it marked paid when creating it: the deposit or the court charge
 * (depositAmount), never the services, which are paid later at checkout. Older rows without it took the total.
 */
export function counterCollectedAmount(booking: { depositAmount: unknown; totalPrice: unknown }) {
  return Number(booking.depositAmount) > 0 ? Number(booking.depositAmount) : Number(booking.totalPrice);
}

/**
 * Where the court (partner or staff) may move a booking. Finishing it (COMPLETED) also needs the bill paid in
 * full, which the callers check; a booking already checked in can only be finished.
 */
export const COURT_BOOKING_TRANSITIONS: Partial<Record<BookingStatus, BookingStatus[]>> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["COMPLETED", "NO_SHOW", "CANCELLED"],
  DEPOSIT_PAID: ["COMPLETED", "NO_SHOW", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED"],
  CHECKOUT_PENDING: ["COMPLETED"]
};

/** Admin notice for money that arrived after its payment expired: the bookings stay cancelled and it is refunded. */
export function latePaymentRefundAdminEvent(paymentId: string, bookings: Array<{ id: string; bookingCode: string }>, amount: number) {
  return {
    title: "Cần hoàn tiền một khoản thanh toán trễ",
    content: `Khách đã chuyển ${new Intl.NumberFormat("vi-VN").format(amount)}đ cho đơn ${bookings.map((booking) => booking.bookingCode).join(", ")} sau khi đơn hết hạn và đã bị hủy. Hãy hoàn tiền rồi cập nhật đơn sang Đã hoàn tiền.`,
    type: "PAYMENT_LATE_REFUND",
    metadata: { paymentId, bookingIds: bookings.map((booking) => booking.id), amount }
  };
}

/**
 * Admin notice for the share of a payment that covered bookings cancelled while its QR was still open (one day of a
 * multi-day order, or the whole booking). Those stay cancelled; the rest of the order, if any, is confirmed.
 */
export function cancelledBeforePaymentRefundAdminEvent(paymentId: string, bookings: Array<{ id: string; bookingCode: string }>, amount: number) {
  return {
    title: "Cần hoàn tiền cho buổi đã huỷ trước khi thanh toán",
    content: `Khách đã thanh toán cho đơn có ${bookings.map((booking) => booking.bookingCode).join(", ")}, nhưng các buổi này đã bị huỷ trước khi tiền về nên vẫn giữ trạng thái huỷ. Phần tiền của chúng là ${new Intl.NumberFormat("vi-VN").format(amount)}đ. Hãy hoàn tiền rồi cập nhật các buổi này sang Đã hoàn tiền.`,
    type: "PAYMENT_LATE_REFUND",
    metadata: { paymentId, bookingIds: bookings.map((booking) => booking.id), amount }
  };
}

/**
 * Admin notice for money that did not match its payment's amount (the QR carries the exact amount, so the customer
 * changed it or transferred by hand): the payment failed and its bookings were cancelled, so all of it is refunded.
 */
export function wrongAmountRefundAdminEvent(
  paymentId: string,
  bookings: Array<{ id: string; bookingCode: string }>,
  amount: number,
  expectedAmount: number
) {
  const vnd = (value: number) => `${new Intl.NumberFormat("vi-VN").format(value)}đ`;
  return {
    title: "Cần hoàn tiền một khoản chuyển sai số tiền",
    content: `Khách đã chuyển ${vnd(amount)} cho đơn ${bookings.map((booking) => booking.bookingCode).join(", ")}, trong khi số tiền cần thanh toán là ${vnd(expectedAmount)}, nên thanh toán không được ghi nhận và đơn đã bị huỷ. Hãy hoàn ${vnd(amount)} cho khách rồi cập nhật đơn sang Đã hoàn tiền.`,
    type: "PAYMENT_LATE_REFUND",
    metadata: { paymentId, bookingIds: bookings.map((booking) => booking.id), amount }
  };
}

/** A customer who cancels at least this long before the booking starts gets back everything paid online for it. */
export const CUSTOMER_REFUND_NOTICE_MS = 24 * 60 * 60 * 1000;

/**
 * What a customer's own cancellation refunds (the policies page, "Đổi trả & Hoàn tiền"): all the online money paid
 * for the booking when it starts at least 24 hours later, nothing otherwise (the court keeps it as a cancellation fee).
 */
export function customerCancelRefund(startAt: Date, onlineCollected: number, now = new Date()) {
  if (onlineCollected <= 0) return 0;
  return startAt.getTime() - now.getTime() >= CUSTOMER_REFUND_NOTICE_MS ? onlineCollected : 0;
}

/**
 * Admin notice for money the platform has to return after a customer cancelled a booking (or an occurrence of their
 * weekly series) paid online, at least 24 hours before it starts. Same type and metadata as `refundRequiredAdminEvent`.
 */
export function customerCancelRefundAdminEvent(
  booking: {
    id: string;
    bookingCode: string;
    courtId: string;
    bookingDate: Date;
    bookingSeriesId?: string | null;
    court: { name: string };
    user?: { fullName: string; phone: string | null } | null;
  },
  amount: number
) {
  const customer = booking.user ? `${booking.user.fullName}${booking.user.phone ? ` (${booking.user.phone})` : ""}` : "Khách";
  const [year, month, day] = booking.bookingDate.toISOString().slice(0, 10).split("-");
  const what = booking.bookingSeriesId
    ? `buổi ${booking.bookingCode} ngày ${day}/${month}/${year} của lịch lặp hàng tuần`
    : `đơn ${booking.bookingCode} ngày ${day}/${month}/${year}`;
  return {
    title: "Cần hoàn tiền cho khách",
    content: `${customer} đã huỷ ${what} tại ${booking.court.name} trước giờ chơi ít nhất 24 giờ và đã thanh toán online ${new Intl.NumberFormat("vi-VN").format(amount)}đ. Hãy hoàn tiền rồi cập nhật đơn sang Đã hoàn tiền.`,
    type: "REFUND_REQUIRED",
    metadata: { bookingId: booking.id, bookingCode: booking.bookingCode, courtId: booking.courtId, amount }
  };
}

/** Admin notice for money the platform has to return after the court cancelled a booking paid online. */
export function refundRequiredAdminEvent(
  booking: { id: string; bookingCode: string; courtId: string; court: { name: string }; user?: { fullName: string; phone: string | null } | null },
  amount: number,
  cancelledBy: "Đối tác" | "Nhân viên sân"
) {
  const customer = booking.user ? `${booking.user.fullName}${booking.user.phone ? ` (${booking.user.phone})` : ""}` : "khách";
  return {
    title: "Cần hoàn tiền cho khách",
    content: `${cancelledBy} ${booking.court.name} đã huỷ đơn ${booking.bookingCode} mà ${customer} đã thanh toán online ${new Intl.NumberFormat("vi-VN").format(amount)}đ. Hãy hoàn tiền rồi cập nhật đơn sang Đã hoàn tiền.`,
    type: "REFUND_REQUIRED",
    metadata: { bookingId: booking.id, bookingCode: booking.bookingCode, courtId: booking.courtId, amount }
  };
}
