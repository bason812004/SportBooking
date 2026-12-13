import { liveSyncService } from "../live-sync/liveSync.service.js";
import { announceCourtAvailability } from "../realtime/courtAvailability.js";
import { realtimeEvents } from "../realtime/realtime.events.js";
import { realtimeService } from "../realtime/realtime.service.js";
import { invalidateWeeklyScheduleCache } from "../weekly-schedule/weeklySchedule.service.js";
import { syncPaymentWithProvider } from "./payment.poller.js";
import { paymentRepository } from "./payment.repository.js";

type SyncablePendingPayment = {
  id: string;
  externalOrderId: string;
  paymentReference: string;
  amount: unknown;
  booking: { courtId: string };
};

/**
 * Expires a QR payment whose time is up: first checks the payment provider (when configured) so a customer
 * who paid just before the deadline is confirmed instead of cancelled; otherwise cancels the held bookings
 * and announces that the court's slots are free. This is the one write allowed on a GET (see CLAUDE.md).
 */
export async function expireQrPayment(paymentId: string, courtId: string, pendingPayment?: SyncablePendingPayment) {
  if (pendingPayment?.externalOrderId) {
    await syncPaymentWithProvider(pendingPayment);
  }
  const payment = await paymentRepository.expirePendingPayment(paymentId);
  invalidateWeeklyScheduleCache(courtId);
  announceCourtAvailability(courtId);
  if (payment?.status === "EXPIRED") {
    realtimeService.toUser(payment.userId, realtimeEvents.paymentExpired, { paymentId: payment.id, bookingId: payment.bookingId });
    realtimeService.toBooking(payment.bookingId, realtimeEvents.paymentExpired, { paymentId: payment.id, bookingId: payment.bookingId });
    realtimeService.toBooking(payment.bookingId, realtimeEvents.bookingExpired, { bookingId: payment.bookingId, paymentId: payment.id });
    await liveSyncService.bump(["bookings", "courts", "vouchers", "inventory"], { entityId: payment.id, action: "PAYMENT_EXPIRED" });
  }
  return payment;
}

/**
 * Expires every overdue QR payment (at most `limit`, oldest first) and announces each court's freed slots once.
 * Checks the payment provider first so paid-at-the-wire QRs are confirmed rather than wrongly expired.
 */
export async function expireOverdueQrPayments(limit = 50) {
  const overdue = await paymentRepository.findExpiredPending(limit);
  const courtIds = new Set<string>();
  let actuallyExpired = 0;
  for (const payment of overdue) {
    if (payment.externalOrderId && payment.paymentReference != null) {
      await syncPaymentWithProvider({
        id: payment.id,
        externalOrderId: payment.externalOrderId,
        paymentReference: payment.paymentReference,
        amount: payment.amount,
        booking: payment.booking
      });
    }
    const updated = await paymentRepository.expirePendingPayment(payment.id);
    if (updated?.status === "EXPIRED") {
      actuallyExpired += 1;
      realtimeService.toUser(updated.userId, realtimeEvents.paymentExpired, { paymentId: updated.id, bookingId: updated.bookingId });
      realtimeService.toBooking(updated.bookingId, realtimeEvents.paymentExpired, { paymentId: updated.id, bookingId: updated.bookingId });
      realtimeService.toBooking(updated.bookingId, realtimeEvents.bookingExpired, { bookingId: updated.bookingId, paymentId: updated.id });
    }
    courtIds.add(payment.booking.courtId);
  }
  for (const courtId of courtIds) {
    invalidateWeeklyScheduleCache(courtId);
    announceCourtAvailability(courtId);
  }
  if (actuallyExpired > 0) {
    await liveSyncService.bump(["bookings", "courts", "vouchers", "inventory"], { action: "PAYMENT_EXPIRED_SWEEP" });
  }
  return overdue.length;
}
