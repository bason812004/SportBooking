import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";
import { createDynamicFakePrisma } from "../../shared/testing/fakePrisma.js";

// cancelInTx decides what happens to the money a cancelled booking paid online: rolled back (refunded or never
// collected) or kept by the court as a late cancellation fee.
const fake = createDynamicFakePrisma();
mock.module("../../config/db.js", { namedExports: { prisma: fake.client } });
mock.module("../../config/env.js", { namedExports: { env: {} } });

const calls: string[] = [];
mock.module("../settlements/settlement.service.js", { namedExports: { settlementService: {
  keepAsCancellationFee: async (booking: { id: string; court: { partner: { id: string } } }) => {
    calls.push(`fee:${booking.id}:${booking.court.partner.id}`);
    return { id: "st1", status: "SETTLED", partnerId: booking.court.partner.id };
  },
  cancelForBooking: async (id: string) => {
    calls.push(`rollback:${id}`);
    return null;
  }
} } });
mock.module("../vouchers/voucher.repository.js", { namedExports: { voucherRepository: { releaseVoucherUses: async () => 0 } } });
mock.module("../inventory/inventory.stock.js", { namedExports: { releaseBookingStock: async () => undefined, takeStock: async () => undefined } });

const { bookingRepository } = await import("./booking.repository.js");

function tx(count = 1) {
  const reads: any[] = [];
  return {
    reads,
    client: {
      booking: {
        updateMany: async () => ({ count }),
        findUniqueOrThrow: async (args: any) => {
          reads.push(args);
          return { id: "b1", bookingCode: "BK1", court: { name: "Sân A", partner: { id: "p1", commissionRate: 10 } }, user: null };
        }
      }
    } as any
  };
}

const base = { refundAmount: 0, platformRetainedAmount: 0, paymentStatus: "CANCELLED" as const };

describe("bookingRepository.cancelInTx and the money paid online", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("keeps it for the court as a cancellation fee when the customer is not refunded", async () => {
    const { client, reads } = tx();
    const result = await bookingRepository.cancelInTx(client, "b1", { ...base, keepPaidAsFee: true });
    assert.deepEqual(calls, ["fee:b1:p1"]);
    assert.equal(result?.settlement?.status, "SETTLED");
    // The partner (and its rate) is loaded with the booking, for the commission ledger.
    assert.deepEqual(reads[0].include.court.include.partner.select, { id: true, commissionRate: true });
  });

  it("rolls back the pending settlement otherwise (refunded, or cancelled by the court)", async () => {
    const { client } = tx();
    await bookingRepository.cancelInTx(client, "b1", base);
    assert.deepEqual(calls, ["rollback:b1"]);
  });

  it("touches no money when the booking changed meanwhile", async () => {
    const { client } = tx(0);
    assert.equal(await bookingRepository.cancelInTx(client, "b1", { ...base, keepPaidAsFee: true, expectedStatus: "CONFIRMED" }), null);
    assert.deepEqual(calls, []);
  });
});
