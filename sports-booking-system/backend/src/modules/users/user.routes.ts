import { Router } from "express";
import { UserRole } from "@prisma/client";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/role.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { userController } from "./user.controller.js";
import { myBookingsQuerySchema, updateMeSchema } from "./user.validation.js";
import { cancelBookingSchema } from "../bookings/booking.validation.js";

export const userRoutes = Router();

userRoutes.use(authMiddleware, requireRole(UserRole.USER, UserRole.PARTNER, UserRole.ADMIN, UserRole.RECIPIENT));
userRoutes.get("/me", userController.me);
userRoutes.put("/me", validate(updateMeSchema), userController.updateMe);
userRoutes.get("/me/bookings", requireRole(UserRole.USER), validate(myBookingsQuerySchema), userController.bookings);
userRoutes.get("/me/bookings/:id", requireRole(UserRole.USER), userController.bookingDetail);
userRoutes.put("/me/bookings/:id/cancel", requireRole(UserRole.USER), validate(cancelBookingSchema), userController.cancelBooking);
userRoutes.put("/me/bookings/:id/cancel-series", requireRole(UserRole.USER), validate(cancelBookingSchema), userController.cancelBookingSeries);
