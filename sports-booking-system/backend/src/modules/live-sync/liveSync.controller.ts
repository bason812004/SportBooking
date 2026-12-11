import { asyncHandler } from "../../shared/utils/asyncHandler.js";
import { sendSuccess } from "../../shared/utils/response.js";
import { liveSyncService } from "./liveSync.service.js";

export const liveSyncController = {
  sync: asyncHandler(async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    const snapshot = await liveSyncService.snapshot(req.user?.id);
    return sendSuccess(res, snapshot);
  })
};
