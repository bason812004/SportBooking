import assert from "node:assert/strict";
import test from "node:test";
import { ValidationError } from "../../shared/errors/AppError.js";
import {
  assertRepeatTemplate,
  expandWeeklyDays,
  seriesTemplateOf,
  splitAgreedOccurrences
} from "./booking.recurrence.js";
import { bookingCheckoutSchema, bookingQuoteSchema } from "./booking.validation.js";

const tuesday = { bookingDate: "2026-12-01", slots: [{ startTime: "18:00", endTime: "19:00", courtSurfaceId: "csf1" }] };
const thursday = { bookingDate: "2026-12-03", slots: [{ startTime: "19:00", endTime: "20:00", courtSurfaceId: "csf2" }] };

test("each picked day repeats on its weekday, in date order, and its slots carry the occurrence date", () => {
  const occurrences = expandWeeklyDays([thursday, tuesday], 3);
  assert.deepEqual(
    occurrences.map((item) => [item.bookingDate, item.week, item.templateIndex]),
    [
      ["2026-12-01", 0, 1],
      ["2026-12-03", 0, 0],
      ["2026-12-08", 1, 1],
      ["2026-12-10", 1, 0],
      ["2026-12-15", 2, 1],
      ["2026-12-17", 2, 0]
    ]
  );
  assert.deepEqual(occurrences[2].slots, [{ startTime: "18:00", endTime: "19:00", courtSurfaceId: "csf1", date: "2026-12-08" }]);
});

test("weeks cross month and year ends", () => {
  const occurrences = expandWeeklyDays([{ bookingDate: "2026-12-22", slots: [{ startTime: "06:00", endTime: "07:00" }] }], 4);
  assert.deepEqual(occurrences.map((item) => item.bookingDate), ["2026-12-22", "2026-12-29", "2027-01-05", "2027-01-12"]);
});

test("the first week must be different days within 7 days in a row", () => {
  assert.doesNotThrow(() => assertRepeatTemplate([tuesday, thursday]));
  assert.doesNotThrow(() => assertRepeatTemplate([tuesday, { ...tuesday, bookingDate: "2026-12-07" }]));
  // 8 days apart: the second week of the first pick would land after the second pick.
  assert.throws(() => assertRepeatTemplate([tuesday, { ...tuesday, bookingDate: "2026-12-08" }]), ValidationError);
  assert.throws(() => assertRepeatTemplate([tuesday, tuesday]), ValidationError);
  assert.throws(() => assertRepeatTemplate([]), ValidationError);
});

test("a slot carrying another day's date is refused", () => {
  assert.throws(
    () => assertRepeatTemplate([{ bookingDate: "2026-12-01", slots: [{ date: "2026-12-02", startTime: "18:00", endTime: "19:00" }] }]),
    ValidationError
  );
});

test("a series row records the day's first sub-court, earliest start and whole span", () => {
  const day = {
    bookingDate: "2026-12-01",
    slots: [
      { startTime: "20:00", endTime: "21:00", courtSurfaceId: "csf2" },
      { startTime: "18:00", endTime: "19:00", courtSurfaceId: "csf1" }
    ]
  };
  assert.deepEqual(seriesTemplateOf(day), { courtSurfaceId: "csf1", startTime: "18:00", durationMinutes: 180, firstBookingDate: "2026-12-01" });
});

test("checkout books the agreed occurrences and reports those no longer free", () => {
  const occurrences = [
    { bookingDate: "2026-12-01", status: "AVAILABLE" as const },
    { bookingDate: "2026-12-08", status: "BOOKED" as const },
    { bookingDate: "2026-12-15", status: "AVAILABLE" as const },
    { bookingDate: "2026-12-22", status: "BLOCKED" as const }
  ];
  // The customer saw week 2 taken and skipped it, and also left week 3 out.
  const agreed = splitAgreedOccurrences(occurrences, ["2026-12-08", "2026-12-15"]);
  assert.deepEqual(agreed.bookable.map((item) => item.bookingDate), ["2026-12-01"]);
  // Week 4 was free when quoted but is blocked now: the amount would differ from what they saw.
  assert.deepEqual(agreed.changed.map((item) => item.bookingDate), ["2026-12-22"]);
});

const quoteBody = { courtId: "c1", days: [tuesday], repeatWeeks: 4, skipDates: ["2026-12-15"] };

test("the quote and checkout schemas keep repeatWeeks and skipDates (unknown fields are stripped)", () => {
  const quote = bookingQuoteSchema.parse({ body: quoteBody, query: {}, params: {} });
  assert.equal(quote.body.repeatWeeks, 4);
  assert.deepEqual(quote.body.skipDates, ["2026-12-15"]);
  const checkout = bookingCheckoutSchema.parse({ body: { ...quoteBody, paymentType: "FULL_PAYMENT" }, query: {}, params: {} });
  assert.equal(checkout.body.repeatWeeks, 4);
  assert.deepEqual(checkout.body.skipDates, ["2026-12-15"]);
});

test("a series repeats for 2 to 4 weeks over at most 7 picked days", () => {
  assert.throws(() => bookingQuoteSchema.parse({ body: { ...quoteBody, repeatWeeks: 5 } }));
  assert.throws(() => bookingQuoteSchema.parse({ body: { ...quoteBody, repeatWeeks: 1 } }));
  const eightDays = Array.from({ length: 8 }, (_, index) => ({ ...tuesday, bookingDate: `2026-12-0${index + 1}` }));
  assert.throws(() => bookingQuoteSchema.parse({ body: { ...quoteBody, days: eightDays } }));
  // Without repeatWeeks a multi-day order still takes up to 14 days.
  assert.doesNotThrow(() => bookingQuoteSchema.parse({ body: { courtId: "c1", days: eightDays } }));
});
