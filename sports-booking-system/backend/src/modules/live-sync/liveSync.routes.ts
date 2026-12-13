import { Router } from "express";
import { liveSyncAuthMiddleware } from "../../middlewares/auth.middleware.js";
import { liveSyncController } from "./liveSync.controller.js";

export const liveSyncRoutes = Router();

liveSyncRoutes.get("/sync", liveSyncAuthMiddleware, liveSyncController.sync);
