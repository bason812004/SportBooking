import { Router } from "express";
import { optionalAuthMiddleware } from "../../middlewares/auth.middleware.js";
import { liveSyncController } from "./liveSync.controller.js";

export const liveSyncRoutes = Router();

liveSyncRoutes.get("/sync", optionalAuthMiddleware, liveSyncController.sync);
