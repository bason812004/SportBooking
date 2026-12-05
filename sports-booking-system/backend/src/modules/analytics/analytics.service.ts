import { ForbiddenError } from "../../shared/errors/AppError.js";
import { logger } from "../../shared/utils/logger.js";
import { analyticsRepository } from "./analytics.repository.js";
import { prisma } from "../../config/db.js";

/** The partner profile id of a partner account (the partner report reads by it). */
export async function partnerIdForUser(userId: string) {
  const profile = await prisma.partnerProfile.findUnique({ where: { userId } });
  if (!profile) throw new ForbiddenError("Tài khoản đối tác chưa có hồ sơ");
  return profile.id;
}

export async function trackEvent(input: Parameters<typeof analyticsRepository.trackEvent>[0]) {
  try {
    return await analyticsRepository.trackEvent(input);
  } catch (error) {
    logger.warn("analytics_event_failed", { eventType: input.eventType, error: error instanceof Error ? error.message : String(error) });
    return null;
  }
}
