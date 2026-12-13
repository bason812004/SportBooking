import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors/AppError.js";
import { isTournamentRegistrationAllowed } from "../../shared/utils/businessRules.js";
import { uniqueSlug } from "../../shared/utils/slug.js";
import { trackEvent } from "../analytics/analytics.service.js";
import { liveSyncService } from "../live-sync/liveSync.service.js";
import { notificationService } from "../notifications/notification.service.js";
import { tournamentRepository } from "./tournament.repository.js";

const REGISTRATION_REFUSALS: Record<string, string> = {
  NOT_OPEN: "Giải đấu chưa mở đăng ký",
  DEADLINE_PASSED: "Đã hết hạn đăng ký",
  FULL: "Giải đấu đã đủ số người tham gia"
};

/** Cancelled or completed: nothing left to edit or cancel. */
const FINISHED = ["CANCELLED", "COMPLETED"];

type Schedule = { startDate: Date; endDate: Date; registrationDeadline: Date };

function assertSchedule(schedule: Schedule) {
  if (schedule.endDate < schedule.startDate) throw new ValidationError("Ngày kết thúc phải sau ngày bắt đầu");
  if (schedule.registrationDeadline > schedule.startDate) throw new ValidationError("Hạn đăng ký phải trước khi giải bắt đầu");
}

/** A tournament whose end has passed is shown as completed, whatever status it was left in. */
function shownStatus(tournament: { status: string; endDate: Date }) {
  return !FINISHED.includes(tournament.status) && tournament.status !== "REJECTED" && tournament.endDate < new Date()
    ? "COMPLETED"
    : tournament.status;
}

async function partnerProfile(userId: string) {
  const profile = await tournamentRepository.partnerProfile(userId);
  if (!profile) throw new ForbiddenError("Tài khoản đối tác chưa có hồ sơ");
  return profile;
}

async function partnerTournament(userId: string, id: string) {
  const profile = await partnerProfile(userId);
  const tournament = await tournamentRepository.findPartnerTournament(id, profile.id);
  if (!tournament) throw new NotFoundError("Không tìm thấy giải đấu của bạn");
  return { profile, tournament };
}

async function notify(userId: string, title: string, content: string, type: string, tournamentId: string) {
  try {
    await notificationService.create({ userId, title, content, type, metadata: { tournamentId } });
  } catch (error) {
    // The decision is saved; a failed notice only logs.
    console.error("[Tournament] Notification failed:", error);
  }
}

export const tournamentService = {
  list() {
    return tournamentRepository.listPublic();
  },

  async detail(slug: string) {
    const [tournament] = await tournamentRepository.findPublicBySlug(slug);
    if (!tournament) throw new NotFoundError("Không tìm thấy giải đấu");
    return tournament;
  },

  async register(userId: string, id: string, input: { teamName?: string; contactPhone: string; note?: string }) {
    const tournament = await tournamentRepository.findPublicById(id);
    if (!tournament) throw new NotFoundError("Không tìm thấy giải đấu");
    const existing = await tournamentRepository.registration(id, userId);
    const allowed = isTournamentRegistrationAllowed({
      status: tournament.status,
      registrationDeadline: tournament.registrationDeadline,
      currentParticipants: tournament.currentParticipants,
      maxParticipants: tournament.maxParticipants,
      alreadyRegistered: Boolean(existing)
    });
    if (!allowed.allowed) {
      if (allowed.reason === "ALREADY_REGISTERED") throw new ConflictError("Bạn đã đăng ký giải đấu này", "TOURNAMENT_ALREADY_REGISTERED");
      throw new ValidationError((allowed.reason && REGISTRATION_REFUSALS[allowed.reason]) || "Không thể đăng ký giải đấu này");
    }
    // Checked again where the place is taken: someone else may have taken the last one meanwhile.
    const registration = await tournamentRepository.register({ tournamentId: id, userId, ...input });
    if (!registration) throw new ConflictError("Giải đấu vừa đủ người hoặc đã hết hạn đăng ký", "TOURNAMENT_FULL");
    await trackEvent({ userId, partnerId: tournament.partnerId, eventType: "TOURNAMENT_REGISTERED", entityType: "TOURNAMENT", entityId: id });
    await liveSyncService.bump(["tournaments"], { entityId: id, action: "TOURNAMENT_REGISTERED" });
    return registration;
  },

  async listPartner(userId: string) {
    const profile = await partnerProfile(userId);
    const tournaments = await tournamentRepository.listPartner(profile.id);
    return tournaments.map(({ court, ...rest }) => ({ ...rest, status: shownStatus(rest), entryFee: Number(rest.entryFee), courtName: court.name }));
  },

  /** Always sent to the admin for review. */
  async createPartner(userId: string, input: any) {
    const profile = await partnerProfile(userId);
    if (!(await tournamentRepository.partnerCourt(input.courtId, profile.id))) throw new ForbiddenError("Chỉ được tạo giải cho sân của bạn");
    const schedule = { startDate: new Date(input.startDate), endDate: new Date(input.endDate), registrationDeadline: new Date(input.registrationDeadline) };
    assertSchedule(schedule);
    if (schedule.registrationDeadline <= new Date()) throw new ValidationError("Hạn đăng ký phải sau thời điểm hiện tại");
    const tournament = await tournamentRepository.createPartner(profile.id, uniqueSlug(input.title), input);
    await trackEvent({ partnerId: profile.id, eventType: "TOURNAMENT_CREATED", entityType: "TOURNAMENT", entityId: tournament.id });
    // Admin review notification is queued by the database transaction.
    await liveSyncService.bump(["tournaments"], { entityId: tournament.id, action: "TOURNAMENT_CREATED" });
    return tournament;
  },

  async getPartner(userId: string, id: string) {
    const { tournament } = await partnerTournament(userId, id);
    return { ...tournament, status: shownStatus(tournament), entryFee: Number(tournament.entryFee) };
  },

  /**
   * The partner edits the content; the status stays the admin's, except that a rejected tournament saved again is
   * resubmitted (PENDING, which tells the admins). A cancelled or finished one can no longer change.
   */
  async updatePartner(userId: string, id: string, input: any) {
    const { profile, tournament } = await partnerTournament(userId, id);
    if (shownStatus(tournament) === "COMPLETED" || FINISHED.includes(tournament.status)) {
      throw new ConflictError("Giải đấu đã kết thúc hoặc đã huỷ nên không sửa được");
    }
    if (input.courtId && !(await tournamentRepository.partnerCourt(input.courtId, profile.id))) {
      throw new ForbiddenError("Chỉ được cập nhật giải cho sân của bạn");
    }
    assertSchedule({
      startDate: input.startDate ? new Date(input.startDate) : tournament.startDate,
      endDate: input.endDate ? new Date(input.endDate) : tournament.endDate,
      registrationDeadline: input.registrationDeadline ? new Date(input.registrationDeadline) : tournament.registrationDeadline
    });
    if (input.maxParticipants !== undefined && input.maxParticipants < tournament.currentParticipants) {
      throw new ValidationError(`Đã có ${tournament.currentParticipants} người đăng ký nên số người tối đa không được nhỏ hơn`);
    }
    const updated = await tournamentRepository.updatePartner(id, input, tournament.status === "REJECTED" ? "PENDING" : undefined);
    await liveSyncService.bump(["tournaments"], { entityId: id, action: "TOURNAMENT_UPDATED" });
    return { ...updated, status: shownStatus(updated), entryFee: Number(updated.entryFee) };
  },

  /** "Huỷ giải": the tournament stays on record as cancelled, and everyone still registered is told. */
  async cancelPartner(userId: string, id: string) {
    const { tournament } = await partnerTournament(userId, id);
    if (tournament.status === "CANCELLED") return { id, status: "CANCELLED" };
    if (shownStatus(tournament) === "COMPLETED") throw new ConflictError("Giải đấu đã kết thúc nên không huỷ được");
    const registrants = await tournamentRepository.cancelPartner(id);
    if (!registrants) throw new ConflictError("Giải đấu vừa thay đổi, hãy tải lại trang");
    for (const { userId: registrantId } of registrants) {
      await notify(
        registrantId,
        "Giải đấu đã bị huỷ",
        `Ban tổ chức đã huỷ giải "${tournament.title}". Đăng ký của bạn không còn hiệu lực.`,
        "TOURNAMENT_CANCELLED",
        id
      );
    }
    await liveSyncService.bump(registrants.length ? ["tournaments", "notifications"] : ["tournaments"], { entityId: id, action: "TOURNAMENT_CANCELLED" });
    return { id, status: "CANCELLED", notified: registrants.length };
  },

  async registrations(userId: string, id: string) {
    const { profile } = await partnerTournament(userId, id);
    return tournamentRepository.registrations(id, profile.id);
  },

  /** The organiser accepts or refuses a registration; the player is told, and the place count stays true. */
  async updateRegistration(userId: string, id: string, status: "APPROVED" | "REJECTED") {
    const profile = await partnerProfile(userId);
    const result = await tournamentRepository.decideRegistration(id, profile.id, status);
    if (!result) throw new NotFoundError("Không tìm thấy đăng ký");
    if (!result.taken) throw new ConflictError("Giải đấu đã đủ số người tham gia", "TOURNAMENT_FULL");
    if (result.status === "CANCELLED") throw new ConflictError("Đăng ký này đã bị huỷ");
    if (result.changed) {
      await notify(
        result.userId,
        status === "APPROVED" ? "Đăng ký giải đấu đã được chấp nhận" : "Đăng ký giải đấu bị từ chối",
        status === "APPROVED"
          ? `Ban tổ chức đã chấp nhận đăng ký của bạn cho giải "${result.title}".`
          : `Ban tổ chức đã từ chối đăng ký của bạn cho giải "${result.title}".`,
        status === "APPROVED" ? "TOURNAMENT_REGISTRATION_APPROVED" : "TOURNAMENT_REGISTRATION_REJECTED",
        result.tournamentId
      );
      await liveSyncService.bump(["tournaments", "notifications"], { entityId: result.tournamentId, action: `TOURNAMENT_REG_${status}` });
    }
    return { id, status: result.status };
  }
};
