import { asyncHandler } from "../../shared/utils/asyncHandler.js";
import { sendSuccess } from "../../shared/utils/response.js";
import { scheduledJobsService } from "./scheduledJobs.service.js";

export const scheduledJobsController = {
  run: asyncHandler(async (_req, res) => sendSuccess(res, await scheduledJobsService.runAll()))
};
