import type { NextFunction, Request, Response } from "express";
import { UserRole } from "@prisma/client";
import { prisma } from "../config/db.js";
import { AppError } from "../shared/errors/AppError.js";

/**
 * Blocks operational partner routes (vouchers, tournaments, withdrawals, dynamic pricing,
 * services, inventory writes, staff management, bookings) until an admin approves the partner's
 * profile. Non-PARTNER roles (e.g. RECIPIENT/ADMIN on shared routes) pass straight through.
 */
export async function requireApprovedPartner(req: Request, _res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== UserRole.PARTNER) {
    return next();
  }
  try {
    const profile = await prisma.partnerProfile.findUnique({
      where: { userId: req.user.id },
      select: { approvalStatus: true }
    });
    if (!profile || profile.approvalStatus !== "APPROVED") {
      return next(
        new AppError(
          403,
          "PARTNER_NOT_APPROVED",
          "Hồ sơ đối tác cần được quản trị viên phê duyệt trước khi sử dụng tính năng này"
        )
      );
    }
    return next();
  } catch (error) {
    return next(error);
  }
}
