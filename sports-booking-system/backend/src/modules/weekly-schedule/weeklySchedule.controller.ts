import { asyncHandler } from "../../shared/utils/asyncHandler.js";
import { sendSuccess } from "../../shared/utils/response.js";
import { weeklyScheduleService } from "./weeklySchedule.service.js";

export const weeklyScheduleController = {
  show: asyncHandler(async (req, res) => {
    const { courtId } = req.params;
    const weekStart = typeof req.query.weekStart === "string" ? req.query.weekStart : undefined;
    const surfaceId =
      typeof req.query.surfaceId === "string"
        ? req.query.surfaceId
        : typeof req.query.courtSurfaceId === "string"
          ? req.query.courtSurfaceId
          : undefined;
    const versionTag = typeof req.query._v === "string" ? req.query._v : undefined;
    const result = await weeklyScheduleService.build(courtId, weekStart, surfaceId, versionTag);
    sendSuccess(res, result);
  })
};
