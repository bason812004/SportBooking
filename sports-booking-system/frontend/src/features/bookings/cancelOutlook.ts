const HOUR_MS = 60 * 60 * 1000;

export type CancelOutlook = "refundable" | "notRefundable" | "notCancellable";

/** Statuses a customer may cancel from (the backend also refuses a weekly series still waiting for its QR). */
export const CUSTOMER_CANCELLABLE_STATUSES = ["PENDING", "PENDING_PAYMENT", "CONFIRMED", "DEPOSIT_PAID"];

/** Booking dates and times are Vietnam wall-clock values. */
export function bookingStartsAt(date: string, time: string) {
  return new Date(`${date.slice(0, 10)}T${time.slice(0, 5)}:00+07:00`).getTime();
}

/**
 * What cancelling a booking now means, by the rule the backend applies (the policies page): paid and at least
 * 24 hours away, refunded; 2 to 24 hours away, not refunded (the court keeps it); under 2 hours, no longer possible.
 * Null when the booking's status cannot be cancelled at all.
 */
export function cancelOutlook(
  item: { date: string; time: string; bookingStatus: string; paymentStatus: string },
  now = Date.now(),
  cancellable: string[] = CUSTOMER_CANCELLABLE_STATUSES
): CancelOutlook | null {
  if (!cancellable.includes(item.bookingStatus)) return null;
  const left = bookingStartsAt(item.date, item.time) - now;
  if (left < 2 * HOUR_MS) return "notCancellable";
  return item.paymentStatus === "PAID" && left >= 24 * HOUR_MS ? "refundable" : "notRefundable";
}
