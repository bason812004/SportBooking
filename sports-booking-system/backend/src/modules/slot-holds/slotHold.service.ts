import { prisma } from "../../config/db.js";
import { liveSyncService } from "../live-sync/liveSync.service.js";
import { announceCourtAvailability } from "../realtime/courtAvailability.js";
import { slotHoldRepository, type SlotHoldInput } from "./slotHold.repository.js";

const HOLD_TTL_MS = 120_000;

export const slotHoldService = {
  async sync(params: {
    courtId: string;
    sessionId: string;
    userId?: string;
    slots: SlotHoldInput[];
  }) {
    const { courtId, sessionId, userId, slots } = params;

    let customerName: string | null = null;
    if (userId && slots.length > 0) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { fullName: true }
      });
      customerName = user?.fullName ?? null;
    }

    const expiresAt = new Date(Date.now() + HOLD_TTL_MS);
    const heldCount = await slotHoldRepository.replaceForSession({
      courtId,
      sessionId,
      userId: userId ?? null,
      customerName,
      slots,
      expiresAt
    });

    announceCourtAvailability(courtId, "slot-hold");
    await liveSyncService.bump(["slot-holds"], { entityId: courtId, action: "SLOT_HOLD_SYNCED" });

    return {
      courtId,
      heldCount,
      expiresAt: expiresAt.toISOString()
    };
  }
};
