import { Router } from "express";
import { optionalAuthMiddleware } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { slotHoldController } from "./slotHold.controller.js";
import { syncSlotHoldsSchema } from "./slotHold.validation.js";

export const slotHoldRoutes = Router({ mergeParams: true });

// Supports both PUT (interactive sync) and POST (navigator.sendBeacon on pagehide).
slotHoldRoutes.put("/", optionalAuthMiddleware, validate(syncSlotHoldsSchema), slotHoldController.sync);
slotHoldRoutes.post("/", optionalAuthMiddleware, validate(syncSlotHoldsSchema), slotHoldController.sync);
