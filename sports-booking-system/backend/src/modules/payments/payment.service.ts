import { env } from "../../config/env.js";
import { ForbiddenError, NotFoundError } from "../../shared/errors/AppError.js";
import { liveSyncService } from "../live-sync/liveSync.service.js";
import { notificationService } from "../notifications/notification.service.js";
import { announceCourtAvailability } from "../realtime/courtAvailability.js";
import { realtimeEvents } from "../realtime/realtime.events.js";
import { realtimeService } from "../realtime/realtime.service.js";
import { expireQrPayment } from "./payment.expiry.js";
import { paymentRepository } from "./payment.repository.js";
import { paymentProvider } from "./providers/index.js";

function notifyPaymentResult(result: Awaited<ReturnType<typeof paymentRepository.applyWebhook>>) {
  if (!result) return;
  const payment = result.payment;
  const paymentEvent = payment.status === "PAID" ? realtimeEvents.paymentPaid : realtimeEvents.paymentFailed;
  realtimeService.toUser(payment.userId, paymentEvent, payment);
  announceCourtAvailability(payment.booking.courtId);
  if ("bookings" in result && result.bookings) {
    for (const booking of result.bookings) {
      realtimeService.toBooking(booking.id, paymentEvent, payment);
      if (payment.status === "PAID") {
        realtimeService.toBooking(booking.id, realtimeEvents.bookingConfirmed, { bookingId: booking.id, paymentId: payment.id });
      }
    }
  } else {
    realtimeService.toBooking(payment.bookingId, paymentEvent, payment);
    if (payment.status === "PAID") {
      realtimeService.toBooking(payment.bookingId, realtimeEvents.bookingConfirmed, { bookingId: payment.bookingId, paymentId: payment.id });
    }
  }
  if ("settlements" in result && result.settlements) {
    for (const settlement of result.settlements) {
      realtimeService.toPartner(settlement.partnerId, realtimeEvents.settlementUpdated, settlement);
      realtimeService.toAdmin(realtimeEvents.settlementUpdated, settlement);
      realtimeService.toPartner(settlement.partnerId, realtimeEvents.walletUpdated, { partnerId: settlement.partnerId });
      realtimeService.toAdmin(realtimeEvents.walletUpdated, { partnerId: settlement.partnerId });
    }
  }
}

// Money arrived after the booking expired; the booking stays cancelled and the customer is told the money
// comes back. The admins who issue the refund (PATCH /admin/bookings/:id/admin -> REFUNDED) are notified
// through the outbox inside applyWebhook's transaction, so their notice cannot be lost here.
async function notifyLatePaymentRefund(result: { payment: { id: string; userId: string }; bookings: Array<{ id: string; bookingCode: string }>; lateRefund: { amount: number } }) {
  const amount = `${new Intl.NumberFormat("vi-VN").format(result.lateRefund.amount)}đ`;
  const codes = result.bookings.map((booking) => booking.bookingCode).join(", ");
  try {
    await notificationService.create({
      userId: result.payment.userId,
      title: "Thanh toán đến sau khi đơn đã hết hạn",
      content: `Đơn ${codes} đã bị hủy vì quá thời gian thanh toán, nên khoản ${amount} bạn vừa chuyển sẽ được hoàn lại.`,
      type: "PAYMENT_LATE_REFUND",
      metadata: { paymentId: result.payment.id, bookingIds: result.bookings.map((booking) => booking.id), amount: result.lateRefund.amount }
    });
  } catch (error) {
    // The payment itself is already recorded; a failed notice must not fail the provider's webhook call.
    console.error("[PaymentLateRefund] Notification failed:", error);
  }
}

// Bookings of the payment were cancelled before the money came: they stay cancelled and their share is refunded.
// Admins are notified through the outbox inside applyWebhook's transaction.
async function notifyCancelledBookingRefund(
  result: { payment: { id: string; userId: string } },
  refund: { amount: number; bookings: Array<{ id: string; bookingCode: string }>; confirmedCount: number }
) {
  const amount = `${new Intl.NumberFormat("vi-VN").format(refund.amount)}đ`;
  const codes = refund.bookings.map((booking) => booking.bookingCode).join(", ");
  try {
    await notificationService.create({
      userId: result.payment.userId,
      title: "Buổi đã huỷ sẽ được hoàn tiền",
      content: `${codes} đã bị huỷ trước khi thanh toán của bạn được ghi nhận, nên khoản ${amount} của ${refund.bookings.length > 1 ? "các buổi này" : "buổi này"} sẽ được hoàn lại.${refund.confirmedCount > 0 ? " Các buổi còn lại của đơn đã được xác nhận." : ""}`,
      type: "PAYMENT_LATE_REFUND",
      metadata: { paymentId: result.payment.id, bookingIds: refund.bookings.map((booking) => booking.id), amount: refund.amount }
    });
  } catch (error) {
    console.error("[PaymentCancelledRefund] Notification failed:", error);
  }
}

// The money did not match the amount asked for, so the payment failed, the bookings were cancelled and all of it
// comes back. Admins are notified through the outbox inside applyWebhook's transaction.
async function notifyWrongAmountRefund(
  result: { payment: { id: string; userId: string }; bookings: Array<{ id: string; bookingCode: string }> },
  refund: { amount: number; expectedAmount: number }
) {
  const vnd = (value: number) => `${new Intl.NumberFormat("vi-VN").format(value)}đ`;
  const codes = result.bookings.map((booking) => booking.bookingCode).join(", ");
  try {
    await notificationService.create({
      userId: result.payment.userId,
      title: "Số tiền chuyển không khớp với đơn",
      content: `Bạn đã chuyển ${vnd(refund.amount)} trong khi đơn ${codes} cần thanh toán ${vnd(refund.expectedAmount)}, nên thanh toán không được ghi nhận và đơn đã bị huỷ. Khoản ${vnd(refund.amount)} sẽ được hoàn lại cho bạn.`,
      type: "PAYMENT_LATE_REFUND",
      metadata: { paymentId: result.payment.id, bookingIds: result.bookings.map((booking) => booking.id), amount: refund.amount }
    });
  } catch (error) {
    console.error("[PaymentWrongAmountRefund] Notification failed:", error);
  }
}

/** Tells the customer about money that has to come back, whichever path (webhook, poller, dev completion) applied it. */
export async function notifyRefundsOwed(result: NonNullable<Awaited<ReturnType<typeof paymentRepository.applyWebhook>>>) {
  if ("lateRefund" in result && result.lateRefund) await notifyLatePaymentRefund(result);
  if ("cancelledRefund" in result && result.cancelledRefund) await notifyCancelledBookingRefund(result, result.cancelledRefund);
  if ("wrongAmountRefund" in result && result.wrongAmountRefund) await notifyWrongAmountRefund(result, result.wrongAmountRefund);
}

function serializePaymentDetail<
  T extends { booking?: { court?: { deposit_percent?: unknown } & Record<string, unknown> } & Record<string, unknown> }
>(payment: T) {
  if (!payment.booking?.court) return payment;
  const rawDeposit = payment.booking.court.deposit_percent;
  const depositPercent = rawDeposit != null && Number(rawDeposit) > 0 ? Number(rawDeposit) : null;
  return {
    ...payment,
    booking: {
      ...payment.booking,
      court: {
        ...payment.booking.court,
        depositPercent
      }
    }
  };
}

export const paymentService = {
  async detail(userId: string, paymentId: string) {
    const payment = await paymentRepository.findForUser(paymentId, userId);
    if (!payment) throw new NotFoundError("Khong tim thay thanh toan");
    if ((payment.status === "PENDING" || payment.status === "UNPAID") && payment.expiresAt.getTime() <= Date.now()) {
      await expireQrPayment(payment.id, payment.booking.courtId, {
        id: payment.id,
        externalOrderId: payment.externalOrderId,
        paymentReference: payment.paymentReference,
        amount: payment.amount,
        booking: { courtId: payment.booking.courtId }
      });
      const expiredPayment = await paymentRepository.findForUser(paymentId, userId);
      if (!expiredPayment) throw new NotFoundError("Khong tim thay thanh toan");
      return serializePaymentDetail(expiredPayment);
    }
    return serializePaymentDetail(payment);
  },

  async status(userId: string, paymentId: string) {
    const payment = await this.detail(userId, paymentId);
    return {
      id: payment.id,
      bookingId: payment.bookingId,
      status: payment.status,
      bookingStatus: payment.booking.bookingStatus,
      amount: Number(payment.amount),
      expiresAt: payment.expiresAt,
      paidAt: payment.paidAt
    };
  },

  async webhook(provider: string, payload: unknown, headers: Record<string, string | string[] | undefined>) {
    if (!provider || provider.toUpperCase() !== env.PAYMENT_PROVIDER.toUpperCase()) throw new ForbiddenError("Provider thanh toán không hợp lệ");
    const verified = await paymentProvider.verifyWebhook(payload, headers);
    if (verified.verificationOnly) return { ok: true, verification: true };
    const result = await paymentRepository.applyWebhook({
      ...verified,
      rawPayload: verified.rawPayload as any
    });
    if (!result) throw new NotFoundError("Khong tim thay giao dich thanh toan");
    notifyPaymentResult(result);
    await notifyRefundsOwed(result);
    if (!result.idempotent) {
      await liveSyncService.bump(
        result.payment.status === "PAID"
          ? ["bookings", "courts", "finance", "notifications"]
          : ["bookings", "courts", "finance", "vouchers", "inventory", "notifications"],
        { entityId: result.payment.id, action: `PAYMENT_${result.payment.status}` }
      );
    }
    return { ok: true, idempotent: result.idempotent };
  },

  /** Manual completion is a dev/QA shortcut only; in production money is confirmed by the provider. */
  manualCompletionAllowed() {
    return env.NODE_ENV !== "production";
  },

  // Dev-only shortcut so QA/testers can complete a booking payment without scanning a real QR
  // code. Disabled outside development so it can never be used to fake a payment in production.
  async devMarkPaid(userId: string, paymentId: string) {
    if (!this.manualCompletionAllowed()) {
      throw new ForbiddenError("Chuc nang nay khong kha dung o moi truong production");
    }
    const payment = await paymentRepository.findForUser(paymentId, userId);
    if (!payment) throw new NotFoundError("Khong tim thay thanh toan");
    return this.devCompletePayment(payment, userId);
  },

  /**
   * Completes a pending payment through applyWebhook, the same path a provider confirmation takes,
   * so settlements, the partner wallet and realtime updates stay consistent. Callers check access.
   */
  async devCompletePayment(
    payment: { status: string; externalOrderId: string; paymentReference: string; amount: unknown },
    markedBy: string
  ) {
    if (!this.manualCompletionAllowed()) {
      throw new ForbiddenError("Chuc nang nay khong kha dung o moi truong production");
    }
    if (payment.status !== "PENDING" && payment.status !== "UNPAID") {
      return { ok: true, idempotent: true };
    }

    const result = await paymentRepository.applyWebhook({
      provider: "DEV_TEST",
      externalOrderId: payment.externalOrderId ?? payment.paymentReference,
      externalTransactionId: `DEV_${Date.now()}`,
      status: "PAID",
      amount: Number(payment.amount),
      rawPayload: { dev: true, markedBy } as any,
      paymentReference: payment.paymentReference
    });
    if (!result) throw new NotFoundError("Khong tim thay giao dich thanh toan");
    notifyPaymentResult(result);
    await notifyRefundsOwed(result);
    if (!result.idempotent) {
      await liveSyncService.bump(
        result.payment.status === "PAID"
          ? ["bookings", "courts", "finance", "notifications"]
          : ["bookings", "courts", "finance", "vouchers", "inventory", "notifications"],
        { entityId: result.payment.id, action: `PAYMENT_${result.payment.status}` }
      );
    }
    return { ok: true, idempotent: result.idempotent };
  }
};
