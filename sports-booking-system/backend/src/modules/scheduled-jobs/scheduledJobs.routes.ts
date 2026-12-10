import { Router } from "express";
import { cronSecretMiddleware } from "../../middlewares/cronSecret.middleware.js";
import { scheduledJobsController } from "./scheduledJobs.controller.js";

/** Background jobs over HTTP for a scheduler (scheduledJobs.service.ts). Vercel Cron calls with GET; others may POST. */
export const scheduledJobRoutes = Router();
scheduledJobRoutes.use(cronSecretMiddleware);
scheduledJobRoutes.get("/run", scheduledJobsController.run);
scheduledJobRoutes.post("/run", scheduledJobsController.run);
