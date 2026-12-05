import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { BookingStatus } from "@prisma/client";

mock.module("../../config/db.js", { namedExports: { prisma: {} } });
const { partnerRepository, servingClauses } = await import("./partner.repository.js");

const date = new Date("2026-10-24T00:00:00.000Z");
const time = new Date("1970-01-01T19:30:00.000Z");

test("serving filter is combined with the other filters, not replacing the search", () => {
  const where = partnerRepository.bookingWhere("p1", { status: BookingStatus.CONFIRMED, servingAt: { date, time }, search: "BK" });
  assert.equal(where.bookingStatus, BookingStatus.CONFIRMED);
  assert.equal((where.OR as unknown[]).length, 3, "search OR must not be replaced by the serving clauses");
  assert.deepEqual(where.AND, servingClauses(date, time));
});

test("serving means in play now: started, not ended (or checked in), from today or a late session of yesterday", () => {
  const [statuses, days, started, notEnded] = servingClauses(date, time) as any[];
  assert.deepEqual(statuses.bookingStatus.in, ["PENDING", "CONFIRMED", "DEPOSIT_PAID", "IN_PROGRESS", "CHECKOUT_PENDING"]);
  // An old booking nobody closed is overdue, not served.
  assert.deepEqual(days.bookingDate, { gte: new Date("2026-10-23T00:00:00.000Z"), lte: date });
  assert.deepEqual(started.OR, [{ bookingDate: { lt: date } }, { bookingDate: date, startTime: { lte: time } }]);
  assert.deepEqual(notEnded.OR[0], { bookingStatus: { in: ["IN_PROGRESS", "CHECKOUT_PENDING"] } });
  // Today's booking still running; one ending at midnight is stored as 00:00.
  assert.deepEqual(notEnded.OR[1], {
    bookingDate: date,
    OR: [{ endTime: { gt: time } }, { endTime: new Date("1970-01-01T00:00:00.000Z") }]
  });
});

test("without the serving filter no AND clause is added", () => {
  const where = partnerRepository.bookingWhere("p1", { courtId: "c1" });
  assert.equal(where.AND, undefined);
  assert.equal(where.courtId, "c1");
});
