import { announceCourtAvailability } from "../realtime/courtAvailability.js";
import { paymentRepository } from "./payment.repository.js";

/**
 * Expires a QR payment whose time is up: the bookings it holds are cancelled and the court's open schedules hear
 * that the slots are free. This is the one write allowed on a GET (see CLAUDE.md): the payment status reads (the
 * customer's and the counter's) call it as soon as they see an overdue QR, so nobody waits for the minute sweep in
 * payment.poller.ts, which does the same.
 */
export async function expireQrPayment(paymentId: string, courtId: string) {
  const payment = await paymentRepository.expirePendingPayment(paymentId);
  announceCourtAvailability(courtId);
  return payment;
}
