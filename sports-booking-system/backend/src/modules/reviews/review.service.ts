import { prisma } from "../../config/db.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors/AppError.js";
import { courtRepository } from "../courts/court.repository.js";
import { invalidateCourtsCache } from "../courts/court.service.js";
import { liveSyncService } from "../live-sync/liveSync.service.js";
import { notificationService } from "../notifications/notification.service.js";
import { realtimeEvents } from "../realtime/realtime.events.js";
import { realtimeService } from "../realtime/realtime.service.js";
import { reviewRepository } from "./review.repository.js";

type CreateReviewBody = {
  courtId: string;
  bookingId?: string | null;
  rating: number;
  comment?: string | null;
};

async function customerContact(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { fullName: true } });
  return user?.fullName ?? "Khach hang";
}

const ALREADY_REVIEWED = "Bạn đã đánh giá sân này rồi. Bạn có thể chỉnh sửa đánh giá của mình bên dưới";

/**
 * Google Maps-style review target:
 * - If a specific bookingId is passed, it must be the customer's completed, unreviewed booking at that court.
 * - Otherwise, if the customer has an unreviewed completed booking, attach it automatically (verified review).
 * - If not, allow a direct review without a booking (bookingId = null), capped at one review per user per court
 *   unless they later complete another booking.
 */
async function resolveReviewTarget(userId: string, courtId: string, bookingId?: string | null) {
  if (bookingId) {
    const booking = await reviewRepository.reviewableBooking(userId, courtId, bookingId);
    if (!booking) {
      return {
        canReview: false as const,
        booking: null,
        existingReviewId: null,
        reason: "Chỉ gắn được đơn đã hoàn thành của bạn tại sân này, mỗi đơn một lần",
        conflict: false
      };
    }
    return { canReview: true as const, booking, existingReviewId: null, reason: null, conflict: false };
  }

  const booking = await reviewRepository.reviewableBooking(userId, courtId);
  if (booking) {
    return { canReview: true as const, booking, existingReviewId: null, reason: null, conflict: false };
  }

  const existing = await reviewRepository.latestByUserCourt(userId, courtId);
  if (existing.length > 0) {
    return {
      canReview: false as const,
      booking: null,
      existingReviewId: existing[0].id,
      reason: ALREADY_REVIEWED,
      conflict: true
    };
  }

  return { canReview: true as const, booking: null, existingReviewId: null, reason: null, conflict: false };
}

export const reviewService = {
  listByCourt(courtId: string) {
    return reviewRepository.byCourt(courtId);
  },

  /** Any signed-in customer may review a public court directly (like Google Maps), without needing a prior booking. */
  async eligibility(userId: string, role: string, courtId: string) {
    if (role !== "USER") {
      return { canReview: false, reason: "Chỉ tài khoản khách hàng mới có thể gửi đánh giá sân", booking: null, existingReviewId: null };
    }
    const target = await resolveReviewTarget(userId, courtId);
    return {
      canReview: target.canReview,
      reason: target.reason,
      booking: target.booking ?? undefined,
      existingReviewId: target.existingReviewId
    };
  },

  async create(userId: string, input: CreateReviewBody) {
    const court = await courtRepository.findPublicById(input.courtId);
    if (!court) throw new NotFoundError("Không tìm thấy sân hoặc sân chưa được duyệt");

    const target = await resolveReviewTarget(userId, input.courtId, input.bookingId);
    if (!target.canReview) {
      if (target.conflict) throw new ConflictError(target.reason ?? ALREADY_REVIEWED, "REVIEW_EXISTS");
      throw new ValidationError(target.reason ?? "Không thể gửi đánh giá cho sân này");
    }

    let created;
    try {
      [created] = await reviewRepository.create({
        userId,
        courtId: input.courtId,
        bookingId: target.booking?.id ?? null,
        rating: input.rating,
        comment: input.comment || null
      });
    } catch (error) {
      // The same booking reviewed twice at once: the second insert hits the unique booking_id.
      const failure = error as { code?: string; meta?: { code?: string }; message?: string };
      if (failure?.code === "P2002" || failure?.meta?.code === "23505" || /23505|unique constraint/i.test(failure?.message ?? "")) {
        throw new ConflictError("Lượt chơi này đã được đánh giá", "REVIEW_EXISTS");
      }
      throw error;
    }
    if (!created) throw new NotFoundError("Không thể tạo đánh giá");

    invalidateCourtsCache(input.courtId);
    const fullName = await customerContact(userId);
    const commentPreview = input.comment && input.comment.trim() ? `: "${input.comment.trim().slice(0, 100)}"` : ".";
    try {
      await notificationService.notifyCourtStaff(input.courtId, {
        title: `Đánh giá mới - ${court.name}`,
        content: `${fullName} đánh giá ${input.rating} sao${commentPreview}`,
        type: "REVIEW_CREATED",
        metadata: { reviewId: created.id, courtId: input.courtId, rating: input.rating }
      });
    } catch (error) {
      console.error("[Review] Court staff notification failed:", error);
    }

    realtimeService.toCourt(input.courtId, realtimeEvents.reviewCreated, { courtId: input.courtId, reviewId: created.id, rating: input.rating });
    realtimeService.toPublic(realtimeEvents.reviewCreated, { courtId: input.courtId, reviewId: created.id, rating: input.rating });
    await liveSyncService.bump(["reviews", "courts", "notifications"], { entityId: input.courtId, action: "REVIEW_CREATED" });
    return created;
  },

  /** Only the author edits a review; an edit never undoes an admin's decision to hide it. */
  async update(id: string, userId: string, input: { rating: number; comment?: string | null }) {
    const [review] = await reviewRepository.findById(id);
    if (!review) throw new NotFoundError("Không tìm thấy đánh giá");
    if (review.user.id !== userId) throw new ForbiddenError("Bạn không có quyền chỉnh sửa đánh giá này");

    const [updated] = await reviewRepository.update(id, input);
    if (!updated) throw new NotFoundError("Không thể cập nhật đánh giá");
    invalidateCourtsCache(review.courtId);
    realtimeService.toCourt(review.courtId, realtimeEvents.reviewCreated, { courtId: review.courtId, reviewId: id });
    await liveSyncService.bump(["reviews", "courts"], { entityId: review.courtId, action: "REVIEW_UPDATED" });
    return updated;
  },

  /** Only the author deletes their review here; admins remove reviews from the moderation page, with a reason. */
  async delete(id: string, userId: string) {
    const [review] = await reviewRepository.findById(id);
    if (!review) throw new NotFoundError("Không tìm thấy đánh giá");
    if (review.user.id !== userId) throw new ForbiddenError("Bạn không có quyền xóa đánh giá này");

    await reviewRepository.delete(id);
    invalidateCourtsCache(review.courtId);
    realtimeService.toCourt(review.courtId, realtimeEvents.reviewCreated, { courtId: review.courtId, reviewId: id, deleted: true });
    await liveSyncService.bump(["reviews", "courts"], { entityId: review.courtId, action: "REVIEW_DELETED" });
    return { deleted: true };
  }
};
