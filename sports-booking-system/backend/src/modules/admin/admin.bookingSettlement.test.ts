import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

let before: Record<string, unknown>;
let calls: string[];
let due: number;
// A direct wallet or settlement write would bypass settlementService's wallet checks and debt offset.
const directWrite = (model: string) => new Proxy({}, { get: () => async () => { calls.push(`direct ${model} access`); return null; } });
const tx = {
  $queryRawUnsafe: async (sql: string) => {
    if (sql.includes("for update")) return [before];
    calls.push("update");
    return [{ id: "b1" }];
  },
  $executeRawUnsafe: async () => { calls.push("audit"); return 1; },
  booking: { findUniqueOrThrow: async () => ({ id: "b1", court: { partner: { id: "pp1", commissionRate: 10 } } }) },
  partnerWallet: directWrite("partnerWallet"),
  settlement: directWrite("settlement")
};
mock.module("../../config/db.js", { namedExports: { prisma: { $transaction: async (run: (client: typeof tx) => unknown) => run(tx) } } });
mock.module("../settlements/settlement.service.js", { namedExports: { settlementService: {
  finishBooking: async (booking: { id: string }, status: string) => { calls.push(`finishBooking ${booking.id} ${status}`); return { partnerId: "pp1" }; },
  cancelForBooking: async () => { calls.push("cancelForBooking"); return { partnerId: "pp1" }; }
} } });
mock.module("../checkout/checkout.balance.js", { namedExports: {
  bookingBalanceDue: async () => { calls.push("bookingBalanceDue"); return due; }
} });
mock.module("../inventory/inventory.stock.js", { namedExports: {
  releaseBookingStock: async (_tx: unknown, id: string, _reason: string, reference: string) => { calls.push(`releaseBookingStock ${id} ${reference}`); return 0; }
} });
mock.module("../vouchers/voucher.repository.js", { namedExports: { voucherRepository: {
  releaseVoucherUses: async (ids: string[]) => { calls.push(`releaseVoucherUses ${ids.join(",")}`); return 0; }
} } });
const { adminRepository } = await import("./admin.repository.js");

beforeEach(() => {
  calls = [];
  due = 0;
  before = { bookingStatus: "CONFIRMED", paymentStatus: "PAID", cancelReason: null };
});

test("completing a paid booking finishes it through settlementService, like every other way a booking ends", async () => {
  const result = await adminRepository.updateBookingAdmin("admin1", "b1", { bookingStatus: "COMPLETED" }, "BOOKING_ADMIN_UPDATED");
  // The bill is read after the update, so a payment recorded in the same save counts.
  assert.deepEqual(calls, ["update", "audit", "bookingBalanceDue", "finishBooking b1 COMPLETED"]);
  assert.deepEqual(result?.settlement, { partnerId: "pp1" }, "the service layer needs it for the realtime wallet events");
});

test("a booking the customer still owes on is not completed and moves no money", async () => {
  due = 150000;
  await assert.rejects(
    adminRepository.updateBookingAdmin("admin1", "b1", { bookingStatus: "COMPLETED" }, "BOOKING_ADMIN_UPDATED"),
    (error: any) => {
      assert.equal(error.statusCode, 409);
      assert.equal(error.code, "BOOKING_BALANCE_DUE");
      assert.match(error.message, /Khách còn nợ 150\.000đ/);
      return true;
    }
  );
  assert.deepEqual(calls, ["update", "audit", "bookingBalanceDue"]);
});

test("a no-show records its commission through finishBooking and gives the services back", async () => {
  await adminRepository.updateBookingAdmin("admin1", "b1", { bookingStatus: "NO_SHOW" }, "BOOKING_ADMIN_UPDATED");
  assert.deepEqual(calls, ["update", "audit", "finishBooking b1 NO_SHOW", "releaseBookingStock b1 BOOKING_NO_SHOW"]);
});

test("cancelling rolls the settlement back, gives the voucher use and the services back", async () => {
  await adminRepository.updateBookingAdmin("admin1", "b1", { bookingStatus: "CANCELLED", cancelReason: "Sân hỏng" }, "BOOKING_ADMIN_UPDATED");
  assert.deepEqual(calls, ["update", "audit", "releaseVoucherUses b1", "cancelForBooking", "releaseBookingStock b1 BOOKING_CANCELLED"]);
});

test("a note, or a status equal to the current one, moves no money", async () => {
  await adminRepository.updateBookingAdmin("admin1", "b1", { adminNote: "Đã gọi khách" }, "BOOKING_ADMIN_UPDATED");
  before = { bookingStatus: "COMPLETED", paymentStatus: "PAID", cancelReason: null };
  await adminRepository.updateBookingAdmin("admin1", "b1", { bookingStatus: "COMPLETED" }, "BOOKING_ADMIN_UPDATED");
  assert.deepEqual(calls, ["update", "audit", "update", "audit"]);
});
