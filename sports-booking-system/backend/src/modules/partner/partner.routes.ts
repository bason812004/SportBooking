import { Router } from "express";
import multer from "multer";
import { UserRole } from "@prisma/client";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { requireApprovedPartner } from "../../middlewares/partnerApproval.middleware.js";
import { requireRole } from "../../middlewares/role.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import {
  courtRegistrationSchema,
  courtUpdateSchema,
  courtWriteSchema,
  courtDepositSchema,
  courtStatusSchema,
  affectedBookingsQuerySchema,
  bookingRejectSchema,
  courtSurfaceStatusSchema,
  courtSurfaceUpdateSchema,
  courtSurfaceCreateSchema,
  courtSurfaceParamsSchema,
  courtBlockWriteSchema,
  courtBlockParamsSchema,
  courtBlockBulkWriteSchema,
  courtAvailabilityGridQuerySchema,
  bookingQuerySchema,
  calendarQuerySchema,
  imageSchema,
  imageOrderSchema,
  priceUpdateSchema,
  priceWriteSchema,
  profileUpdateSchema,
  recipientWriteSchema,
  recipientUpdateSchema,
  recipientParamsSchema,
  recipientStatusSchema,
  reviewParamsSchema,
  reviewQuerySchema,
  reviewReplySchema,
  timeChargePolicySchema
} from "./partner.validation.js";
import { partnerController } from "./partner.controller.js";
// Partners write posts with the same rules as users (see blogService).
import { blogCommentsToggleSchema, blogWriteSchema } from "../blogs/blog.validation.js";
import { courtImageController } from "../court-images/courtImage.controller.js";
import { imageCourtParams, imageRequestParams } from "../court-images/courtImage.validation.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024 } });
// Verification documents may be scanned PDFs, so they get more room than court photos.
const documentUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
export const partnerRoutes = Router();

partnerRoutes.use(authMiddleware, requireRole(UserRole.PARTNER));
partnerRoutes.get("/dashboard", partnerController.dashboard);
partnerRoutes.get("/profile", partnerController.profile);
partnerRoutes.put("/profile", validate(profileUpdateSchema), partnerController.updateProfile);
// Uploads only; the returned link is saved with the profile ("Lưu hồ sơ"), which sends it to admin review.
partnerRoutes.post("/profile/document", documentUpload.single("file"), partnerController.uploadProfileDocument);
partnerRoutes.get("/courts", partnerController.courts);
partnerRoutes.post("/courts", validate(courtWriteSchema), partnerController.createCourt);
partnerRoutes.post("/courts/register", validate(courtRegistrationSchema), partnerController.registerCourts);
partnerRoutes.get("/courts/:id", partnerController.courtDetail);
partnerRoutes.get("/courts/:id/time-charge-policy", partnerController.timeChargePolicy);
partnerRoutes.put("/courts/:id/time-charge-policy", validate(timeChargePolicySchema), partnerController.updateTimeChargePolicy);
partnerRoutes.put("/courts/:id/deposit", validate(courtDepositSchema), partnerController.updateCourtDeposit);
partnerRoutes.get("/courts/:id/surfaces", partnerController.courtSurfaces);
partnerRoutes.post("/courts/:id/surfaces", validate(courtSurfaceCreateSchema), partnerController.createCourtSurface);
partnerRoutes.delete("/courts/:id/surfaces/:surfaceId", validate(courtSurfaceParamsSchema), partnerController.deleteCourtSurface);
partnerRoutes.put("/courts/:id/surfaces/:surfaceId/status", validate(courtSurfaceStatusSchema), partnerController.updateCourtSurfaceStatus);
partnerRoutes.put("/courts/:id/surfaces/:surfaceId", validate(courtSurfaceUpdateSchema), partnerController.updateCourtSurface);
partnerRoutes.put("/courts/:id", validate(courtUpdateSchema), partnerController.updateCourt);
partnerRoutes.delete("/courts/:id", requireApprovedPartner, partnerController.deactivateCourt);
partnerRoutes.put("/courts/:id/status", requireApprovedPartner, validate(courtStatusSchema), partnerController.updateCourtStatus);
partnerRoutes.get("/courts/:id/affected-bookings", validate(affectedBookingsQuerySchema), partnerController.affectedBookings);
partnerRoutes.get("/courts/:id/availability-grid", validate(courtAvailabilityGridQuerySchema), partnerController.courtAvailabilityGrid);
partnerRoutes.get("/courts/:id/blocks", partnerController.courtBlocks);
partnerRoutes.post("/courts/:id/blocks", requireApprovedPartner, validate(courtBlockWriteSchema), partnerController.createCourtBlock);
partnerRoutes.post("/courts/:id/blocks/bulk", requireApprovedPartner, validate(courtBlockBulkWriteSchema), partnerController.createCourtBlockBulk);
partnerRoutes.delete("/courts/:id/blocks/:blockId", requireApprovedPartner, validate(courtBlockParamsSchema), partnerController.cancelCourtBlock);
partnerRoutes.post("/courts/:id/images", upload.single("image"), validate(imageSchema), partnerController.addImage);
partnerRoutes.get("/courts/:id/image-requests", validate(imageCourtParams), courtImageController.partnerList);
partnerRoutes.post("/image-requests/:id/cancel", validate(imageRequestParams), courtImageController.cancel);
partnerRoutes.delete("/images/:imageId", partnerController.deleteImage);
partnerRoutes.put("/courts/:id/images/order", validate(imageOrderSchema), partnerController.reorderImages);
partnerRoutes.post("/courts/:id/prices", validate(priceWriteSchema), partnerController.addPrice);
partnerRoutes.put("/prices/:priceId", validate(priceUpdateSchema), partnerController.updatePrice);
partnerRoutes.delete("/prices/:priceId", partnerController.deletePrice);
partnerRoutes.get("/bookings", requireApprovedPartner, validate(bookingQuerySchema), partnerController.bookings);
partnerRoutes.get("/bookings/overdue", requireApprovedPartner, partnerController.overdueBookings);
partnerRoutes.put("/bookings/:id/confirm", requireApprovedPartner, partnerController.confirm);
partnerRoutes.put("/bookings/:id/reject", requireApprovedPartner, validate(bookingRejectSchema), partnerController.reject);
partnerRoutes.put("/bookings/:id/complete", requireApprovedPartner, partnerController.complete);
partnerRoutes.put("/bookings/:id/no-show", requireApprovedPartner, partnerController.noShow);
partnerRoutes.get("/statistics/revenue", requireApprovedPartner, partnerController.revenue);
partnerRoutes.get("/calendar", requireApprovedPartner, validate(calendarQuerySchema), partnerController.calendar);
partnerRoutes.get("/reviews", requireApprovedPartner, validate(reviewQuerySchema), partnerController.reviews);
partnerRoutes.put("/reviews/:id/reply", requireApprovedPartner, validate(reviewReplySchema), partnerController.replyReview);
partnerRoutes.delete("/reviews/:id/reply", requireApprovedPartner, validate(reviewParamsSchema), partnerController.deleteReviewReply);
partnerRoutes.get("/blogs", requireApprovedPartner, partnerController.blogs);
partnerRoutes.post("/blogs", requireApprovedPartner, validate(blogWriteSchema), partnerController.createBlog);
partnerRoutes.get("/blogs/:id", requireApprovedPartner, partnerController.blogDetail);
partnerRoutes.put("/blogs/:id", requireApprovedPartner, validate(blogWriteSchema), partnerController.updateBlog);
partnerRoutes.patch("/blogs/:id/comments", requireApprovedPartner, validate(blogCommentsToggleSchema), partnerController.updateBlogComments);
partnerRoutes.put("/blogs/:id/submit", requireApprovedPartner, partnerController.submitBlog);
partnerRoutes.delete("/blogs/:id", requireApprovedPartner, partnerController.deleteBlog);

partnerRoutes.get("/recipients", requireApprovedPartner, partnerController.listRecipients);
partnerRoutes.post("/recipients", requireApprovedPartner, validate(recipientWriteSchema), partnerController.createRecipient);
partnerRoutes.put("/recipients/:id", requireApprovedPartner, validate(recipientUpdateSchema), partnerController.updateRecipient);
partnerRoutes.put("/recipients/:id/status", requireApprovedPartner, validate(recipientStatusSchema), partnerController.setRecipientStatus);
partnerRoutes.delete("/recipients/:id", requireApprovedPartner, validate(recipientParamsSchema), partnerController.deleteRecipient);
