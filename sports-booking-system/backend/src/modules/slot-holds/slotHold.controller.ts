import { asyncHandler } from "../../shared/utils/asyncHandler.js";
import { sendSuccess } from "../../shared/utils/response.js";
import { slotHoldService } from "./slotHold.service.js";

export const slotHoldController = {
  sync: asyncHandler(async (req, res) => {
    const result = await slotHoldService.sync({
      courtId: req.params.courtId,
      sessionId: req.body.sessionId,
      userId: req.user?.id,
      slots: req.body.slots ?? []
    });
    sendSuccess(res, result);
  })
};
