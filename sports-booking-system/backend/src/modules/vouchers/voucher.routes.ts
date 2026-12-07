import { Router } from "express";
import { UserRole } from "@prisma/client";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { publicCache } from "../../middlewares/cache.middleware.js";
import { requireRole } from "../../middlewares/role.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { voucherController } from "./voucher.controller.js";
import { voucherIdParamsSchema } from "./voucher.validation.js";

export const voucherRoutes = Router();

voucherRoutes.get("/", publicCache(30, 120), voucherController.list);
voucherRoutes.get("/me", authMiddleware, requireRole(UserRole.USER), voucherController.myVouchers);
voucherRoutes.post("/check-eligibility", voucherController.checkEligibility);
voucherRoutes.post("/validate", authMiddleware, requireRole(UserRole.USER), voucherController.validate);
voucherRoutes.post("/:id/click", validate(voucherIdParamsSchema), voucherController.click);
voucherRoutes.get("/:id", publicCache(30, 120), voucherController.detail);
voucherRoutes.post("/:id/claim", authMiddleware, requireRole(UserRole.USER), validate(voucherIdParamsSchema), voucherController.claim);
voucherRoutes.post("/claim-all", authMiddleware, requireRole(UserRole.USER), voucherController.claimAll);
voucherRoutes.post("/claim-all-platform", authMiddleware, requireRole(UserRole.USER), voucherController.claimAllPlatform);
