/**
 * Trust signals shown to an admin reviewing a pending court. Only blockers stop approval (enforced again
 * in adminRepository.approvePendingCourt); the other checks are hints for the admin to weigh.
 */
export type CourtReviewInput = {
  courtStatus: string;
  partnerStatus: string;
  publishedImages: number;
  pendingImages: number;
  duplicateAddressCourts: number;
  partnerRejectedCourts: number;
  accountCreatedAt: Date;
  emailVerified: boolean;
  phone?: string | null;
  taxCode?: string | null;
  verificationDocumentUrl?: string | null;
  bankAccountHolder?: string | null;
  now?: Date;
};

export type CourtReviewCheck = {
  key: string;
  status: "ok" | "warning" | "missing";
  label: string;
};

export const NEW_ACCOUNT_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** How long after approving a court an admin may take the approval back; later, the court is locked instead. */
export const APPROVAL_REVOKE_HOURS = 24;

/** moderation_history actions that decide a court; other entries (such as update requests) are not decisions. */
export const COURT_DECISION_ACTIONS = ["APPROVED", "REJECTED", "APPROVAL_REVOKED"];

/**
 * Until when the approval of a court can be revoked: only while the court is approved and its latest decision is
 * that approval, within APPROVAL_REVOKE_HOURS of it. Courts approved before decisions were recorded cannot be.
 */
export function approvalRevocableUntil(
  courtStatus: string,
  latestDecision: { action: string; createdAt: Date | string } | null | undefined,
  now = new Date()
) {
  if (courtStatus !== "APPROVED" || latestDecision?.action !== "APPROVED") return null;
  const until = new Date(new Date(latestDecision.createdAt).getTime() + APPROVAL_REVOKE_HOURS * 60 * 60 * 1000);
  return until > now ? until : null;
}

const present = (value?: string | null) => Boolean(value?.trim());
const info = (key: string, ok: boolean, okLabel: string, missingLabel: string): CourtReviewCheck =>
  ({ key, status: ok ? "ok" : "missing", label: ok ? okLabel : missingLabel });
const warn = (key: string, ok: boolean, okLabel: string, warningLabel: string): CourtReviewCheck =>
  ({ key, status: ok ? "ok" : "warning", label: ok ? okLabel : warningLabel });

export type PartnerProfileCheckInput = Pick<CourtReviewInput, "emailVerified" | "phone" | "taxCode" | "verificationDocumentUrl" | "bankAccountHolder">;

/** What the partner has on file, shown when reviewing the partner itself and each of its courts. Hints only. */
export function partnerProfileChecks(input: PartnerProfileCheckInput): CourtReviewCheck[] {
  return [
    info("email_verified", input.emailVerified, "Email đã xác minh", "Email chưa xác minh"),
    info("phone", present(input.phone), "Có số điện thoại liên hệ", "Chưa có số điện thoại"),
    info("tax_code", present(input.taxCode), "Có mã số thuế", "Chưa khai mã số thuế"),
    info("verification_document", present(input.verificationDocumentUrl), "Có giấy tờ xác minh", "Chưa có giấy tờ xác minh"),
    info("bank_account", present(input.bankAccountHolder), "Có chủ tài khoản ngân hàng", "Chưa khai tài khoản ngân hàng")
  ];
}

/**
 * What stops an admin approving a pending partner: a partner is a business with a venue, so its first venue must be in
 * (enforced again in adminRepository.decidePendingPartner). Rejecting needs nothing.
 */
export function partnerApprovalBlockers(input: { courtCount: number }) {
  return input.courtCount > 0 ? [] : ["Đối tác chưa gửi cụm sân nào. Chỉ duyệt hồ sơ khi đối tác đã đăng ký ít nhất một cụm sân."];
}

export function courtReviewChecks(input: CourtReviewInput) {
  const blockers: string[] = [];
  if (input.courtStatus !== "PENDING") blockers.push("Sân không còn ở trạng thái chờ duyệt");
  if (input.partnerStatus !== "APPROVED") {
    blockers.push(input.partnerStatus === "REJECTED" ? "Hồ sơ đối tác đã bị từ chối" : "Đối tác chưa được duyệt hồ sơ");
  }

  const totalImages = input.publishedImages + input.pendingImages;
  const accountDays = Math.max(0, Math.floor(((input.now ?? new Date()).getTime() - input.accountCreatedAt.getTime()) / DAY_MS));

  const checks: CourtReviewCheck[] = [
    info(
      "partner_approved",
      input.partnerStatus === "APPROVED",
      "Đối tác đã được duyệt hồ sơ",
      input.partnerStatus === "REJECTED" ? "Hồ sơ đối tác đã bị từ chối" : "Đối tác chưa được duyệt hồ sơ"
    ),
    // Photos still pending are approved with the court (adminService.approveCourt), so they are no warning.
    warn("images", totalImages > 0, `Có ${totalImages} ảnh sân`, "Sân chưa có ảnh nào"),
    warn(
      "duplicate_address",
      input.duplicateAddressCourts === 0,
      "Không trùng địa chỉ với đối tác khác",
      `Địa chỉ trùng với ${input.duplicateAddressCourts} sân của đối tác khác`
    ),
    warn(
      "rejected_history",
      input.partnerRejectedCourts === 0,
      "Đối tác chưa từng bị từ chối sân",
      `Đối tác từng bị từ chối ${input.partnerRejectedCourts} sân`
    ),
    warn(
      "account_age",
      accountDays >= NEW_ACCOUNT_DAYS,
      `Tài khoản đã tạo ${accountDays} ngày`,
      accountDays === 0 ? "Tài khoản mới tạo hôm nay" : `Tài khoản mới tạo ${accountDays} ngày`
    ),
    ...partnerProfileChecks(input)
  ];

  return { canApprove: blockers.length === 0, blockers, checks };
}
