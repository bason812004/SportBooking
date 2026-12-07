import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";

const DAY = 24 * 60 * 60 * 1000;
const future = (days: number) => new Date(Date.now() + days * DAY);

let tournament: any;
let registrants: Array<{ userId: string }> | null;
let decision: any;
let registered: any;
let calls: unknown[][];
let notices: any[];

mock.module("../../config/db.js", { namedExports: { prisma: {} } });
mock.module("./tournament.repository.js", { namedExports: { tournamentRepository: {
  partnerProfile: async () => ({ id: "p1" }),
  partnerCourt: async (courtId: string) => (courtId === "c1" ? { id: "c1" } : null),
  findPartnerTournament: async (id: string, partnerId: string) => (tournament && tournament.id === id && partnerId === "p1" ? tournament : null),
  findPublicById: async () => tournament,
  registration: async () => null,
  register: async (input: unknown) => { calls.push(["register", input]); return registered; },
  createPartner: async (partnerId: string, slug: string, input: any) => { calls.push(["create", partnerId, slug, input]); return { id: "tn9", slug, status: "PENDING" }; },
  updatePartner: async (id: string, input: any, status?: string) => {
    calls.push(["update", id, input, status]);
    return { ...tournament, ...input, status: status ?? tournament.status };
  },
  cancelPartner: async (id: string) => { calls.push(["cancel", id]); return registrants; },
  decideRegistration: async (...args: unknown[]) => { calls.push(["decide", ...args]); return decision; }
} } });
mock.module("../analytics/analytics.service.js", { namedExports: { trackEvent: async () => undefined } });
mock.module("../notifications/notification.service.js", { namedExports: { notificationService: {
  create: async (notice: any) => { notices.push(notice); return notice; }
} } });
const { tournamentService } = await import("./tournament.service.js");

const rejects = (promise: Promise<unknown>, statusCode: number, message: RegExp) =>
  assert.rejects(promise, (error: any) => {
    assert.equal(error.statusCode, statusCode);
    assert.match(error.message, message);
    return true;
  });

beforeEach(() => {
  tournament = {
    id: "tn1",
    title: "Giải cầu lông mùa đông",
    status: "APPROVED",
    startDate: future(10),
    endDate: future(12),
    registrationDeadline: future(5),
    currentParticipants: 3,
    maxParticipants: 16,
    entryFee: 0
  };
  registrants = [];
  decision = null;
  registered = { id: "tr1" };
  calls = [];
  notices = [];
});

const schedule = { startDate: future(10).toISOString(), endDate: future(12).toISOString(), registrationDeadline: future(5).toISOString() };

describe("partner tournaments", () => {
  it("creates with a slug from the title; the status is not the partner's to choose", async () => {
    const created = await tournamentService.createPartner("u1", { courtId: "c1", title: "Giải mới", ...schedule, maxParticipants: 8 });
    assert.equal(created.status, "PENDING");
    const [, partnerId, slug] = calls[0] as [string, string, string];
    assert.equal(partnerId, "p1");
    assert.match(slug, /^giai-moi/);
  });

  it("refuses a schedule out of order and a court of someone else", async () => {
    await rejects(
      tournamentService.createPartner("u1", { courtId: "c1", title: "Giải", ...schedule, endDate: future(9).toISOString(), maxParticipants: 8 }),
      400,
      /Ngày kết thúc phải sau ngày bắt đầu/
    );
    await rejects(
      tournamentService.createPartner("u1", { courtId: "c1", title: "Giải", ...schedule, registrationDeadline: future(11).toISOString(), maxParticipants: 8 }),
      400,
      /Hạn đăng ký phải trước khi giải bắt đầu/
    );
    await rejects(tournamentService.createPartner("u1", { courtId: "c9", title: "Giải", ...schedule, maxParticipants: 8 }), 403, /sân của bạn/);
    assert.equal(calls.length, 0);
  });

  it("saving a rejected tournament sends it back for review; an approved one keeps its status", async () => {
    tournament.status = "REJECTED";
    const resubmitted = await tournamentService.updatePartner("u1", "tn1", { title: "Giải đã sửa" });
    assert.equal(resubmitted.status, "PENDING");
    assert.equal(calls.at(-1)?.[3], "PENDING");

    tournament.status = "APPROVED";
    const kept = await tournamentService.updatePartner("u1", "tn1", { title: "Giải đã sửa" });
    assert.equal(kept.status, "APPROVED");
    assert.equal(calls.at(-1)?.[3], undefined);
  });

  it("does not edit a cancelled or finished tournament, nor drop below the places already taken", async () => {
    tournament.status = "CANCELLED";
    await rejects(tournamentService.updatePartner("u1", "tn1", { title: "x" }), 409, /đã kết thúc hoặc đã huỷ/);
    tournament.status = "APPROVED";
    tournament.endDate = future(-1);
    tournament.startDate = future(-2);
    await rejects(tournamentService.updatePartner("u1", "tn1", { title: "x" }), 409, /đã kết thúc hoặc đã huỷ/);
    tournament.endDate = future(12);
    tournament.startDate = future(10);
    await rejects(tournamentService.updatePartner("u1", "tn1", { maxParticipants: 2 }), 400, /Đã có 3 người đăng ký/);
    assert.equal(calls.length, 0);
  });

  it("an ended tournament still marked approved is shown as completed", async () => {
    tournament.endDate = future(-1);
    tournament.startDate = future(-2);
    const shown = await tournamentService.getPartner("u1", "tn1");
    assert.equal(shown.status, "COMPLETED");
  });

  it("cancelling keeps the tournament on record and tells everyone still registered", async () => {
    registrants = [{ userId: "u7" }, { userId: "u8" }];
    const result = await tournamentService.cancelPartner("u1", "tn1");
    assert.deepEqual(result, { id: "tn1", status: "CANCELLED", notified: 2 });
    assert.deepEqual(calls, [["cancel", "tn1"]]);
    assert.deepEqual(notices.map((notice) => [notice.userId, notice.type, notice.metadata]), [
      ["u7", "TOURNAMENT_CANCELLED", { tournamentId: "tn1" }],
      ["u8", "TOURNAMENT_CANCELLED", { tournamentId: "tn1" }]
    ]);
  });

  it("cancelling twice changes nothing; an ended tournament cannot be cancelled", async () => {
    tournament.status = "CANCELLED";
    assert.deepEqual(await tournamentService.cancelPartner("u1", "tn1"), { id: "tn1", status: "CANCELLED" });
    tournament.status = "APPROVED";
    tournament.endDate = future(-1);
    tournament.startDate = future(-2);
    await rejects(tournamentService.cancelPartner("u1", "tn1"), 409, /đã kết thúc/);
    assert.equal(calls.length, 0);
    assert.equal(notices.length, 0);
  });

  it("another partner's tournament is not found", async () => {
    await rejects(tournamentService.getPartner("u1", "tn404"), 404, /Không tìm thấy giải đấu của bạn/);
  });
});

describe("registrations", () => {
  it("the last place taken meanwhile is a 409, not a second registration", async () => {
    tournament.status = "OPEN";
    registered = null;
    await rejects(tournamentService.register("u5", "tn1", { contactPhone: "0900000000" }), 409, /vừa đủ người/);
  });

  it("accepting tells the player; refusing someone already refused tells nobody", async () => {
    decision = { id: "tr1", userId: "u7", tournamentId: "tn1", title: "Giải A", status: "APPROVED", changed: true, taken: true };
    assert.deepEqual(await tournamentService.updateRegistration("u1", "tr1", "APPROVED"), { id: "tr1", status: "APPROVED" });
    assert.deepEqual(calls.at(-1), ["decide", "tr1", "p1", "APPROVED"]);
    assert.equal(notices.length, 1);
    assert.equal(notices[0].type, "TOURNAMENT_REGISTRATION_APPROVED");
    assert.equal(notices[0].userId, "u7");

    decision = { id: "tr1", userId: "u7", tournamentId: "tn1", title: "Giải A", status: "REJECTED", changed: false, taken: true };
    await tournamentService.updateRegistration("u1", "tr1", "REJECTED");
    assert.equal(notices.length, 1);
  });

  it("no place left, a cancelled registration or another partner's one are refused", async () => {
    decision = { id: "tr1", userId: "u7", tournamentId: "tn1", title: "Giải A", status: "REJECTED", changed: false, taken: false };
    await rejects(tournamentService.updateRegistration("u1", "tr1", "APPROVED"), 409, /đủ số người/);
    decision = { id: "tr1", userId: "u7", tournamentId: "tn1", title: "Giải A", status: "CANCELLED", changed: false, taken: true };
    await rejects(tournamentService.updateRegistration("u1", "tr1", "APPROVED"), 409, /đã bị huỷ/);
    decision = null;
    await rejects(tournamentService.updateRegistration("u1", "tr9", "APPROVED"), 404, /Không tìm thấy đăng ký/);
    assert.equal(notices.length, 0);
  });
});
