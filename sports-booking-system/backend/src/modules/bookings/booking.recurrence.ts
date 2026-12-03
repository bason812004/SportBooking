import { ValidationError } from "../../shared/errors/AppError.js";
import { addWeeks, timeToMinutes } from "../../shared/utils/time.js";

/** A customer repeats the days picked for 2 to 4 weeks in a row (the first week included). */
export const MIN_REPEAT_WEEKS = 2;
export const MAX_REPEAT_WEEKS = 4;

const DAY_MS = 24 * 60 * 60 * 1000;

export type OccurrenceStatus = "AVAILABLE" | "BOOKED" | "BLOCKED" | "NO_PRICE";

type TemplateSlot = { date?: string; startTime: string; endTime: string; courtSurfaceId?: string };
type TemplateDay<S extends TemplateSlot> = { bookingDate: string; slots: S[] };

/**
 * The days a customer picked are the first week of the series: each one repeats on its weekday, so they must be
 * different days within 7 days in a row (otherwise a later week lands on an earlier pick), and a slot cannot carry
 * a date other than its day's.
 */
export function assertRepeatTemplate<S extends TemplateSlot>(days: TemplateDay<S>[]) {
  if (!days.length) throw new ValidationError("Vui lòng chọn ít nhất một khung giờ để lặp lại hàng tuần");
  const dates = days.map((day) => day.bookingDate.slice(0, 10));
  if (new Set(dates).size !== dates.length) throw new ValidationError("Mỗi ngày chỉ được chọn một lần khi lặp lịch hàng tuần");
  const sorted = [...dates].sort();
  const span = (Date.parse(`${sorted[sorted.length - 1]}T00:00:00Z`) - Date.parse(`${sorted[0]}T00:00:00Z`)) / DAY_MS;
  if (span > 6) throw new ValidationError("Chỉ lặp lịch được khi các khung giờ đã chọn nằm trong cùng 7 ngày liên tiếp");
  for (const day of days) {
    for (const slot of day.slots) {
      if (slot.date && slot.date.slice(0, 10) !== day.bookingDate.slice(0, 10)) {
        throw new ValidationError("Khung giờ không khớp với ngày đã chọn");
      }
    }
  }
}

/** Every occurrence of the picked days over `weeks` weeks, in date order; each slot carries its occurrence's date. */
export function expandWeeklyDays<S extends TemplateSlot>(days: TemplateDay<S>[], weeks: number) {
  return Array.from({ length: weeks }, (_, week) =>
    days.map((day, templateIndex) => {
      const bookingDate = addWeeks(day.bookingDate.slice(0, 10), week);
      return { templateIndex, week, bookingDate, slots: day.slots.map((slot) => ({ ...slot, date: bookingDate })) };
    })
  )
    .flat()
    .sort((left, right) => left.bookingDate.localeCompare(right.bookingDate));
}

/** What a `booking_series` row records for one picked day: its first sub-court, earliest start and whole span. */
export function seriesTemplateOf<S extends TemplateSlot>(day: TemplateDay<S>) {
  const sorted = [...day.slots].sort((left, right) => left.startTime.localeCompare(right.startTime));
  const startTime = sorted[0].startTime.slice(0, 5);
  const latestEnd = Math.max(...sorted.map((slot) => timeToMinutes(slot.endTime.slice(0, 5))));
  return {
    courtSurfaceId: sorted[0].courtSurfaceId ?? null,
    startTime,
    durationMinutes: latestEnd - timeToMinutes(startTime),
    firstBookingDate: day.bookingDate.slice(0, 10)
  };
}

/**
 * Splits the occurrences for checkout. The customer saw each one's status and chose `skipDates`, so every occurrence
 * they kept must still be free: `changed` lists those that are not (the amount to pay would differ from the quote).
 */
export function splitAgreedOccurrences<O extends { bookingDate: string; status: OccurrenceStatus }>(occurrences: O[], skipDates: string[]) {
  const skip = new Set(skipDates.map((date) => date.slice(0, 10)));
  const kept = occurrences.filter((occurrence) => !skip.has(occurrence.bookingDate));
  return {
    bookable: kept.filter((occurrence) => occurrence.status === "AVAILABLE"),
    changed: kept.filter((occurrence) => occurrence.status !== "AVAILABLE")
  };
}
