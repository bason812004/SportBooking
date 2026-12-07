import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { createDynamicFakePrisma } from "../../shared/testing/fakePrisma.js";
import { timeToDate, toDbDate } from "../../shared/utils/time.js";

const fake = createDynamicFakePrisma();
mock.module("../../config/db.js", { namedExports: { prisma: fake.client } });
mock.module("../../config/env.js", { namedExports: { env: {} } });

const { bookingRepository } = await import("./booking.repository.js");

const row = (date: string, start: string, end: string) => ({ startTime: timeToDate(start), endTime: timeToDate(end), date: toDbDate(date) });

/** A client whose booking slots and availability blocks are the given rows; records the queries' filters. */
function client(bookedSlots: Array<{ date: string; start: string; end: string; surface: string | null }>, blocks: typeof bookedSlots = []) {
  const queries: any[] = [];
  return {
    queries,
    client: {
      bookingSlot: {
        findMany: async (args: any) => {
          queries.push(args.where);
          return bookedSlots.map((slot) => {
            const { date, ...times } = row(slot.date, slot.start, slot.end);
            return { ...times, bookingDate: date, court_surface_id: slot.surface };
          });
        }
      },
      courtAvailabilityBlock: {
        findMany: async (args: any) => {
          queries.push(args.where);
          return blocks.map((block) => {
            const { date, ...times } = row(block.date, block.start, block.end);
            return { ...times, blockDate: date, courtSurfaceId: block.surface };
          });
        }
      }
    } as any
  };
}

describe("booking.repository slotProblems", () => {
  it("reports each slot taken by a booking or an active block, in order, in two queries", async () => {
    const db = client(
      [{ date: "2026-12-01", start: "18:00", end: "19:00", surface: "csf1" }],
      [{ date: "2026-12-08", start: "17:00", end: "20:00", surface: null }]
    );
    const problems = await bookingRepository.slotProblems(db.client, "c1", [
      { date: "2026-12-01", startTime: "18:00", endTime: "19:00", courtSurfaceId: "csf1" },
      { date: "2026-12-01", startTime: "19:00", endTime: "20:00", courtSurfaceId: "csf1" },
      { date: "2026-12-08", startTime: "18:00", endTime: "19:00", courtSurfaceId: "csf1" },
      { date: "2026-12-15", startTime: "18:00", endTime: "19:00", courtSurfaceId: "csf1" }
    ]);
    assert.deepEqual(problems, ["BOOKED", null, "BLOCKED", null]);
    assert.equal(db.queries.length, 2);
    assert.equal(db.queries[1].status, "ACTIVE");
    assert.deepEqual(db.queries[0].bookingDate.in.map((date: Date) => date.toISOString().slice(0, 10)), ["2026-12-01", "2026-12-08", "2026-12-15"]);
  });

  it("a sub-court is taken by itself or by the whole court, not by another sub-court", async () => {
    const db = client([
      { date: "2026-12-01", start: "18:00", end: "19:00", surface: "csf2" },
      { date: "2026-12-01", start: "20:00", end: "21:00", surface: null }
    ]);
    const problems = await bookingRepository.slotProblems(db.client, "c1", [
      { date: "2026-12-01", startTime: "18:00", endTime: "19:00", courtSurfaceId: "csf1" },
      { date: "2026-12-01", startTime: "20:00", endTime: "21:00", courtSurfaceId: "csf1" },
      // Without a sub-court anything at the court takes it.
      { date: "2026-12-01", startTime: "18:00", endTime: "19:00" }
    ]);
    assert.deepEqual(problems, [null, "BOOKED", "BOOKED"]);
  });

  it("the checkout's in-transaction check is truthy for a blocked slot", async () => {
    const db = client([], [{ date: "2026-12-01", start: "06:00", end: "12:00", surface: "csf1" }]);
    const conflicts = await bookingRepository.findConflictsInTransaction(db.client, "c1", "2026-12-01", [
      { startTime: "07:00", endTime: "08:00", courtSurfaceId: "csf1" },
      { startTime: "12:00", endTime: "13:00", courtSurfaceId: "csf1" }
    ]);
    assert.deepEqual(conflicts.map(Boolean), [true, false]);
  });
});
