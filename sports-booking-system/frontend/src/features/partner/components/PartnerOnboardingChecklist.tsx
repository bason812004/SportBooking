import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle, Clock3, XCircle, type LucideIcon } from "lucide-react";
import { partnerApi } from "../api/partnerApi";
import type { Court, PartnerProfile } from "../../../types/api";

type StepState = "done" | "todo" | "waiting" | "rejected";

type OnboardingStep = {
  key: string;
  title: string;
  detail: string;
  state: StepState;
  /** "Bắt buộc": the admin cannot approve without it. "Nên có": the admin weighs it, payouts need the bank account. */
  need?: "required" | "recommended";
  action?: { to: string; label: string };
};

const present = (value?: string | null) => Boolean(value?.trim());

/** From a new partner account to courts customers can book: steps 1–3 are the partner's, 4–5 wait on the admin. */
export function onboardingSteps(profile: PartnerProfile, courts: Court[]): OnboardingStep[] {
  const missing = [
    !present(profile.taxCode) && "mã số thuế",
    !present(profile.verificationDocumentUrl) && "giấy tờ xác minh",
    !(present(profile.bankName) && present(profile.bankAccountNumber) && present(profile.bankAccountHolder)) && "tài khoản ngân hàng"
  ].filter(Boolean) as string[];
  const approvedCourts = courts.filter((court) => court.approvalStatus === "APPROVED").length;
  const allCourtsRejected = courts.length > 0 && courts.every((court) => court.approvalStatus === "REJECTED");
  const partnerStatus = profile.approvalStatus;

  return [
    {
      key: "account",
      title: "Tạo tài khoản, xác minh email",
      detail: "Đã xong: tài khoản được tạo khi bạn nhập mã OTP gửi về email.",
      state: "done"
    },
    {
      key: "venue",
      title: "Đăng ký cụm sân đầu tiên",
      need: "required",
      state: courts.length ? "done" : "todo",
      detail: courts.length
        ? `Đã gửi ${courts.length} cụm sân.`
        : "Admin chỉ duyệt hồ sơ khi bạn đã gửi ít nhất một cụm sân: địa chỉ, môn, sân con và bảng giá.",
      action: courts.length ? undefined : { to: "/partner/courts/create", label: "Đăng ký cụm sân" }
    },
    {
      key: "profile",
      title: "Bổ sung hồ sơ",
      need: "recommended",
      state: missing.length ? "todo" : "done",
      detail: missing.length
        ? `Còn thiếu ${missing.join(", ")}. Admin xem các mục này khi duyệt; rút tiền cần tài khoản ngân hàng.`
        : "Đã có mã số thuế, giấy tờ xác minh và tài khoản ngân hàng.",
      action: missing.length ? { to: "/partner/settings", label: "Cập nhật hồ sơ" } : undefined
    },
    {
      key: "partner-approval",
      title: "Admin duyệt hồ sơ đối tác",
      state: partnerStatus === "APPROVED" ? "done" : partnerStatus === "REJECTED" ? "rejected" : courts.length ? "waiting" : "todo",
      detail:
        partnerStatus === "APPROVED"
          ? "Hồ sơ đã được duyệt."
          : partnerStatus === "REJECTED"
            ? `Hồ sơ bị từ chối${profile.latestReview?.reason ? `: ${profile.latestReview.reason}` : "."} Cập nhật hồ sơ hoặc liên hệ quản trị viên.`
            : courts.length
              ? "Đang chờ admin xem xét hồ sơ cùng cụm sân bạn đã gửi."
              : "Bắt đầu khi bạn đã gửi cụm sân đầu tiên.",
      action: partnerStatus === "REJECTED" ? { to: "/partner/settings", label: "Xem hồ sơ" } : undefined
    },
    {
      key: "court-approval",
      title: "Admin duyệt cụm sân",
      state: approvedCourts ? "done" : allCourtsRejected ? "rejected" : partnerStatus === "APPROVED" && courts.length ? "waiting" : "todo",
      detail: approvedCourts
        ? `${approvedCourts} cụm sân đã được duyệt, khách tìm và đặt được.`
        : allCourtsRejected
          ? "Cụm sân bị từ chối: xem lý do trên thẻ sân, sửa lại để gửi duyệt lại."
          : partnerStatus === "APPROVED" && courts.length
            ? "Admin đang duyệt cụm sân; sân được duyệt sẽ hiện cho khách tìm và đặt."
            : "Sau khi hồ sơ đối tác được duyệt."
    }
  ];
}

/** Onboarding is over once the partner is approved and at least one court is open to customers. */
export function onboardingComplete(profile: PartnerProfile, courts: Court[]) {
  return profile.approvalStatus === "APPROVED" && courts.some((court) => court.approvalStatus === "APPROVED");
}

const stateStyles: Record<StepState, { icon: LucideIcon; iconClass: string; cardClass: string; label: string }> = {
  done: { icon: CheckCircle2, iconClass: "text-emerald-600", cardClass: "border-emerald-200 bg-emerald-50/60", label: "Đã xong" },
  todo: { icon: Circle, iconClass: "text-slate-400", cardClass: "border-line bg-white", label: "Cần làm" },
  waiting: { icon: Clock3, iconClass: "text-amber-600", cardClass: "border-amber-200 bg-amber-50/60", label: "Đang chờ" },
  rejected: { icon: XCircle, iconClass: "text-rose-600", cardClass: "border-rose-200 bg-rose-50/60", label: "Bị từ chối" }
};

/**
 * The steps a new partner still has to go through. Hidden once onboarding is over, unless `always` (the first-venue
 * page shows it even then). `hideAction` drops the link to the page the partner is already on.
 */
export function PartnerOnboardingChecklist({ always = false, hideAction }: { always?: boolean; hideAction?: string }) {
  const profile = useQuery({ queryKey: ["partner-profile"], queryFn: partnerApi.profile });
  const courts = useQuery({ queryKey: ["partner-courts"], queryFn: partnerApi.courts });
  if (!profile.data || !courts.data) return null;
  if (!always && onboardingComplete(profile.data, courts.data)) return null;

  const steps = onboardingSteps(profile.data, courts.data);
  const done = steps.filter((step) => step.state === "done").length;

  return (
    <section className="rounded-2xl border border-line bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">Các bước để bắt đầu nhận khách</h2>
        <span className="text-sm font-semibold text-slate-500">{done}/{steps.length} bước đã xong</span>
      </div>
      <ol className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {steps.map((step, index) => {
          const style = stateStyles[step.state];
          const Icon = style.icon;
          return (
            <li key={step.key} className={`flex flex-col rounded-xl border p-3 ${style.cardClass}`}>
              <div className="flex items-start gap-2">
                <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconClass}`} aria-label={style.label} />
                <div className="min-w-0">
                  <p className="text-sm font-bold leading-snug text-slate-900">{index + 1}. {step.title}</p>
                  {step.need && (
                    <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${step.need === "required" ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600"}`}>
                      {step.need === "required" ? "Bắt buộc" : "Nên có"}
                    </span>
                  )}
                </div>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{step.detail}</p>
              {step.action && step.action.to !== hideAction && (
                <Link to={step.action.to} className="mt-auto pt-2 text-xs font-bold text-emerald-700 hover:underline">
                  {step.action.label} →
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
