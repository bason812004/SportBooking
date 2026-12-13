import { validate } from "../../middlewares/validate.middleware.js";
import { bookingParamsSchema } from "../cashier/cashier.validation.js";
import { checkoutPaymentSchema, checkoutPaymentByIdSchema } from "./checkout.validation.js";
import { Router } from "express";
import { UserRole } from "@prisma/client";
import { asyncHandler } from "../../shared/utils/asyncHandler.js";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/role.middleware.js";
import { checkoutController } from "./checkout.controller.js";

export const checkoutRoutes = Router();

checkoutRoutes.use(authMiddleware);

// POST only: opening the bill creates or recalculates its checkout row, and a GET must never write booking data.
checkoutRoutes.post("/booking/:bookingId", validate(bookingParamsSchema), asyncHandler(checkoutController.getCheckoutByBooking));
checkoutRoutes.post("/:checkoutId/payment", requireRole(UserRole.PARTNER, UserRole.RECIPIENT, UserRole.ADMIN), validate(checkoutPaymentByIdSchema), asyncHandler(checkoutController.processPayment));
checkoutRoutes.post("/payment", requireRole(UserRole.PARTNER, UserRole.RECIPIENT, UserRole.ADMIN), validate(checkoutPaymentSchema), asyncHandler(checkoutController.processPayment));
