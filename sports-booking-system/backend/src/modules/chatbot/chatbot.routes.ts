import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { UserRole } from "@prisma/client";
import { authMiddleware, optionalAuthMiddleware } from "../../middlewares/auth.middleware.js";
import { requireRole } from "../../middlewares/role.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { chatbotController } from "./chatbot.controller.js";
import { confirmBookingSchema, getConversationSchema, sendMessageSchema } from "./chatbot.validation.js";

const chatbotRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip ?? "unknown")
});

export const chatbotRoutes = Router();

chatbotRoutes.post("/messages", optionalAuthMiddleware, chatbotRateLimit, validate(sendMessageSchema), chatbotController.sendMessage);

chatbotRoutes.get("/conversations", authMiddleware, chatbotRateLimit, requireRole(UserRole.USER), chatbotController.listConversations);
chatbotRoutes.get(
  "/conversations/:id",
  authMiddleware,
  chatbotRateLimit,
  requireRole(UserRole.USER),
  validate(getConversationSchema),
  chatbotController.getConversation
);
chatbotRoutes.post(
  "/bookings/confirm",
  authMiddleware,
  chatbotRateLimit,
  requireRole(UserRole.USER),
  validate(confirmBookingSchema),
  chatbotController.confirmBooking
);
