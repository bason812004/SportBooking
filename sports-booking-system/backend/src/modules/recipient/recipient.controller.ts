import { BookingStatus } from "@prisma/client";
import { asyncHandler } from "../../shared/utils/asyncHandler.js";
import { sendSuccess } from "../../shared/utils/response.js";
import { vietnamNow } from "../../shared/utils/time.js";
import { recipientService } from "./recipient.service.js";

export const recipientController = {
  dashboard: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.dashboard(req.user!.id))),
  bookings: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.bookings(req.user!.id, req.query))),
  overdueBookings: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.overdueBookings(req.user!.id))),
  confirm: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.updateBookingStatus(req.user!.id, req.params.id, BookingStatus.CONFIRMED))),
  reject: asyncHandler(async (req, res) =>
    sendSuccess(res, await recipientService.updateBookingStatus(req.user!.id, req.params.id, BookingStatus.CANCELLED, req.body?.reason))
  ),
  complete: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.updateBookingStatus(req.user!.id, req.params.id, BookingStatus.COMPLETED))),
  noShow: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.updateBookingStatus(req.user!.id, req.params.id, BookingStatus.NO_SHOW))),
  calendar: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.calendar(req.user!.id, req.query as any))),
  courtSurfaces: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.courtSurfaces(req.user!.id))),
  surfaceAffectedBookings: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.surfaceAffectedBookings(req.user!.id, req.params.id))),
  updateCourtSurfaceStatus: asyncHandler(async (req, res) =>
    sendSuccess(res, await recipientService.updateCourtSurfaceStatus(req.user!.id, req.params.id, req.body.status))
  ),
  courtDayAvailability: asyncHandler(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    sendSuccess(res, await recipientService.courtDayAvailability(req.user!.id, (req.query.date as string | undefined) ?? vietnamNow().date));
  }),
  courtDayHolds: asyncHandler(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    sendSuccess(res, await recipientService.courtDayHolds(req.user!.id, (req.query.date as string | undefined) ?? vietnamNow().date));
  }),
  surfaceAvailability: asyncHandler(async (req, res) =>
    sendSuccess(
      res,
      await recipientService.surfaceAvailability(
        req.user!.id,
        req.params.id,
        (req.query.date as string | undefined) ?? vietnamNow().date
      )
    )
  ),
  lockSurfaceSlot: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.lockSurfaceSlot(req.user!.id, req.params.id, req.body), 201)),
  unlockSurfaceSlot: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.unlockSurfaceSlot(req.user!.id, req.params.id))),
  operations: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.operations(req.user!.id, req.query as any))),
  extendBooking: asyncHandler(async (req, res) =>
    sendSuccess(res, await recipientService.extendBooking(req.user!.id, req.params.id, req.body.minutes, req.body.targetSurfaceId))
  ),
  timeChargeQuote: asyncHandler(async (req, res) =>
    sendSuccess(res, await recipientService.timeChargeQuote(req.user!.id, req.params.id, req.query.extendMinutes as unknown as number[]))
  ),
  extendOptions: asyncHandler(async (req, res) =>
    sendSuccess(res, await recipientService.getAvailableSurfacesForExtension(req.user!.id, req.params.id, Number(req.query.minutes)))
  ),
  lookupCustomers: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.lookupCustomersByPhone(req.user!.id, req.query.phone as string))),
  customerHistory: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.customerBookingHistory(req.user!.id, req.params.id))),
  quoteWalkIn: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.quoteWalkIn(req.user!.id, req.body))),
  createWalkInBooking: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.createWalkInBooking(req.user!.id, req.body), 201)),
  createWalkInBookingOrder: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.createWalkInBookingOrder(req.user!.id, req.body), 201)),
  createRecurringWalkInBooking: asyncHandler(async (req, res) =>
    sendSuccess(res, await recipientService.createRecurringWalkInBooking(req.user!.id, req.body), 201)
  ),
  checkInBooking: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.checkInBooking(req.user!.id, req.params.id))),
  earlyCheckOutBooking: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.earlyCheckOutBooking(req.user!.id, req.params.id))),
  paymentStatus: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.paymentStatus(req.user!.id, req.params.id))),
  confirmWalkInPayment: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.confirmWalkInPayment(req.user!.id, req.params.id))),
  syncWalkInPayment: asyncHandler(async (req, res) => sendSuccess(res, await recipientService.syncWalkInPayment(req.user!.id, req.params.id)))
};
