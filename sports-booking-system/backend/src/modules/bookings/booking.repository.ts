import type { BookingStatus, PaymentMethod, PaymentType, PaymentStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/db.js";
import { ConflictError, ValidationError } from "../../shared/errors/AppError.js";
import { partnerAccountActive } from "../../shared/utils/publicCourt.js";
import { timeToDate, toDbDate } from "../../shared/utils/time.js";
import { ensureServiceTables } from "../services/service.repository.js";
import { settlementService } from "../settlements/settlement.service.js";
import { translateReason } from "../vouchers/voucher.eligibility.js";
import { voucherRepository } from "../vouchers/voucher.repository.js";
import { releaseBookingStock, takeStock, type StockAlert } from "../inventory/inventory.stock.js";

function generateShortId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36).slice(-8);
  return `${prefix}${rand}${time}`.slice(0, 20);
}

/** Booking statuses whose slots an online booking cannot take. */
const ONLINE_BLOCKING_STATUSES: BookingStatus[] = ["PENDING", "PENDING_PAYMENT", "CONFIRMED", "DEPOSIT_PAID", "IN_PROGRESS", "CHECKOUT_PENDING", "COMPLETED"];

let depositColumnReady = false;

export async function ensureBookingTables() {
  if (depositColumnReady) return;
  try {
    await prisma.$executeRaw`
      alter table courts
      add column if not exists deposit_percent numeric(5, 2) null
    `;
    depositColumnReady = true;
  } catch (err: any) {
    console.warn("[BookingRepository] Note on ensure booking tables:", err?.message || err);
  }
}

/**
 * Compute platform/partner split of a voucher discount.
 * PLATFORM-funded voucher: partner=0, platform=full.
 * PARTNER-funded voucher: partner=full, platform=0.
 * SHARED voucher: uses partner_funding_percent / platform_funding_percent.
 */
async function voucherDiscountSplit(
  tx: Prisma.TransactionClient,
  voucherId: string,
  discountAmount: number
): Promise<{ partnerShare: number; platformShare: number }> {
  const row = await tx.voucher.findUnique({
    where: { id: voucherId },
    select: {
      fundedBy: true,
      partnerFundingPercent: true,
      platformFundingPercent: true
    }
  });
  if (!row) return { partnerShare: discountAmount, platformShare: 0 };
  const funded = (row.fundedBy ?? "PARTNER") as string;
  if (funded === "PLATFORM") {
    return { partnerShare: 0, platformShare: discountAmount };
  }
  if (funded === "SHARED") {
    const pf = row.partnerFundingPercent != null ? Number(row.partnerFundingPercent) : 50;
    const partnerShare = Math.round((discountAmount * pf) / 100);
    return { partnerShare, platformShare: Math.max(0, discountAmount - partnerShare) };
  }
  return { partnerShare: discountAmount, platformShare: 0 };
}

/** Each customer uses a voucher once; checked again here, inside the booking transaction, after the quote's check. */
async function assertVoucherUnusedByCustomer(tx: Prisma.TransactionClient, userId: string, voucherId: string) {
  if (await voucherRepository.userHasLiveUse(userId, voucherId, tx)) {
    throw new ConflictError(translateReason("VOUCHER_ALREADY_USED"), "VOUCHER_ALREADY_USED");
  }
}

/**
 * Takes one use of the voucher for the booking being created, inside its transaction. The voucher row is locked
 * first, so bookings using the same voucher take turns: the one-use-per-customer check sees a use a parallel
 * booking just made, and the count only moves while the voucher is active with uses left.
 */
async function takeVoucherUse(tx: Prisma.TransactionClient, userId: string, voucherId: string) {
  await tx.$queryRaw`select id from vouchers where id = ${voucherId} for update`;
  await assertVoucherUnusedByCustomer(tx, userId, voucherId);
  const now = new Date();
  const taken = await tx.voucher.updateMany({
    where: {
      id: voucherId,
      status: "ACTIVE",
      startDate: { lte: now },
      endDate: { gte: now },
      OR: [{ usageLimit: null }, { usedCount: { lt: tx.voucher.fields.usageLimit } }]
    },
    data: { usedCount: { increment: 1 } }
  });
  if (taken.count !== 1) {
    const voucher = await tx.voucher.findUnique({ where: { id: voucherId }, select: { status: true, startDate: true, endDate: true } });
    if (voucher?.status === "ACTIVE" && (voucher.startDate > now || voucher.endDate < now)) {
      throw new ValidationError("Voucher đã hết hạn hoặc chưa tới thời gian áp dụng");
    }
    throw new ValidationError(voucher?.status === "ACTIVE" ? "Voucher đã hết lượt sử dụng" : "Voucher không hợp lệ");
  }
  await tx.userVoucher.updateMany({
    where: { userId, voucherId, status: "CLAIMED" },
    data: { status: "USED", usedAt: new Date() }
  });
}

/**
 * Takes stock for the services a new booking was made with (inventory/inventory.stock.ts), in the transaction that
 * creates it: too little free stock refuses the booking. `alerts` collects products taken to their reorder level.
 */
async function takeBookingStock(
  tx: Prisma.TransactionClient,
  booking: { id: string; bookingCode?: string | null; bookingServices?: Array<{ id: string; serviceId: string | null; quantity: number }> },
  alerts?: StockAlert[]
) {
  const lines = booking.bookingServices ?? [];
  if (!lines.length) return;
  await takeStock(
    tx,
    lines.map((line) => ({ serviceId: line.serviceId, quantity: line.quantity, bookingServiceId: line.id })),
    { referenceType: "BOOKING", referenceId: booking.id, note: `Đặt cùng đơn ${booking.bookingCode ?? booking.id}` },
    { alerts }
  );
}

export type WeeklySeriesInput = {
  templates: Array<{ courtSurfaceId: string | null; startTime: string; durationMinutes: number; firstBookingDate: string }>;
  occurrencesRequested: number;
  customerName: string;
  customerPhone: string;
};

/**
 * The `booking_series` rows of a customer's weekly series, made in the booking transaction: one per picked day that
 * got at least one booking (as at the counter). Returns template index -> series id; empty without a series.
 */
async function createSeriesRows(
  tx: Prisma.TransactionClient,
  input: { courtId: string; userId: string; note?: string; series?: WeeklySeriesInput; days: Array<{ templateIndex?: number }> }
) {
  const seriesIds = new Map<number, string>();
  if (!input.series) return seriesIds;
  for (const templateIndex of new Set(input.days.map((day) => day.templateIndex ?? 0))) {
    const template = input.series.templates[templateIndex];
    const series = await tx.bookingSeries.create({
      data: {
        courtId: input.courtId,
        courtSurfaceId: template.courtSurfaceId,
        createdByUserId: input.userId,
        customerName: input.series.customerName,
        customerPhone: input.series.customerPhone,
        startTime: timeToDate(template.startTime),
        durationMinutes: template.durationMinutes,
        firstBookingDate: toDbDate(template.firstBookingDate),
        occurrencesRequested: input.series.occurrencesRequested,
        note: input.note
      },
      select: { id: true }
    });
    seriesIds.set(templateIndex, series.id);
  }
  return seriesIds;
}

export const bookingRepository = {
  async findById(id: string) {
    const booking = await prisma.booking.findFirst({
      where: { OR: [{ id }, { bookingOrderId: id }, { bookingCode: id }] },
      include: {
        court: { include: { images: { orderBy: { sortOrder: "asc" } }, category: true, partner: true } },
        bookingSlots: { include: { court_surfaces: true }, orderBy: { startTime: "asc" } },
        bookingServices: { include: { service: true, courtService: true } },
        bookingVoucher: { include: { voucher: { include: { partner: true, court: true } } } },
        payments: { orderBy: { createdAt: "desc" } },
        bookingOrder: {
          include: {
            bookings: {
              include: {
                bookingSlots: { include: { court_surfaces: true }, orderBy: { startTime: "asc" } },
                bookingServices: { include: { service: true, courtService: true } }
              },
              orderBy: { bookingDate: "asc" }
            },
            payment: true
          }
        },
        review: true
      }
    });

    if (!booking) return null;

    // If part of a multi-booking order, consolidate slots & pricing across order
    if (booking.bookingOrder && booking.bookingOrder.bookings.length > 1) {
      const allSlots = booking.bookingOrder.bookings.flatMap((b) => b.bookingSlots);
      const allServices = booking.bookingOrder.bookings.flatMap((b) => b.bookingServices);
      const totalOrderPrice = Number(booking.bookingOrder.totalAmount);
      const subtotal = Number(booking.bookingOrder.subtotal);
      const voucherDiscountAmount = Number(booking.bookingOrder.voucherDiscountAmount);
      const courtSubtotal = allSlots.reduce((sum, s) => sum + Number(s.slotPrice ?? 0), 0);

      return {
        ...booking,
        bookingSlots: allSlots,
        bookingServices: allServices,
        basePrice: courtSubtotal,
        totalPrice: totalOrderPrice,
        subtotal,
        voucherDiscountAmount,
        orderBookingsCount: booking.bookingOrder.bookings.length
      };
    }

    if (booking.bookingSlots && booking.bookingSlots.length > 0) {
      const courtSubtotal = booking.bookingSlots.reduce((sum, s) => sum + Number(s.slotPrice ?? 0), 0);
      return {
        ...booking,
        basePrice: courtSubtotal
      };
    }

    return booking;
  },

  listByUser(userId: string, page: number, limit: number, statuses: BookingStatus[] = []) {
    const where: Prisma.BookingWhereInput = { userId, ...(statuses.length ? { bookingStatus: { in: statuses } } : {}) };
    return Promise.all([
      prisma.booking.findMany({
        where,
        select: {
          id: true,
          bookingCode: true,
          bookingStatus: true,
          paymentStatus: true,
          paymentMethod: true,
          bookingDate: true,
          startTime: true,
          endTime: true,
          totalPrice: true,
          subtotal: true,
          createdAt: true,
          court: {
            select: {
              id: true,
              name: true,
              address: true,
              district: true,
              city: true,
              images: { orderBy: { sortOrder: "asc" }, take: 1 },
              category: { select: { name: true } }
            }
          },
          bookingServices: { include: { service: true, courtService: true } },
          bookingVoucher: { include: { voucher: { select: { code: true } } } },
          payments: { orderBy: { createdAt: "desc" }, take: 1 },
          bookingOrder: { select: { payment: true } }
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit
      }),
      prisma.booking.count({ where })
    ]);
  },

  create(data: Prisma.BookingCreateInput) {
    return prisma.booking.create({
      data,
      include: { court: true, bookingServices: { include: { service: true } } }
    });
  },


  /**
   * Cancels one booking inside the caller's transaction and gives back what it held: its voucher use, its pending
   * settlement and its services' stock. With `expectedStatus` it is moved only from that status (null when the
   * booking changed meanwhile, e.g. the partner or the overdue job acted first). With `keepPaidAsFee` (the customer
   * cancelled and is not refunded) the money paid online goes to the court as a cancellation fee instead of its
   * pending settlement being rolled back.
   */
  async cancelInTx(
    tx: Prisma.TransactionClient,
    id: string,
    data: {
      cancelReason?: string;
      refundAmount: number;
      platformRetainedAmount: number;
      paymentStatus: PaymentStatus;
      expectedStatus?: BookingStatus;
      keepPaidAsFee?: boolean;
    }
  ) {
    const { count } = await tx.booking.updateMany({
      where: { id, ...(data.expectedStatus ? { bookingStatus: data.expectedStatus } : {}) },
      data: {
        bookingStatus: "CANCELLED",
        cancelReason: data.cancelReason,
        refundAmount: data.refundAmount,
        platformRetainedAmount: data.platformRetainedAmount,
        paymentStatus: data.paymentStatus,
        cancelledAt: new Date()
      }
    });
    if (!count) return null;
    const updated = await tx.booking.findUniqueOrThrow({
      where: { id },
      include: {
        court: { include: { partner: { select: { id: true, commissionRate: true } } } },
        user: { select: { fullName: true, phone: true } }
      }
    });
    if (tx.payment?.updateMany) {
      await tx.payment.updateMany({
        where: { bookingId: id, bookingOrderId: null, status: { in: ["PENDING", "UNPAID"] } },
        data: { status: "CANCELLED" }
      });
    }
    await voucherRepository.releaseVoucherUses([id], tx);
    const settlement = data.keepPaidAsFee
      ? await settlementService.keepAsCancellationFee(updated, tx)
      : await settlementService.cancelForBooking(id, tx);
    await releaseBookingStock(tx, id, `Hoàn kho do huỷ đơn ${updated.bookingCode ?? id}`, "BOOKING_CANCELLED");
    return { ...updated, settlement };
  },

  /** The sub-court a slot without one is booked on: the court's first active sub-court, as pricing picks it. */
  async defaultSurfaceId(courtId: string) {
    const surface = await prisma.courtSurface.findFirst({
      where: { courtId, status: "ACTIVE" },
      orderBy: { sortOrder: "asc" },
      select: { id: true }
    });
    return surface?.id ?? null;
  },

  /** Name and phone a customer's weekly series is recorded under. */
  customerContact(userId: string) {
    return prisma.user.findUnique({ where: { id: userId }, select: { fullName: true, phone: true } });
  },

  /** The occurrences of a weekly series that share this one's order (or, without an order, its series row). */
  seriesSiblings(booking: { bookingOrderId: string | null; bookingSeriesId: string | null }) {
    if (!booking.bookingSeriesId) return Promise.resolve([]);
    return prisma.booking.findMany({
      where: booking.bookingOrderId
        ? { bookingOrderId: booking.bookingOrderId, bookingSeriesId: { not: null } }
        : { bookingSeriesId: booking.bookingSeriesId },
      orderBy: [{ bookingDate: "asc" }, { startTime: "asc" }]
    });
  },

  courtWithPricing(id: string) {
    return prisma.court.findFirst({
      where: { id, approvalStatus: "APPROVED", activeStatus: "ACTIVE", ...partnerAccountActive },
      include: { prices: true, services: true, images: { orderBy: { sortOrder: "asc" } } }
    });
  },

  async courtDepositPercent(id: string) {
    await ensureBookingTables();
    const [row] = await prisma.$queryRaw<Array<{ depositPercent: number | null }>>`
      select deposit_percent::float as "depositPercent"
      from courts
      where id = ${id}
      limit 1
    `;
    return Number(row?.depositPercent ?? 0);
  },

  /**
   * What the platform collected online for this booking (its share of an order's QR), or 0 when it was
   * paid at the counter. Webhooks allocate the received amount to each booking's depositAmount.
   */
  async onlineCollectedAmount(tx: Prisma.TransactionClient, booking: { id: string; bookingOrderId: string | null; depositAmount: unknown }) {
    const paid = await tx.payment.findFirst({
      where: { status: "PAID", OR: [{ bookingId: booking.id }, ...(booking.bookingOrderId ? [{ bookingOrderId: booking.bookingOrderId }] : [])] },
      select: { id: true }
    });
    return paid ? Number(booking.depositAmount) : 0;
  },

  /**
   * Active services sold at this court — the same rows its catalog lists — so a crafted request cannot
   * attach, or draw down the inventory of, another court's or another partner's product.
   */
  async services(ids: string[], courtId: string) {
    await ensureServiceTables();
    const courtSvcs = await prisma.courtService.findMany({ where: { id: { in: ids }, courtId, status: "ACTIVE" } });
    const directSvcs = await prisma.service.findMany({ where: { id: { in: ids }, courtId, status: "ACTIVE" } });
    const map = new Map<string, { id: string; name: string; price: any }>();
    courtSvcs.forEach((s) => map.set(s.id, { id: s.id, name: s.name, price: s.price }));
    directSvcs.forEach((s) => map.set(s.id, { id: s.id, name: s.name, price: s.price }));
    return Array.from(map.values());
  },

  /** Writes a walk-in's service lines on its (first) booking and takes their stock, in the booking's transaction. */
  async attachServicesToBooking(
    tx: Prisma.TransactionClient,
    bookingId: string,
    lines: Array<{ serviceId: string; quantity: number; price: number }>,
    alerts?: StockAlert[]
  ) {
    const created = [];
    for (const line of lines) {
      created.push(
        await tx.bookingService.create({
          data: { id: generateShortId("bs"), bookingId, serviceId: line.serviceId, quantity: line.quantity, unitPrice: line.price, price: line.price * line.quantity, totalPrice: line.price * line.quantity, status: "ACTIVE", addedBy: "BOOKING" }
        })
      );
    }
    await takeBookingStock(tx, { id: bookingId, bookingServices: created }, alerts);
  },

  createWithServices(input: {
    /** Products this booking takes to their reorder level (the partner is told after commit). */
    alerts?: StockAlert[];
    bookingCode: string;
    userId: string;
    courtId: string;
    courtSurfaceId?: string | null;
    bookingDate: Date;
    bookingDateStr?: string;
    startTime: Date;
    endTime: Date;
    startTimeStr?: string;
    endTimeStr?: string;
    basePrice: number;
    dynamicAdjustmentAmount: number;
    subtotal: number;
    voucherDiscountAmount: number;
    totalPrice: number;
    depositAmount: number;
    paymentMethod: PaymentMethod;
    voucherId?: string;
    note?: string;
    demandPredictionSnapshot?: Prisma.InputJsonValue | null;
    services: Array<{ serviceId: string; quantity: number; price: number }>;
  }) {
    return prisma.$transaction(
      async (tx) => {
        const dateStr = input.bookingDateStr ?? input.bookingDate.toISOString().slice(0, 10);
        const startStr = input.startTimeStr ?? input.startTime.toISOString().slice(11, 16);
        const endStr = input.endTimeStr ?? input.endTime.toISOString().slice(11, 16);
        const surfaceId = input.courtSurfaceId ?? null;
        const [problem] = await this.slotProblems(tx, input.courtId, [
          { date: dateStr, startTime: startStr, endTime: endStr, courtSurfaceId: surfaceId }
        ]);
        if (problem === "BLOCKED") {
          throw new ConflictError("Khung giờ này đang trong lịch nghỉ/bảo trì.", "BOOKING_BLOCKED");
        }
        if (problem) {
          throw new ConflictError("Khung giờ này đã có người đặt.", "BOOKING_CONFLICT");
        }

        const bookingId = generateShortId("bk");
        const booking = await tx.booking.create({
          data: {
            id: bookingId,
            bookingCode: input.bookingCode,
            userId: input.userId,
            courtId: input.courtId,
            courtSurfaceId: surfaceId,
            bookingDate: input.bookingDate,
            startTime: input.startTime,
            endTime: input.endTime,
            basePrice: input.basePrice,
            dynamicAdjustmentAmount: input.dynamicAdjustmentAmount,
            subtotal: input.subtotal,
            voucherDiscountAmount: input.voucherDiscountAmount,
            demandPredictionSnapshot: input.demandPredictionSnapshot ?? undefined,
            totalPrice: input.totalPrice,
            depositAmount: input.depositAmount,
            paymentMethod: input.paymentMethod,
            note: input.note,
            bookingSlots: {
              create: [
                {
                  id: generateShortId("bsl"),
                  courtId: input.courtId,
                  court_surface_id: surfaceId,
                  bookingDate: input.bookingDate,
                  startTime: input.startTime,
                  endTime: input.endTime,
                  slotPrice: input.basePrice + input.dynamicAdjustmentAmount
                }
              ]
            },
            bookingServices: {
              create: input.services.map((service) => ({
                id: generateShortId("bs"),
                serviceId: service.serviceId,
                quantity: service.quantity,
                unitPrice: service.price,
                price: service.price * service.quantity,
                totalPrice: service.price * service.quantity,
                status: "ACTIVE",
                // Ordered with the booking (the counter's sales history tells these apart).
                addedBy: "BOOKING"
              }))
            }
          },
          include: { court: true, bookingSlots: true, bookingServices: { include: { service: true } } }
        });
        await takeBookingStock(tx, booking, input.alerts);

        if (input.voucherId && input.voucherDiscountAmount > 0) {
          await takeVoucherUse(tx, input.userId, input.voucherId);
          const split = await voucherDiscountSplit(tx, input.voucherId, input.voucherDiscountAmount);
          await tx.bookingVoucher.create({
            data: {
              id: generateShortId("bv"),
              bookingId: booking.id,
              voucherId: input.voucherId,
              discountAmount: input.voucherDiscountAmount,
              platformShare: split.platformShare,
              partnerShare: split.partnerShare
            }
          });
        }

        return booking;
      },
      { isolationLevel: "Serializable", maxWait: 10000, timeout: 20000 }
    );
  },

  /**
   * For each slot, in order: "BOOKED" when it overlaps an active booking's slot (or legacy slotless booking,
   * or an earlier slot in the same request), "BLOCKED" when it overlaps an active availability block,
   * otherwise null. Overdue PENDING_PAYMENT QR holds whose expiresAt already passed are ignored to prevent ghost locks.
   */
  async slotProblems(
    client: Prisma.TransactionClient,
    courtId: string,
    slots: Array<{ date: string; startTime: string; endTime: string; courtSurfaceId?: string | null }>
  ): Promise<Array<"BOOKED" | "BLOCKED" | null>> {
    if (!slots.length) return [];
    const now = new Date();
    const wanted = slots.map((slot) => ({
      date: slot.date.slice(0, 10),
      surfaceId: slot.courtSurfaceId || null,
      start: timeToDate(slot.startTime.slice(0, 5)).getTime(),
      end: timeToDate(slot.endTime.slice(0, 5)).getTime()
    }));
    const dates = [...new Set(wanted.map((slot) => slot.date))].map((date) => toDbDate(date));
    const [bookedSlots, legacyBookings, blocks] = await Promise.all([
      client.bookingSlot.findMany({
        where: { courtId, bookingDate: { in: dates }, booking: { bookingStatus: { in: ONLINE_BLOCKING_STATUSES } } },
        select: {
          bookingDate: true,
          startTime: true,
          endTime: true,
          court_surface_id: true,
          booking: { select: { bookingStatus: true, payments: { select: { status: true, expiresAt: true } } } }
        }
      }),
      client.booking?.findMany
        ? client.booking.findMany({
            where: {
              courtId,
              bookingDate: { in: dates },
              bookingStatus: { in: ONLINE_BLOCKING_STATUSES },
              bookingSlots: { none: {} }
            },
            select: {
              bookingDate: true,
              startTime: true,
              endTime: true,
              courtSurfaceId: true,
              bookingStatus: true,
              payments: { select: { status: true, expiresAt: true } }
            }
          })
        : Promise.resolve([]),
      client.courtAvailabilityBlock.findMany({
        where: { courtId, status: "ACTIVE", blockDate: { in: dates } },
        select: { blockDate: true, startTime: true, endTime: true, courtSurfaceId: true }
      })
    ]);

    const isStillBlocking = (status?: BookingStatus, payments?: Array<{ status: string; expiresAt: Date }>) => {
      if (!status || status !== "PENDING_PAYMENT") return true;
      if (!payments || payments.length === 0) return true;
      const open = payments.filter((p) => p.status === "PENDING" || p.status === "UNPAID");
      if (!open.length) return false;
      return open.some((p) => p.expiresAt.getTime() > now.getTime());
    };

    const taken = [
      ...bookedSlots
        .filter((row) => isStillBlocking(row.booking?.bookingStatus, row.booking?.payments))
        .map((row) => ({
          date: row.bookingDate.toISOString().slice(0, 10),
          surfaceId: row.court_surface_id,
          start: row.startTime.getTime(),
          end: row.endTime.getTime(),
          problem: "BOOKED" as const
        })),
      ...legacyBookings
        .filter((row) => isStillBlocking(row.bookingStatus, row.payments))
        .map((row) => ({
          date: row.bookingDate.toISOString().slice(0, 10),
          surfaceId: row.courtSurfaceId,
          start: row.startTime.getTime(),
          end: row.endTime.getTime(),
          problem: "BOOKED" as const
        })),
      ...blocks.map((row) => ({
        date: row.blockDate.toISOString().slice(0, 10),
        surfaceId: row.courtSurfaceId,
        start: row.startTime.getTime(),
        end: row.endTime.getTime(),
        problem: "BLOCKED" as const
      }))
    ];

    return wanted.map((slot, idx) => {
      const hit = taken.find(
        (other) =>
          other.date === slot.date &&
          (!slot.surfaceId || other.surfaceId === null || other.surfaceId === slot.surfaceId) &&
          slot.start < other.end &&
          slot.end > other.start
      );
      if (hit) return hit.problem;
      // Intra-request duplicate/overlapping slot detection
      const selfHit = wanted.slice(0, idx).some(
        (earlier) =>
          earlier.date === slot.date &&
          (!slot.surfaceId || !earlier.surfaceId || earlier.surfaceId === slot.surfaceId) &&
          slot.start < earlier.end &&
          slot.end > earlier.start
      );
      return selfHit ? "BOOKED" : null;
    });
  },

  /** One entry per slot (truthy when it cannot be booked), checked inside the booking's transaction. */
  async findConflictsInTransaction(
    tx: Prisma.TransactionClient,
    courtId: string,
    date: string,
    slots: Array<{ date?: string; startTime: string; endTime: string; courtSurfaceId?: string; court_surface_id?: string; courtSubId?: string }>
  ) {
    return this.slotProblems(
      tx,
      courtId,
      slots.map((slot) => ({
        date: slot.date || date,
        startTime: slot.startTime,
        endTime: slot.endTime,
        courtSurfaceId: slot.courtSurfaceId || slot.court_surface_id || slot.courtSubId || null
      }))
    );
  },

  createCheckout(input: {
    /** Products this booking takes to their reorder level (the partner is told after commit). */
    alerts?: StockAlert[];
    bookingCode: string;
    userId: string;
    courtId: string;
    bookingDate: string;
    slots: Array<{ startTime: string; endTime: string; price: number; courtSurfaceId?: string; court_surface_id?: string; courtSubId?: string; basePrice?: number; dynamicAdjustment?: number; finalPrice?: number }>;
    services: Array<{ serviceId: string; quantity: number; price: number }>;
    courtSubtotal: number;
    subtotal: number;
    voucherDiscountAmount: number;
    totalAmount: number;
    depositAmount: number;
    paymentType: PaymentType;
    paymentAmount: number;
    voucherId?: string;
    note?: string;
    provider: string;
    externalOrderId: string;
    qrCodeUrl: string | null;
    qrPayload: string | null;
    paymentReference: string;
    expiresAt: Date;
  }) {
    return prisma.$transaction(
      async (tx) => {
        const conflicts = await this.findConflictsInTransaction(tx, input.courtId, input.bookingDate, input.slots);
        if (conflicts.some(Boolean)) return { conflict: true as const };

        const sortedSlots = [...input.slots].sort((left, right) => left.startTime.localeCompare(right.startTime));
        const firstSlot = sortedSlots[0];
        const lastSlot = sortedSlots[sortedSlots.length - 1];
        const primarySurfaceId = (firstSlot as any).courtSurfaceId || (firstSlot as any).court_surface_id || (firstSlot as any).courtSubId || null;
        const bookingId = generateShortId("bk");
        const booking = await tx.booking.create({
          data: {
            id: bookingId,
            bookingCode: input.bookingCode,
            userId: input.userId,
            courtId: input.courtId,
            courtSurfaceId: primarySurfaceId,
            bookingDate: toDbDate(input.bookingDate),
            startTime: timeToDate(firstSlot.startTime),
            endTime: timeToDate(lastSlot.endTime),
            basePrice: input.courtSubtotal,
            dynamicAdjustmentAmount: 0,
            subtotal: input.subtotal,
            voucherDiscountAmount: input.voucherDiscountAmount,
            totalPrice: input.totalAmount,
            depositAmount: input.depositAmount,
            paymentMethod: "QR_TRANSFER",
            paymentStatus: "PENDING",
            bookingStatus: "PENDING_PAYMENT",
            note: input.note,
            bookingSlots: {
              create: sortedSlots.map((slot) => ({
                courtId: input.courtId,
                court_surface_id: (slot as any).courtSurfaceId || (slot as any).court_surface_id || (slot as any).courtSubId || primarySurfaceId,
                bookingDate: toDbDate((slot as any).date || input.bookingDate),
                startTime: timeToDate(slot.startTime),
                endTime: timeToDate(slot.endTime),
                slotPrice: (slot as any).finalPrice ?? slot.price
              }))
            },
            bookingServices: {
              create: input.services.map((service) => ({
                id: generateShortId("bs"),
                serviceId: service.serviceId,
                quantity: service.quantity,
                unitPrice: service.price,
                price: service.price * service.quantity,
                totalPrice: service.price * service.quantity,
                status: "ACTIVE",
                // Ordered with the booking (the counter's sales history tells these apart).
                addedBy: "BOOKING"
              }))
            }
          },
          include: { court: true, bookingSlots: true, bookingServices: { include: { service: true } } }
        });
        await takeBookingStock(tx, booking, input.alerts);

        if (input.voucherId && input.voucherDiscountAmount > 0) {
          await takeVoucherUse(tx, input.userId, input.voucherId);
          const split = await voucherDiscountSplit(tx, input.voucherId, input.voucherDiscountAmount);
          await tx.bookingVoucher.create({
            data: {
              id: generateShortId("bv"),
              bookingId: booking.id,
              voucherId: input.voucherId,
              discountAmount: input.voucherDiscountAmount,
              platformShare: split.platformShare,
              partnerShare: split.partnerShare
            }
          });
        }

        const payment = await tx.payment.create({
          data: {
            bookingId: booking.id,
            userId: input.userId,
            provider: input.provider,
            paymentMethod: "QR_TRANSFER",
            paymentType: input.paymentType,
            amount: input.paymentAmount,
            currency: "VND",
            status: "PENDING",
            externalOrderId: input.externalOrderId,
            qrCodeUrl: input.qrCodeUrl ?? undefined,
            qrPayload: input.qrPayload ?? undefined,
            paymentReference: input.paymentReference,
            expiresAt: input.expiresAt
          }
        });

        return { conflict: false as const, booking, payment };
      },
      { isolationLevel: "Serializable", maxWait: 10000, timeout: 20000 }
    );
  },

  createPayAtCourtCheckout(input: {
    /** Products this booking takes to their reorder level (the partner is told after commit). */
    alerts?: StockAlert[];
    bookingCode: string;
    userId: string;
    courtId: string;
    bookingDate: string;
    slots: Array<{ startTime: string; endTime: string; price: number; courtSurfaceId?: string; court_surface_id?: string; courtSubId?: string; basePrice?: number; dynamicAdjustment?: number; finalPrice?: number }>;
    services: Array<{ serviceId: string; quantity: number; price: number }>;
    courtSubtotal: number;
    subtotal: number;
    voucherDiscountAmount: number;
    totalAmount: number;
    voucherId?: string;
    note?: string;
  }) {
    return prisma.$transaction(
      async (tx) => {
        const conflicts = await this.findConflictsInTransaction(tx, input.courtId, input.bookingDate, input.slots);
        if (conflicts.some(Boolean)) return { conflict: true as const };

        const sortedSlots = [...input.slots].sort((left, right) => left.startTime.localeCompare(right.startTime));
        const firstSlot = sortedSlots[0];
        const lastSlot = sortedSlots[sortedSlots.length - 1];
        const primarySurfaceId = (firstSlot as any).courtSurfaceId || (firstSlot as any).court_surface_id || (firstSlot as any).courtSubId || null;
        const bookingId = generateShortId("bk");
        const booking = await tx.booking.create({
          data: {
            id: bookingId,
            bookingCode: input.bookingCode,
            userId: input.userId,
            courtId: input.courtId,
            courtSurfaceId: primarySurfaceId,
            bookingDate: toDbDate(input.bookingDate),
            startTime: timeToDate(firstSlot.startTime),
            endTime: timeToDate(lastSlot.endTime),
            basePrice: input.courtSubtotal,
            dynamicAdjustmentAmount: 0,
            subtotal: input.subtotal,
            voucherDiscountAmount: input.voucherDiscountAmount,
            totalPrice: input.totalAmount,
            depositAmount: 0,
            paymentMethod: "CASH",
            paymentStatus: "UNPAID",
            bookingStatus: "CONFIRMED",
            note: input.note,
            bookingSlots: {
              create: sortedSlots.map((slot) => ({
                courtId: input.courtId,
                court_surface_id: (slot as any).courtSurfaceId || (slot as any).court_surface_id || (slot as any).courtSubId || primarySurfaceId,
                bookingDate: toDbDate((slot as any).date || input.bookingDate),
                startTime: timeToDate(slot.startTime),
                endTime: timeToDate(slot.endTime),
                slotPrice: (slot as any).finalPrice ?? slot.price
              }))
            },
            bookingServices: {
              create: input.services.map((service) => ({
                id: generateShortId("bs"),
                serviceId: service.serviceId,
                quantity: service.quantity,
                unitPrice: service.price,
                price: service.price * service.quantity,
                totalPrice: service.price * service.quantity,
                status: "ACTIVE",
                // Ordered with the booking (the counter's sales history tells these apart).
                addedBy: "BOOKING"
              }))
            }
          },
          include: { court: true, bookingSlots: true, bookingServices: { include: { service: true } } }
        });
        await takeBookingStock(tx, booking, input.alerts);

        if (input.voucherId && input.voucherDiscountAmount > 0) {
          await takeVoucherUse(tx, input.userId, input.voucherId);
          const split = await voucherDiscountSplit(tx, input.voucherId, input.voucherDiscountAmount);
          await tx.bookingVoucher.create({
            data: {
              id: generateShortId("bv"),
              bookingId: booking.id,
              voucherId: input.voucherId,
              discountAmount: input.voucherDiscountAmount,
              platformShare: split.platformShare,
              partnerShare: split.partnerShare
            }
          });
        }

        return { conflict: false as const, booking };
      },
      { isolationLevel: "Serializable", maxWait: 10000, timeout: 20000 }
    );
  },

  createOrderCheckout(input: {
    /** Products this booking takes to their reorder level (the partner is told after commit). */
    alerts?: StockAlert[];
    userId: string;
    courtId: string;
    days: Array<{
      bookingCode: string;
      bookingDate: string;
      slots: Array<{ startTime: string; endTime: string; price: number; courtSurfaceId?: string; court_surface_id?: string; courtSubId?: string; basePrice?: number; dynamicAdjustment?: number; finalPrice?: number }>;
      services: Array<{ serviceId: string; quantity: number; price: number }>;
      courtSubtotal: number;
      subtotal: number;
      voucherDiscountAmount: number;
      totalAmount: number;
      /** Weekly series only: which `series.templates` entry this day repeats. */
      templateIndex?: number;
    }>;
    /** Weekly series (customer repeat booking): one `booking_series` row per picked day that got a booking. */
    series?: WeeklySeriesInput;
    subtotal: number;
    voucherDiscountAmount: number;
    totalAmount: number;
    paymentType: PaymentType;
    paymentAmount: number;
    voucherId?: string;
    note?: string;
    provider: string;
    externalOrderId: string;
    qrCodeUrl: string | null;
    qrPayload: string | null;
    paymentReference: string;
    expiresAt: Date;
  }) {
    return prisma.$transaction(
      async (tx) => {
        const daySlots = input.days.flatMap((day) => day.slots.map((slot) => ({ ...slot, date: day.bookingDate })));
        const conflicts = await this.findConflictsInTransaction(tx, input.courtId, input.days[0].bookingDate, daySlots);
        const conflictIndex = conflicts.findIndex(Boolean);
        if (conflictIndex >= 0) return { conflict: true as const, conflictDate: daySlots[conflictIndex].date };

        const orderId = generateShortId("bo");
        await tx.bookingOrder.create({
          data: {
            id: orderId,
            userId: input.userId,
            courtId: input.courtId,
            subtotal: input.subtotal,
            voucherDiscountAmount: input.voucherDiscountAmount,
            totalAmount: input.totalAmount,
            paymentType: input.paymentType,
            status: "PENDING",
            note: input.note
          }
        });

        if (input.voucherId && input.voucherDiscountAmount > 0) {
          await takeVoucherUse(tx, input.userId, input.voucherId);
        }

        const seriesIds = await createSeriesRows(tx, input);

        const bookings = [];
        for (const day of input.days) {
          const sortedSlots = [...day.slots].sort((left, right) => left.startTime.localeCompare(right.startTime));
          const firstSlot = sortedSlots[0];
          const lastSlot = sortedSlots[sortedSlots.length - 1];
          const primarySurfaceId = (firstSlot as any).courtSurfaceId || (firstSlot as any).court_surface_id || (firstSlot as any).courtSubId || null;
          const bookingId = generateShortId("bk");
          const booking = await tx.booking.create({
            data: {
              id: bookingId,
              bookingCode: day.bookingCode,
              userId: input.userId,
              courtId: input.courtId,
              courtSurfaceId: primarySurfaceId,
              bookingOrderId: orderId,
              bookingSeriesId: input.series ? seriesIds.get(day.templateIndex ?? 0) : undefined,
              bookingDate: toDbDate(day.bookingDate),
              startTime: timeToDate(firstSlot.startTime),
              endTime: timeToDate(lastSlot.endTime),
              basePrice: day.courtSubtotal,
              dynamicAdjustmentAmount: 0,
              subtotal: day.subtotal,
              voucherDiscountAmount: day.voucherDiscountAmount,
              totalPrice: day.totalAmount,
              depositAmount: 0,
              paymentMethod: "QR_TRANSFER",
              paymentStatus: "PENDING",
              bookingStatus: "PENDING_PAYMENT",
              note: input.note,
              bookingSlots: {
                create: sortedSlots.map((slot) => ({
                  courtId: input.courtId,
                  court_surface_id: (slot as any).courtSurfaceId || (slot as any).court_surface_id || (slot as any).courtSubId || primarySurfaceId,
                  bookingDate: toDbDate(day.bookingDate),
                  startTime: timeToDate(slot.startTime),
                  endTime: timeToDate(slot.endTime),
                  slotPrice: (slot as any).finalPrice ?? slot.price
                }))
              },
              bookingServices: {
                create: day.services.map((service) => ({
                  id: generateShortId("bs"),
                  serviceId: service.serviceId,
                  quantity: service.quantity,
                  unitPrice: service.price,
                  price: service.price * service.quantity,
                  totalPrice: service.price * service.quantity,
                  status: "ACTIVE",
                  // Ordered with the booking (the counter's sales history tells these apart).
                  addedBy: "BOOKING"
                }))
              }
            },
            include: { court: true, bookingSlots: true, bookingServices: { include: { service: true } } }
          });
          await takeBookingStock(tx, booking, input.alerts);
          bookings.push(booking);

          if (input.voucherId && day.voucherDiscountAmount > 0) {
            const split = await voucherDiscountSplit(tx, input.voucherId, day.voucherDiscountAmount);
            await tx.bookingVoucher.create({
              data: {
                id: generateShortId("bv"),
                bookingId: booking.id,
                voucherId: input.voucherId,
                discountAmount: day.voucherDiscountAmount,
                platformShare: split.platformShare,
                partnerShare: split.partnerShare
              }
            });
          }
        }

        const payment = await tx.payment.create({
          data: {
            bookingId: bookings[0].id,
            bookingOrderId: orderId,
            userId: input.userId,
            provider: input.provider,
            paymentMethod: "QR_TRANSFER",
            paymentType: input.paymentType,
            amount: input.paymentAmount,
            currency: "VND",
            status: "PENDING",
            externalOrderId: input.externalOrderId,
            qrCodeUrl: input.qrCodeUrl ?? undefined,
            qrPayload: input.qrPayload ?? undefined,
            paymentReference: input.paymentReference,
            expiresAt: input.expiresAt
          }
        });

        return { conflict: false as const, orderId, bookings, payment };
      },
      { isolationLevel: "Serializable", maxWait: 10000, timeout: 20000 }
    );
  },

  createPayAtCourtOrderCheckout(input: {
    /** Products this booking takes to their reorder level (the partner is told after commit). */
    alerts?: StockAlert[];
    userId: string;
    courtId: string;
    days: Array<{
      bookingCode: string;
      bookingDate: string;
      slots: Array<{ startTime: string; endTime: string; price: number; courtSurfaceId?: string; court_surface_id?: string; courtSubId?: string; basePrice?: number; dynamicAdjustment?: number; finalPrice?: number }>;
      services: Array<{ serviceId: string; quantity: number; price: number }>;
      courtSubtotal: number;
      subtotal: number;
      voucherDiscountAmount: number;
      totalAmount: number;
      templateIndex?: number;
    }>;
    series?: WeeklySeriesInput;
    voucherId?: string;
    note?: string;
  }) {
    return prisma.$transaction(
      async (tx) => {
        const daySlots = input.days.flatMap((day) => day.slots.map((slot) => ({ ...slot, date: day.bookingDate })));
        const conflicts = await this.findConflictsInTransaction(tx, input.courtId, input.days[0].bookingDate, daySlots);
        const conflictIndex = conflicts.findIndex(Boolean);
        if (conflictIndex >= 0) return { conflict: true as const, conflictDate: daySlots[conflictIndex].date };

        const orderId = generateShortId("bo");
        const totalAmount = input.days.reduce((sum, day) => sum + day.totalAmount, 0);
        const subtotal = input.days.reduce((sum, day) => sum + day.subtotal, 0);
        const voucherDiscountAmount = input.days.reduce((sum, day) => sum + day.voucherDiscountAmount, 0);
        await tx.bookingOrder.create({
          data: {
            id: orderId,
            userId: input.userId,
            courtId: input.courtId,
            subtotal,
            voucherDiscountAmount,
            totalAmount,
            paymentType: "PAY_AT_COURT",
            status: "PENDING",
            note: input.note
          }
        });

        if (input.voucherId && voucherDiscountAmount > 0) {
          await takeVoucherUse(tx, input.userId, input.voucherId);
        }

        const seriesIds = await createSeriesRows(tx, input);

        const bookings = [];
        for (const day of input.days) {
          const sortedSlots = [...day.slots].sort((left, right) => left.startTime.localeCompare(right.startTime));
          const firstSlot = sortedSlots[0];
          const lastSlot = sortedSlots[sortedSlots.length - 1];
          const primarySurfaceId = (firstSlot as any).courtSurfaceId || (firstSlot as any).court_surface_id || (firstSlot as any).courtSubId || null;
          const bookingId = generateShortId("bk");

          const booking = await tx.booking.create({
            data: {
              id: bookingId,
              bookingCode: day.bookingCode,
              userId: input.userId,
              courtId: input.courtId,
              courtSurfaceId: primarySurfaceId,
              bookingOrderId: orderId,
              bookingSeriesId: input.series ? seriesIds.get(day.templateIndex ?? 0) : undefined,
              bookingDate: toDbDate(day.bookingDate),
              startTime: timeToDate(firstSlot.startTime),
              endTime: timeToDate(lastSlot.endTime),
              basePrice: day.courtSubtotal,
              dynamicAdjustmentAmount: 0,
              subtotal: day.subtotal,
              voucherDiscountAmount: day.voucherDiscountAmount,
              totalPrice: day.totalAmount,
              depositAmount: 0,
              paymentMethod: "CASH",
              paymentStatus: "UNPAID",
              bookingStatus: "CONFIRMED",
              note: input.note,
              bookingSlots: {
                create: sortedSlots.map((slot) => ({
                  courtId: input.courtId,
                  court_surface_id: (slot as any).courtSurfaceId || (slot as any).court_surface_id || (slot as any).courtSubId || primarySurfaceId,
                  bookingDate: toDbDate(day.bookingDate),
                  startTime: timeToDate(slot.startTime),
                  endTime: timeToDate(slot.endTime),
                  slotPrice: (slot as any).finalPrice ?? slot.price
                }))
              },
              bookingServices: {
                create: day.services.map((service) => ({
                  id: generateShortId("bs"),
                  serviceId: service.serviceId,
                  quantity: service.quantity,
                  unitPrice: service.price,
                  price: service.price * service.quantity,
                  totalPrice: service.price * service.quantity,
                  status: "ACTIVE",
                  // Ordered with the booking (the counter's sales history tells these apart).
                  addedBy: "BOOKING"
                }))
              }
            },
            include: { court: true, bookingSlots: true, bookingServices: { include: { service: true } } }
          });
          await takeBookingStock(tx, booking, input.alerts);
          bookings.push(booking);

          if (input.voucherId && day.voucherDiscountAmount > 0) {
            const split = await voucherDiscountSplit(tx, input.voucherId, day.voucherDiscountAmount);
            await tx.bookingVoucher.create({
              data: {
                id: generateShortId("bv"),
                bookingId: booking.id,
                voucherId: input.voucherId,
                discountAmount: day.voucherDiscountAmount,
                platformShare: split.platformShare,
                partnerShare: split.partnerShare
              }
            });
          }
        }

        return { conflict: false as const, orderId, bookings };
      },
      { isolationLevel: "Serializable", maxWait: 10000, timeout: 20000 }
    );
  },

  toDbDate
};
