import { NotFoundError, ValidationError } from "../../shared/errors/AppError.js";
import { cloudinaryService } from "../../shared/services/cloudinary.service.js";
import { invalidateCourtsCache } from "../courts/court.service.js";
import { liveSyncService } from "../live-sync/liveSync.service.js";
import { courtImageRepository } from "./courtImage.repository.js";

export const courtImageService = {
  async listForPartner(userId: string, courtId: string) {
    if (!await courtImageRepository.ownedCourt(courtId, userId)) throw new NotFoundError("Không tìm thấy sân của bạn");
    return courtImageRepository.list(courtId);
  },
  listPending() { return courtImageRepository.list(); },
  async submit(userId: string, courtId: string, input: { imageUrl?: string; sortOrder?: number; replaceImageId?: string }, file?: Express.Multer.File) {
    if (!await courtImageRepository.ownedCourt(courtId, userId)) throw new NotFoundError("Không tìm thấy sân của bạn");
    const uploaded = file ? await cloudinaryService.uploadCourtImage(file, courtId) : null;
    const imageUrl = uploaded?.imageUrl ?? input.imageUrl;
    if (!imageUrl) throw new ValidationError("Cần chọn ảnh để gửi duyệt");
    try {
      const submitted = await courtImageRepository.submit({ ...input, courtId, imageUrl, publicId: uploaded?.publicId });
      await liveSyncService.bump(["courts"], { entityId: courtId, action: "COURT_IMAGE_SUBMITTED" });
      return submitted;
    } catch (error) {
      if (uploaded?.publicId) await cloudinaryService.deleteImage(uploaded.publicId).catch(() => undefined);
      throw error;
    }
  },
  async cancel(userId: string, id: string) {
    const cancelled = await courtImageRepository.cancel(id, userId);
    await liveSyncService.bump(["courts"], { entityId: id, action: "COURT_IMAGE_CANCELLED" });
    return cancelled;
  },
  async review(userId: string, id: string, decision: "APPROVED" | "REJECTED", reason?: string) {
    const result = await courtImageRepository.review(id, userId, decision, reason);
    invalidateCourtsCache();
    await liveSyncService.bump(["courts", "notifications"], { entityId: id, action: `COURT_IMAGE_${decision}` });
    return result;
  }
};
