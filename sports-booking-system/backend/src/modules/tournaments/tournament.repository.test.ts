import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";

const writes: any[] = [];
mock.module("../../config/db.js", { namedExports: { prisma: {
  tournament: {
    create: async (args: any) => { writes.push(["create", args]); return args.data; },
    update: async (args: any) => { writes.push(["update", args]); return args.data; }
  }
} } });
const { tournamentRepository } = await import("./tournament.repository.js");
const { tournamentUpdateSchema, tournamentWriteSchema } = await import("./tournament.validation.js");

const body = {
  courtId: "c0003",
  title: "  Giải cầu lông  ",
  sportType: "Cầu lông",
  startDate: "2027-01-10T01:00:00.000Z",
  endDate: "2027-01-12T10:00:00.000Z",
  registrationDeadline: "2027-01-05T10:00:00.000Z",
  maxParticipants: 16
};

describe("tournament writes", () => {
  it("the body cannot carry a status or a slug: validation drops them", () => {
    const parsed = tournamentWriteSchema.parse({ body: { ...body, status: "OPEN", slug: "x", currentParticipants: 99 } }).body as Record<string, unknown>;
    assert.equal(parsed.status, undefined);
    assert.equal(parsed.slug, undefined);
    assert.equal(parsed.currentParticipants, undefined);
    assert.equal(parsed.title, "Giải cầu lông");
    assert.equal(parsed.entryFee, 0);
    const update = tournamentUpdateSchema.parse({ params: { id: "tn1" }, body: { status: "OPEN", title: "Giải B" } }).body as Record<string, unknown>;
    assert.deepEqual(update, { title: "Giải B" });
  });

  it("a cover link must be a web link; left blank it means no cover", () => {
    assert.equal(tournamentWriteSchema.parse({ body: { ...body, coverImageUrl: "  " } }).body.coverImageUrl, null);
    assert.equal(tournamentWriteSchema.safeParse({ body: { ...body, coverImageUrl: "javascript:alert(1)" } }).success, false);
    assert.equal(tournamentWriteSchema.safeParse({ body: { ...body, coverImageUrl: "https://res.cloudinary.com/x/a.png" } }).success, true);
  });

  it("a new tournament is always created for review", async () => {
    await tournamentRepository.createPartner("p1", "giai-a-1", { ...body, status: "OPEN" });
    const [kind, args] = writes.at(-1);
    assert.equal(kind, "create");
    assert.equal(args.data.status, "PENDING");
    assert.equal(args.data.slug, "giai-a-1");
  });

  it("an edit keeps the link and the status unless a resubmission is asked for", async () => {
    await tournamentRepository.updatePartner("tn1", { title: "Giải B", status: "OPEN", slug: "khac" });
    let [, args] = writes.at(-1);
    assert.equal(args.data.slug, undefined);
    assert.equal(args.data.status, undefined);
    assert.equal(args.data.title, "Giải B");

    await tournamentRepository.updatePartner("tn1", { title: "Giải B" }, "PENDING");
    [, args] = writes.at(-1);
    assert.equal(args.data.status, "PENDING");
  });
});
