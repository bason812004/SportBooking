import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";
import { createDynamicFakePrisma } from "../../shared/testing/fakePrisma.js";

const fake = createDynamicFakePrisma();
mock.module("../../config/db.js", { namedExports: { prisma: fake.client } });
let booking: any;
let saved: any;
let updates: any[];
let notices: any[];
let realtime: any[];
let failNotices: boolean;
mock.module("./admin.repository.js", { namedExports: { adminRepository: {
  transaction: async (work: (tx: unknown) => unknown) => work("tx"),
  bookingDetail: async () => booking,
  updateBookingAdmin: async (...args: any[]) => { updates.push(args); return saved; }
} } });
mock.module("./admin.audit.js", { namedExports: {
  recordAdminAction: async () => ({}),
  verifyAuditChain: async () => ({})
} });
mock.module("../notifications/notification.service.js", { namedExports: { notificationService: {
  create: async (notice: any) => {
    if (failNotices) throw new Error("notification table unavailable");
    notices.push(notice);
    return {};
  }
} } });
mock.module("../realtime/realtime.service.js", { namedExports: { realtimeService: {
  toPublic: () => {},
  toAdmin: () => {},
  toPartner: () => {},
  toUser: () => {},
  toCourt: (...args: any[]) => { realtime.push(args); }
} } });
const { adminService } = await import("./admin.service.js");

const rejects = (promise: Promise<unknown>, statusCode: number, message: RegExp) =>
  assert.rejects(promise, (error: any) => {
    assert.equal(error.statusCode, statusCode);
    assert.match(error.message, message);
    return true;
  });

const bookingOn = (day: string, bookingStatus = "CONFIRMED") => ({
  id: "b1",
  bookingCode: "BK-1",
  bookingDate: new Date(`${day}T00:00:00Z`),
  startTime: new Date("1970-01-01T18:00:00Z"),
  endTime: new Date("1970-01-01T19:00:00Z"),
  totalPrice: 300000,
  refundAmount: 0,
  paymentStatus: "PAID",
  bookingStatus,
  cancelReason: null,
  user: { id: "customer" },
  court: { id: "c1", name: "Sân Hoàng La", partner: { user: { id: "partner-user" } } }
});

beforeEach(() => {
  booking = bookingOn("2026-01-10");
  saved = { id: "b1", refundAmount: 0, settlement: null };
  updates = [];
  notices = [];
  realtime = [];
  failNotices = false;
});

describe("an admin's change to a booking", () => {
  it("cannot finish a booking before its time is over", async () => {
    booking = bookingOn("2099-01-10");
    await rejects(adminService.updateBookingAdmin("admin1", "b1", { bookingStatus: "COMPLETED" }), 400, /sau giờ đặt sân/);
    await rejects(adminService.updateBookingAdmin("admin1", "b1", { bookingStatus: "NO_SHOW" }), 400, /sau giờ đặt sân/);
    assert.deepEqual([updates, notices], [[], []]);
  });

  it("tells the customer why it was cancelled and what is refunded, tells the partner, and frees the slot", async () => {
    booking = bookingOn("2099-01-10");
    saved = { id: "b1", refundAmount: 200000, settlement: null };
    await adminService.updateBookingAdmin("admin1", "b1", { bookingStatus: "CANCELLED", cancelReason: "Sân ngập nước", refundAmount: 200000 });
    assert.deepEqual(notices.map((notice) => [notice.userId, notice.type]), [["customer", "BOOKING_CANCELLED"], ["partner-user", "BOOKING_CANCELLED"]]);
    assert.match(notices[0].content, /Quản trị viên đã huỷ đơn BK-1 \(10\/01 18:00-19:00\) tại Sân Hoàng La\. Lý do: Sân ngập nước\. Số tiền 200\.000đ/);
    assert.match(notices[1].content, /"Đã huỷ"\. Lý do: Sân ngập nước\./);
    assert.deepEqual(notices[0].metadata, { bookingId: "b1", courtId: "c1" });
    assert.deepEqual(realtime, [["c1", "court:availability-updated", { courtId: "c1" }], ["c1", "court:availability:updated", { courtId: "c1" }]]);
  });

  it("tells the customer about a no-show and the partner about the status", async () => {
    await adminService.updateBookingAdmin("admin1", "b1", { bookingStatus: "NO_SHOW" });
    assert.deepEqual(notices.map((notice) => [notice.userId, notice.type]), [["customer", "BOOKING_NO_SHOW"], ["partner-user", "BOOKING_ADMIN_UPDATED"]]);
    assert.deepEqual(realtime, []);
  });

  it("tells only the customer when a refund is recorded on its own", async () => {
    booking = bookingOn("2026-01-10", "COMPLETED");
    saved = { id: "b1", refundAmount: 300000, settlement: null };
    await adminService.updateBookingAdmin("admin1", "b1", { paymentStatus: "REFUNDED", refundAmount: 300000 });
    assert.deepEqual(notices.map((notice) => [notice.userId, notice.type]), [["customer", "BOOKING_REFUNDED"]]);
    assert.match(notices[0].content, /hoàn 300\.000đ cho đơn BK-1/);
  });

  it("sends nothing for a note", async () => {
    await adminService.updateBookingAdmin("admin1", "b1", { adminNote: "Đã gọi khách" });
    assert.equal(updates.length, 1);
    assert.deepEqual(notices, []);
  });

  it("keeps the saved change when a notice cannot be written", async () => {
    failNotices = true;
    const result = await adminService.updateBookingAdmin("admin1", "b1", { bookingStatus: "CANCELLED", cancelReason: "Khách nhờ huỷ" });
    assert.equal(result.id, "b1");
  });
});
