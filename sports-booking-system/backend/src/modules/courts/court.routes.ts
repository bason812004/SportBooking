import { Router } from "express";
import { publicCache } from "../../middlewares/cache.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { reviewController } from "../reviews/review.controller.js";
import { courtController } from "./court.controller.js";
import { availabilitySchema, courtListSchema } from "./court.validation.js";

export const courtRoutes = Router();

courtRoutes.get("/", publicCache(30, 120), validate(courtListSchema), courtController.list);
courtRoutes.get("/:id", publicCache(30, 120), courtController.detail);
courtRoutes.get("/:id/availability", validate(availabilitySchema), courtController.availability);
courtRoutes.get("/:id/reviews", publicCache(20, 60), reviewController.listByCourt);
