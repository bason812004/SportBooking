import crypto from "node:crypto";
import { prisma } from "../../config/db.js";
import { timeToDate, toDbDate } from "../../shared/utils/time.js";

export type SlotHoldInput = {
  courtSurfaceId?: string | null;
  bookingDate: string;
  startTime: string;
  endTime: string;
};

export type ActiveSlotHold = {
  courtSurfaceId: string | null;
  startTime: Date;
  endTime: Date;
  customerName: string | null;
  expiresAt: Date;
};

export const slotHoldRepository = {
  async replaceForSession(params: {
    courtId: string;
    sessionId: string;
    userId: string | null;
    customerName: string | null;
    slots: SlotHoldInput[];
    expiresAt: Date;
  }) {
    const now = new Date();
    const { courtId, sessionId, userId, customerName, slots, expiresAt } = params;

    // Resolve valid active surfaces for this court once so forged surfaceIds are ignored safely.
    let validSurfaceIds = new Set<string>();
    let defaultSurfaceId: string | null = null;
    if (slots.length > 0) {
      const surfaces = await prisma.courtSurface.findMany({
        where: { courtId, status: "ACTIVE" },
        orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
        select: { id: true }
      });
      validSurfaceIds = new Set(surfaces.map((s) => s.id));
      defaultSurfaceId = surfaces[0]?.id ?? null;
    }

    const deduped = new Map<string, SlotHoldInput & { resolvedSurfaceId: string | null }>();
    for (const slot of slots) {
      const resolvedSurfaceId =
        slot.courtSurfaceId && validSurfaceIds.has(slot.courtSurfaceId)
          ? slot.courtSurfaceId
          : defaultSurfaceId;
      const key = `${resolvedSurfaceId ?? ""}|${slot.bookingDate}|${slot.startTime}|${slot.endTime}`;
      if (!deduped.has(key)) {
        deduped.set(key, { ...slot, resolvedSurfaceId });
      }
    }

    const rows = Array.from(deduped.values()).map((slot) => ({
      id: crypto.randomUUID(),
      sessionId,
      userId,
      customerName,
      courtId,
      courtSurfaceId: slot.resolvedSurfaceId,
      bookingDate: toDbDate(slot.bookingDate),
      startTime: timeToDate(slot.startTime),
      endTime: timeToDate(slot.endTime),
      expiresAt
    }));

    return prisma.$transaction(async (tx) => {
      await tx.slotSelectionHold.deleteMany({
        where: {
          courtId,
          OR: [{ sessionId }, { expiresAt: { lte: now } }]
        }
      });

      if (rows.length > 0) {
        await tx.slotSelectionHold.createMany({ data: rows });
      }
      return rows.length;
    });
  },

  async listActiveForCourtDay(courtId: string, day: Date): Promise<ActiveSlotHold[]> {
    try {
      const model = (prisma as any).slotSelectionHold;
      if (!model?.findMany) return [];
      return await model.findMany({
        where: {
          courtId,
          bookingDate: day,
          expiresAt: { gt: new Date() }
        },
        orderBy: { startTime: "asc" },
        select: {
          courtSurfaceId: true,
          startTime: true,
          endTime: true,
          customerName: true,
          expiresAt: true
        }
      });
    } catch {
      return [];
    }
  }
};
