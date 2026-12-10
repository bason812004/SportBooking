import { announceCourtAvailability } from "../realtime/courtAvailability.js";
import { invalidateWeeklyScheduleCache } from "../weekly-schedule/weeklySchedule.service.js";
import { paymentRepository } from "./payment.repository.js";

/**
 * Expires a QR payment whose time is up: the bookings it holds are cancelled and the court's open schedules hear
 * that the slots are free. This is the one write allowed on a GET (see CLAUDE.md): the payment status reads (the
 * customer's and the counter's) call it as soon as they see an overdue QR, so nobody waits for the sweep below.
 */
export async function expireQrPayment(paymentId: string, courtId: string) {
  const payment = await paymentRepository.expirePendingPayment(paymentId);
  announceCourtAvailability(courtId);
  return payment;
}

/**
 * Expires every overdue QR payment (at most `limit`, oldest first) and announces each court's freed slots once.
 * Until it runs, an abandoned QR keeps its slots taken for everyone else. A long-running server sweeps every minute
 * (payment.poller.ts); on Vercel, where nothing runs between requests, the scheduled-jobs endpoint and the
 * once-a-minute request tick run it (modules/scheduled-jobs). Returns how many payments it looked at.
 */
export async function expireOverdueQrPayments(limit = 50) {
  const overdue = await paymentRepository.findExpiredPending(limit);
  const courtIds = new Set<string>();
  for (const payment of overdue) {
    await paymentRepository.expirePendingPayment(payment.id);
    courtIds.add(payment.booking.courtId);
  }
  for (const courtId of courtIds) {
    invalidateWeeklyScheduleCache(courtId);
    announceCourtAvailability(courtId);
  }
  return overdue.length;
}
