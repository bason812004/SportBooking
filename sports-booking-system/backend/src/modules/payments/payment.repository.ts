import { Prisma, type BookingStatus } from "@prisma/client";
import { prisma } from "../../config/db.js";
import { settlementService } from "../settlements/settlement.service.js";
import { cancelledBeforePaymentRefundAdminEvent, latePaymentRefundAdminEvent, wrongAmountRefundAdminEvent } from "../bookings/booking.calculations.js";
import { enqueueAdminEvent } from "../notifications/notificationOutbox.repository.js";
import { voucherRepository } from "../vouchers/voucher.repository.js";

const webhookBookingInclude = {
  booking: {
    include: {
      court: {
        include: { partner: { select: { id: true, commissionRate: true } } }
      }
    }
  },
  bookingOrder: {
    include: {
      bookings: {
        include: {
          court: {
            include: { partner: { select: { id: true, commissionRate: true } } }
          }
        }
      }
    }
  }
} as const;

export const LATE_PAYMENT_CANCEL_REASON = "Thanh toán đến sau khi hết hạn giữ chỗ, đang chờ hoàn tiền";

/** Bookings that gave their slot back: money arriving for them never makes them active again. */
const RELEASED_BOOKING_STATUSES: BookingStatus[] = ["CANCELLED", "REJECTED", "EXPIRED"];

type PaidShareBooking = { basePrice?: unknown; totalPrice?: unknown; dynamicAdjustmentAmount?: unknown; voucherDiscountAmount?: unknown };

/**
 * One payment's amount split over the bookings it covers, in proportion to each one's court price after its
 * voucher discount; the last takes the rounding remainder, so the shares always add up to the amount.
 */
export function splitPaidAmount(bookings: PaidShareBooking[], amount: number) {
  const weights = bookings.map((booking) =>
    Math.max(0, Number(booking.basePrice ?? booking.totalPrice ?? 0) + Number(booking.dynamicAdjustmentAmount ?? 0) - Number(booking.voucherDiscountAmount ?? 0))
  );
  const base = weights.reduce((sum, weight) => sum + weight, 0);
  let allocated = 0;
  return weights.map((weight, index) => {
    const share = index === weights.length - 1 ? amount - allocated : base > 0 ? Math.round((amount * weight) / base) : 0;
    allocated += share;
    return share;
  });
}

export const paymentRepository = {
  findForUser(paymentId: string, userId: string) {
    return prisma.payment.findFirst({
      where: { id: paymentId, userId },
      include: {
        booking: {
          include: {
            court: { include: { images: { orderBy: { sortOrder: "asc" } }, category: true } },
            bookingSlots: { orderBy: { startTime: "asc" } }
          }
        }
      }
    });
  },

  findByExternalOrderId(externalOrderId: string, tx: Prisma.TransactionClient = prisma) {
    return tx.payment.findUnique({ where: { externalOrderId }, include: webhookBookingInclude });
  },

  findTransaction(provider: string, providerTransactionId: string, tx: Prisma.TransactionClient = prisma) {
    return tx.paymentTransaction.findUnique({
      where: { provider_providerTransactionId: { provider, providerTransactionId } }
    });
  },

  async applyWebhook(input: {
    provider: string;
    externalOrderId: string;
    externalTransactionId: string;
    status: "PAID" | "FAILED" | "EXPIRED";
    amount: number;
    rawPayload: Prisma.InputJsonValue;
    paymentReference?: string;
  }) {
    return prisma.$transaction(async (tx) => {
      let payment = null;
      if (input.externalOrderId) {
        payment = await this.findByExternalOrderId(input.externalOrderId, tx);
      }
      if (!payment && input.paymentReference) {
        payment = await tx.payment.findFirst({
          where: { paymentReference: input.paymentReference },
          include: webhookBookingInclude
        });
      }
      if (!payment && input.externalOrderId) {
        payment = await tx.payment.findFirst({
          where: {
            OR: [
              { paymentReference: input.externalOrderId },
              { externalOrderId: { startsWith: input.externalOrderId } }
            ]
          },
          include: webhookBookingInclude
        });
      }
      if (!payment) {
        console.log(`[applyWebhook] Payment not found for externalOrderId: "${input.externalOrderId}", reference: "${input.paymentReference}"`);
        return null;
      }

      const existingTransaction = await this.findTransaction(input.provider, input.externalTransactionId, tx);
      if (existingTransaction || payment.status === "PAID") {
        console.log(`[applyWebhook] Transaction already processed (idempotent): provider=${input.provider}, txId=${input.externalTransactionId}`);
        return { payment, idempotent: true };
      }

      await tx.paymentTransaction.create({
        data: {
          paymentId: payment.id,
          provider: input.provider,
          providerTransactionId: input.externalTransactionId,
          providerStatus: input.status,
          amount: input.amount,
          rawPayloadJson: input.rawPayload,
          verified: true
        }
      });

      // Money for a payment we already expired or cancelled. Its slots were released and may have been
      // rebooked, so the booking is never revived: record the money and leave the booking for an admin refund.
      if (input.status === "PAID" && (payment.status === "EXPIRED" || payment.status === "CANCELLED")) {
        const latePayment = await tx.payment.update({
          where: { id: payment.id },
          data: { status: "PAID", externalTransactionId: input.externalTransactionId, paidAt: new Date() },
          include: webhookBookingInclude
        });
        const lateOrderBookings = latePayment.bookingOrder?.bookings;
        const lateBookings = lateOrderBookings && lateOrderBookings.length > 0 ? lateOrderBookings : [latePayment.booking];
        await tx.booking.updateMany({
          where: { id: { in: lateBookings.map((b) => b.id) } },
          data: { bookingStatus: "CANCELLED", paymentStatus: "PAID", cancelReason: LATE_PAYMENT_CANCEL_REASON }
        });
        // Queued in this transaction, so the admin notice exists exactly when the money is recorded.
        await enqueueAdminEvent(tx, latePaymentRefundAdminEvent(latePayment.id, lateBookings, input.amount));
        console.log(`[applyWebhook] Late payment ${payment.id} (${payment.status}) received ${input.amount}; bookings kept cancelled, refund needed.`);
        return { payment: latePayment, idempotent: false, bookings: lateBookings, lateRefund: { amount: input.amount } };
      }

      const paid = input.status === "PAID" && Number(payment.amount) === input.amount;
      console.log(`[applyWebhook] Match result: paid=${paid}. Expected: amount=${payment.amount}, status="PAID". Received: amount=${input.amount}, status="${input.status}"`);
      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: paid ? "PAID" : "FAILED",
          externalTransactionId: input.externalTransactionId,
          paidAt: paid ? new Date() : undefined
        },
        include: webhookBookingInclude
      });

      const orderBookings = updatedPayment.bookingOrder?.bookings;
      const coveredBookings = orderBookings && orderBookings.length > 0 ? orderBookings : [updatedPayment.booking];
      // Split over every booking the QR was made for, cancelled ones included, so each keeps the share it was priced at.
      const shares = splitPaidAmount(coveredBookings, input.amount);

      const settlements = [];
      const failed: string[] = [];
      const released: Array<(typeof coveredBookings)[number]> = [];
      let releasedAmount = 0;
      for (const [index, booking] of coveredBookings.entries()) {
        const received = shares[index];
        // A booking cancelled while its QR was still open (by the customer, the court or an admin) gave its slot
        // back, and the slot may be booked again, so it is never revived. The update itself checks the status,
        // so a cancellation committing meanwhile is seen here.
        const { count } = await tx.booking.updateMany({
          where: { id: booking.id, bookingStatus: { notIn: RELEASED_BOOKING_STATUSES } },
          data: paid
            ? { bookingStatus: "CONFIRMED", paymentStatus: "PAID", depositAmount: received }
            : { bookingStatus: "CANCELLED", paymentStatus: "FAILED" }
        });
        if (!count) {
          // Its share of the money came anyway: it stays cancelled and is refunded through an admin.
          if (paid && received > 0) {
            await tx.booking.updateMany({ where: { id: booking.id }, data: { paymentStatus: "PAID", depositAmount: received } });
            released.push(booking);
            releasedAmount += received;
          }
          continue;
        }
        if (!paid) {
          failed.push(booking.id);
          const settlement = await settlementService.cancelForBooking(booking.id, tx);
          if (settlement) settlements.push(settlement);
          continue;
        }
        booking.depositAmount = new Prisma.Decimal(received);
        const settlement = await settlementService.createFromPaidBooking({ ...booking, totalPrice: new Prisma.Decimal(received) }, updatedPayment.id, tx);
        if (settlement) settlements.push(settlement);
      }
      if (failed.length) await voucherRepository.releaseVoucherUses(failed, tx);
      if (released.length) {
        // Queued in this transaction, so the admin notice exists exactly when the money is recorded.
        await enqueueAdminEvent(tx, cancelledBeforePaymentRefundAdminEvent(updatedPayment.id, released, releasedAmount));
        console.log(`[applyWebhook] Payment ${payment.id}: ${released.length} booking(s) cancelled before the money came; ${releasedAmount} to refund.`);
      }
      // The provider took money, but not the amount asked for: the payment failed and its bookings were cancelled,
      // so all of it goes back. Queued in this transaction, so the admin notice exists exactly when the money is recorded.
      const expectedAmount = Number(payment.amount);
      const wrongAmountRefund = !paid && input.status === "PAID" && input.amount > 0 ? { amount: input.amount, expectedAmount } : null;
      if (wrongAmountRefund) {
        await enqueueAdminEvent(tx, wrongAmountRefundAdminEvent(updatedPayment.id, coveredBookings, input.amount, expectedAmount));
        console.log(`[applyWebhook] Payment ${payment.id} received ${input.amount} instead of ${expectedAmount}; bookings cancelled, refund needed.`);
      }

      return {
        payment: updatedPayment,
        idempotent: false,
        settlement: settlements[0] ?? null,
        settlements,
        bookings: coveredBookings,
        cancelledRefund: released.length ? { amount: releasedAmount, bookings: released, confirmedCount: coveredBookings.length - released.length } : null,
        wrongAmountRefund
      };
    }, { timeout: 15000, maxWait: 10000 });
  },

  /** Payments still awaiting money after their deadline, oldest first. */
  findExpiredPending(limit = 50, now = new Date()) {
    return prisma.payment.findMany({
      where: { status: { in: ["PENDING", "UNPAID"] }, expiresAt: { lte: now } },
      select: { id: true, booking: { select: { courtId: true } } },
      orderBy: { expiresAt: "asc" },
      take: limit
    });
  },

  /** The provider cancelled the payment: cancel it and every booking it covers, including all days of an order. */
  cancelPendingPayment(paymentId: string) {
    return prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { bookingOrder: { include: { bookings: true } } }
      });
      if (!payment || (payment.status !== "PENDING" && payment.status !== "UNPAID")) return payment;
      const bookingIds = payment.bookingOrder?.bookings.length
        ? payment.bookingOrder.bookings.map((b) => b.id)
        : [payment.bookingId];
      await tx.booking.updateMany({
        where: { id: { in: bookingIds } },
        data: { bookingStatus: "CANCELLED", paymentStatus: "CANCELLED" }
      });
      await voucherRepository.releaseVoucherUses(bookingIds, tx);
      return tx.payment.update({ where: { id: paymentId }, data: { status: "CANCELLED" } });
    });
  },

  /**
   * Expires a QR payment whose time is up and cancels the bookings it holds. The payment is claimed by a conditional
   * update, so two servers expiring it at once (a sweep on each, or a sweep and a status read) do it once: the second
   * waits on the row lock, then matches nothing and changes nothing.
   */
  expirePendingPayment(paymentId: string) {
    return prisma.$transaction(async (tx) => {
      const claimed = await tx.payment.updateMany({
        where: { id: paymentId, status: { in: ["PENDING", "UNPAID"] }, expiresAt: { lte: new Date() } },
        data: { status: "EXPIRED" }
      });
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { bookingOrder: { include: { bookings: true } } }
      });
      if (!claimed.count || !payment) return payment;
      const bookingIds = payment.bookingOrder?.bookings.length
        ? payment.bookingOrder.bookings.map((b) => b.id)
        : [payment.bookingId];
      await tx.booking.updateMany({
        where: { id: { in: bookingIds } },
        data: { bookingStatus: "CANCELLED", paymentStatus: "EXPIRED" }
      });
      await voucherRepository.releaseVoucherUses(bookingIds, tx);
      return payment;
    });
  }
};
