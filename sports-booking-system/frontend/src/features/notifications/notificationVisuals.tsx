import { differenceInHours, differenceInMinutes, format, isToday, isYesterday } from "date-fns";
import {
  AlertTriangle,
  Bell,
  Building2,
  CalendarCheck,
  CalendarX,
  Check,
  Clock,
  CreditCard,
  FileText,
  Megaphone,
  MessageSquare,
  ShieldCheck,
  Star,
  Ticket,
  Trophy,
  Wallet,
  X,
  type LucideIcon
} from "lucide-react";
import type { Role } from "../../types/api";
import type { NotificationItem } from "./api/notificationApi";
import { campaignTypeLabel } from "./notificationTypes";

export type NotificationSubBadge = {
  icon: LucideIcon;
  bgClass: string;
  textClass: string;
};

export type NotificationVisual = {
  icon: LucideIcon;
  bgClass: string;
  textClass: string;
  label: string;
  pillClass: string;
  subBadge?: NotificationSubBadge;
};

const BADGE_SUCCESS: NotificationSubBadge = {
  icon: Check,
  bgClass: "bg-emerald-600",
  textClass: "text-white"
};

const BADGE_DANGER: NotificationSubBadge = {
  icon: X,
  bgClass: "bg-rose-600",
  textClass: "text-white"
};

const BADGE_WARNING: NotificationSubBadge = {
  icon: Clock,
  bgClass: "bg-amber-500",
  textClass: "text-white"
};

/** Maps every notification type into a clear icon, surface tint, and optional Facebook-style mini status badge. */
export function getNotificationVisual(type: string): NotificationVisual {
  const normalized = (type || "").toUpperCase();
  const campaignLabel = campaignTypeLabel(normalized);

  // Booking positive / schedule updates
  if (
    normalized === "BOOKING_CREATED" ||
    normalized === "BOOKING_CONFIRMED" ||
    normalized === "BOOKING_AUTO_FINISHED" ||
    normalized === "BOOKING_COURT_CHANGED" ||
    normalized === "BOOKING_ADMIN_UPDATED" ||
    normalized === "BOOKING_REMINDER"
  ) {
    return {
      icon: CalendarCheck,
      bgClass: "bg-emerald-100",
      textClass: "text-emerald-700",
      label: campaignLabel ?? "Đặt sân",
      pillClass: "bg-emerald-50 text-emerald-700",
      subBadge:
        normalized === "BOOKING_CONFIRMED" || normalized === "BOOKING_AUTO_FINISHED"
          ? BADGE_SUCCESS
          : normalized === "BOOKING_COURT_CHANGED" || normalized === "BOOKING_ADMIN_UPDATED"
            ? BADGE_WARNING
            : undefined
    };
  }

  // Booking negative / overdue / cancellation
  if (
    normalized === "BOOKING_CANCELLED" ||
    normalized === "BOOKING_OVERDUE" ||
    normalized === "BOOKING_NO_SHOW" ||
    normalized === "BOOKING_EXPIRED"
  ) {
    return {
      icon: CalendarX,
      bgClass: "bg-rose-100",
      textClass: "text-rose-600",
      label: campaignLabel ?? "Lịch đặt",
      pillClass: "bg-rose-50 text-rose-700",
      subBadge: normalized === "BOOKING_OVERDUE" ? BADGE_WARNING : BADGE_DANGER
    };
  }

  // Finance / Refunds / Withdrawals / Settlements
  if (
    normalized === "PAYMENT_LATE_REFUND" ||
    normalized === "REFUND_REQUIRED" ||
    normalized === "BOOKING_REFUNDED" ||
    normalized === "FINANCE" ||
    normalized === "BANK_ACCOUNT_CHANGED" ||
    normalized.startsWith("WITHDRAWAL_") ||
    normalized.startsWith("SETTLEMENT_") ||
    normalized.startsWith("PAYMENT_")
  ) {
    const isCard = normalized.startsWith("PAYMENT_") || normalized === "REFUND_REQUIRED" || normalized === "BOOKING_REFUNDED";
    const subBadge =
      normalized === "WITHDRAWAL_APPROVED" ||
      normalized === "WITHDRAWAL_PAID" ||
      normalized === "SETTLEMENT_COMPLETED" ||
      normalized === "BOOKING_REFUNDED"
        ? BADGE_SUCCESS
        : normalized === "WITHDRAWAL_REJECTED" || normalized === "WITHDRAWAL_FAILED" || normalized === "SETTLEMENT_CANCELLED"
          ? BADGE_DANGER
          : normalized === "REFUND_REQUIRED" || normalized === "PAYMENT_LATE_REFUND"
            ? BADGE_WARNING
            : undefined;
    return {
      icon: isCard ? CreditCard : Wallet,
      bgClass: "bg-amber-100",
      textClass: "text-amber-700",
      label: campaignLabel ?? "Tài chính",
      pillClass: "bg-amber-50 text-amber-800",
      subBadge
    };
  }

  // Court / Partner / Approval / Moderation
  if (
    normalized.startsWith("COURT_") ||
    normalized.startsWith("PARTNER_") ||
    normalized === "APPROVAL" ||
    normalized === "REJECTION"
  ) {
    const isPositive =
      normalized === "APPROVAL" ||
      normalized === "PARTNER_APPROVED" ||
      normalized === "COURT_APPROVED" ||
      normalized === "COURT_UNLOCKED";
    const isNegative =
      normalized === "REJECTION" ||
      normalized === "PARTNER_REJECTED" ||
      normalized === "COURT_REJECTED" ||
      normalized === "COURT_APPROVAL_REVOKED" ||
      normalized === "COURT_LOCKED";
    return {
      icon: normalized.startsWith("PARTNER_") || normalized === "APPROVAL" || normalized === "REJECTION" ? ShieldCheck : Building2,
      bgClass: "bg-sky-100",
      textClass: "text-sky-700",
      label: campaignLabel ?? (normalized.startsWith("COURT_") ? "Sân thể thao" : "Đối tác"),
      pillClass: "bg-sky-50 text-sky-700",
      subBadge: isPositive ? BADGE_SUCCESS : isNegative ? BADGE_DANGER : undefined
    };
  }

  // Reviews / Tournaments / Blogs / Community
  if (
    normalized.startsWith("REVIEW_") ||
    normalized.startsWith("TOURNAMENT_") ||
    normalized.startsWith("BLOG_") ||
    normalized.startsWith("TEAM_POST_")
  ) {
    const icon = normalized.startsWith("REVIEW_")
      ? Star
      : normalized.startsWith("TOURNAMENT_")
        ? Trophy
        : normalized.startsWith("BLOG_")
          ? FileText
          : MessageSquare;
    const label = normalized.startsWith("REVIEW_")
      ? "Đánh giá"
      : normalized.startsWith("TOURNAMENT_")
        ? "Giải đấu"
        : normalized.startsWith("BLOG_")
          ? "Bài viết"
          : "Cộng đồng";
    const isPositive =
      normalized === "TOURNAMENT_APPROVED" ||
      normalized === "TOURNAMENT_REGISTRATION_APPROVED" ||
      normalized === "BLOG_PUBLISHED" ||
      normalized === "REVIEW_RESTORED" ||
      normalized === "REVIEW_REPLIED";
    const isNegative =
      normalized === "TOURNAMENT_REJECTED" ||
      normalized === "TOURNAMENT_CANCELLED" ||
      normalized === "TOURNAMENT_REGISTRATION_REJECTED" ||
      normalized === "BLOG_REJECTED" ||
      normalized === "BLOG_HIDDEN" ||
      normalized === "BLOG_COMMENT_REMOVED" ||
      normalized === "REVIEW_HIDDEN" ||
      normalized === "REVIEW_DELETED" ||
      normalized === "REVIEW_REPLY_REMOVED" ||
      normalized === "TEAM_POST_REMOVED";
    return {
      icon,
      bgClass: "bg-violet-100",
      textClass: "text-violet-700",
      label: campaignLabel ?? label,
      pillClass: "bg-violet-50 text-violet-700",
      subBadge: isPositive ? BADGE_SUCCESS : isNegative ? BADGE_DANGER : undefined
    };
  }

  // Vouchers & Promotions
  if (normalized.startsWith("VOUCHER_") || normalized === "PROMOTION") {
    return {
      icon: Ticket,
      bgClass: "bg-teal-100",
      textClass: "text-teal-700",
      label: campaignLabel ?? "Ưu đãi",
      pillClass: "bg-teal-50 text-teal-700",
      subBadge:
        normalized === "VOUCHER_ENABLED"
          ? BADGE_SUCCESS
          : normalized === "VOUCHER_DISABLED"
            ? BADGE_DANGER
            : undefined
    };
  }

  // Reports / Incidents / Stock / Maintenance / System
  if (normalized.startsWith("REPORT_") || normalized === "STOCK_LOW" || normalized === "INCIDENT" || normalized === "MAINTENANCE") {
    return {
      icon: AlertTriangle,
      bgClass: normalized === "STOCK_LOW" ? "bg-amber-100" : "bg-slate-100",
      textClass: normalized === "STOCK_LOW" ? "text-amber-700" : "text-slate-700",
      label: campaignLabel ?? (normalized === "STOCK_LOW" ? "Kho hàng" : normalized.startsWith("REPORT_") ? "Báo cáo" : "Hệ thống"),
      pillClass: normalized === "INCIDENT" ? "bg-rose-50 text-rose-700" : normalized === "STOCK_LOW" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-700",
      subBadge:
        normalized === "REPORT_RESOLVED"
          ? BADGE_SUCCESS
          : normalized === "REPORT_REJECTED" || normalized === "INCIDENT"
            ? BADGE_DANGER
            : BADGE_WARNING
    };
  }

  if (normalized === "SYSTEM") {
    return {
      icon: Megaphone,
      bgClass: "bg-slate-100",
      textClass: "text-slate-700",
      label: campaignLabel ?? "Hệ thống",
      pillClass: "bg-slate-100 text-slate-700"
    };
  }

  return {
    icon: Bell,
    bgClass: "bg-slate-100",
    textClass: "text-slate-700",
    label: campaignLabel ?? "Thông báo",
    pillClass: "bg-slate-100 text-slate-700"
  };
}

/** Where a notification leads, or null for one that is only text (an admin announcement, for instance). */
export function resolveNotificationRoute(item: NotificationItem, role?: Role): string | null {
  const metadata = (item.metadata ?? {}) as Record<string, unknown>;
  switch (item.type) {
    case "BOOKING_CREATED":
    case "BOOKING_CANCELLED":
      if (role === "PARTNER") return "/partner/bookings";
      if (role === "RECIPIENT") return "/recipient/bookings";
      if (role === "USER") {
        return typeof metadata.bookingId === "string" ? `/user/bookings/${metadata.bookingId}` : "/user/bookings";
      }
      return null;
    case "BLOG_UPDATE_REQUESTED":
      return role === "ADMIN" ? "/admin/blogs/pending" : null;
    case "COURT_APPROVAL_REQUESTED":
      if (role !== "ADMIN") return null;
      return typeof metadata.courtId === "string" ? `/admin/courts/pending/${metadata.courtId}` : "/admin/courts/pending";
    case "COURT_IMAGE_SUBMITTED":
      return role === "ADMIN" ? "/admin/courts" : null;
    case "PARTNER_APPROVAL_REQUESTED":
      return role === "ADMIN" ? "/admin/partners?status=PENDING" : null;
    // For admins: a new report, or the reporter answered; the reports page opens that report's conversation.
    case "REPORT_CREATED":
    case "REPORT_REPLIED":
      if (role !== "ADMIN") return null;
      return typeof metadata.reportId === "string" ? `/admin/reports?reportId=${metadata.reportId}` : "/admin/reports";
    case "WITHDRAWAL_CREATED":
      return role === "ADMIN" ? "/admin/withdrawals" : null;
    case "PAYMENT_LATE_REFUND": {
      const [bookingId] = Array.isArray(metadata.bookingIds) ? metadata.bookingIds : [];
      if (role === "ADMIN") return typeof bookingId === "string" ? `/admin/bookings?bookingId=${bookingId}` : "/admin/bookings";
      return role === "USER" ? "/user/bookings" : null;
    }
    case "REFUND_REQUIRED":
      if (role !== "ADMIN") return null;
      return typeof metadata.bookingId === "string" ? `/admin/bookings?bookingId=${metadata.bookingId}` : "/admin/bookings";
    case "TOURNAMENT_CREATED":
      return role === "ADMIN" ? "/admin/tournaments/pending" : null;
    case "TOURNAMENT_APPROVED":
    case "TOURNAMENT_REJECTED":
      return role === "PARTNER" ? "/partner/tournaments" : null;
    // For the player: the organiser cancelled the tournament or decided on their registration.
    case "TOURNAMENT_CANCELLED":
    case "TOURNAMENT_REGISTRATION_APPROVED":
    case "TOURNAMENT_REGISTRATION_REJECTED":
      return role === "USER" ? "/tournaments" : null;
    case "PARTNER_APPROVED":
    case "PARTNER_REJECTED":
      return role === "PARTNER" ? "/partner/settings" : null;
    case "REVIEW_CREATED":
    case "REVIEW_REPLY_REMOVED":
      return role === "PARTNER" ? "/partner/reviews" : null;
    case "REVIEW_HIDDEN":
    case "REVIEW_RESTORED":
    case "REVIEW_DELETED":
    case "REVIEW_REPLIED":
    // For the customer who reported a court (the bell opens the report's conversation; see reporterThreadId).
    case "REPORT_RESOLVED":
    case "REPORT_REJECTED":
    case "REPORT_MESSAGE":
      return typeof metadata.courtId === "string" ? `/courts/${metadata.courtId}` : null;
    // A sale took a product to its reorder level or out of stock: buy more (purchase orders are the partner's).
    case "STOCK_LOW":
      return role === "PARTNER" ? "/partner/purchases" : null;
    case "VOUCHER_DISABLED":
    case "VOUCHER_ENABLED":
      return role === "PARTNER" ? "/partner/vouchers" : null;
    case "BLOG_PUBLISHED":
      if (typeof metadata.slug === "string") return `/blogs/${metadata.slug}`;
      return role === "PARTNER" ? "/partner/blogs" : "/user/blogs";
    case "BOOKING_OVERDUE":
    case "BOOKING_AUTO_FINISHED":
      return role === "PARTNER" ? "/partner/bookings" : role === "RECIPIENT" ? "/recipient/bookings" : null;
    case "BOOKING_NO_SHOW":
    case "BOOKING_CONFIRMED":
    case "BOOKING_COURT_CHANGED":
    // An admin recorded a refund on the booking.
    case "BOOKING_REFUNDED":
      return role === "USER" && typeof metadata.bookingId === "string" ? `/user/bookings/${metadata.bookingId}` : null;
    // An admin moved one of the court's bookings (confirmed, finished, no-show).
    case "BOOKING_ADMIN_UPDATED":
      return role === "PARTNER" ? "/partner/bookings" : null;
    // The review of a new court: approved, or not yet with the reason shown on the court.
    case "COURT_APPROVED":
      return role === "PARTNER" ? "/partner/courts" : null;
    case "COURT_REJECTED":
      if (role !== "PARTNER") return null;
      return typeof metadata.courtId === "string" ? `/partner/courts/${metadata.courtId}/edit` : "/partner/courts";
    case "COURT_LOCKED":
    case "COURT_UNLOCKED":
      return role === "PARTNER" ? "/partner/courts" : null;
    // An admin took a court's approval back: the court form shows the reason as the update to make.
    case "COURT_APPROVAL_REVOKED":
      if (role !== "PARTNER") return null;
      return typeof metadata.courtId === "string" ? `/partner/courts/${metadata.courtId}/edit` : "/partner/courts";
    case "BLOG_COMMENT_REMOVED":
      return typeof metadata.slug === "string" ? `/blogs/${metadata.slug}` : null;
    case "BLOG_REJECTED":
    case "BLOG_HIDDEN":
      return role === "PARTNER" ? "/partner/blogs" : role === "USER" ? "/user/blogs" : null;
    case "TEAM_POST_REMOVED":
      return role === "USER" ? "/user/teammates" : null;
    case "WITHDRAWAL_APPROVED":
    case "WITHDRAWAL_REJECTED":
    case "WITHDRAWAL_PAID":
    case "WITHDRAWAL_FAILED":
      return role === "PARTNER" ? "/partner/wallet" : null;
    default:
      return null;
  }
}

/** Human-friendly Vietnamese relative timestamp ("Vừa xong", "3 phút trước", "2 giờ trước", "Hôm qua lúc 14:30", "04/12 lúc 09:15"). */
export function formatRelativeNotificationTime(value: string | Date | null | undefined, now: Date = new Date()): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const diffMins = differenceInMinutes(now, date);
  if (diffMins < 1) return "Vừa xong";
  if (diffMins < 60) return `${diffMins} phút trước`;

  if (isToday(date)) {
    const diffHours = Math.max(1, differenceInHours(now, date));
    return `${diffHours} giờ trước`;
  }

  if (isYesterday(date)) {
    return `Hôm qua lúc ${format(date, "HH:mm")}`;
  }

  if (date.getFullYear() === now.getFullYear()) {
    return format(date, "dd/MM 'lúc' HH:mm");
  }

  return format(date, "dd/MM/yyyy 'lúc' HH:mm");
}

export type NotificationTimeGroupKey = "new" | "today" | "earlier";

export type NotificationTimeGroup = {
  key: NotificationTimeGroupKey;
  label: string;
  items: NotificationItem[];
};

/** Splits notifications into Facebook-style time buckets (only returning non-empty groups). */
export function groupNotificationsByTime(items: NotificationItem[], now: Date = new Date()): NotificationTimeGroup[] {
  const buckets: Record<NotificationTimeGroupKey, NotificationItem[]> = {
    new: [],
    today: [],
    earlier: []
  };

  for (const item of items) {
    const date = new Date(item.createdAt);
    if (Number.isNaN(date.getTime())) {
      buckets.earlier.push(item);
      continue;
    }

    const diffMins = differenceInMinutes(now, date);
    if (diffMins <= 60) {
      buckets.new.push(item);
    } else if (isToday(date)) {
      buckets.today.push(item);
    } else {
      buckets.earlier.push(item);
    }
  }

  const ordered: NotificationTimeGroup[] = [
    { key: "new", label: "Mới", items: buckets.new },
    { key: "today", label: "Hôm nay", items: buckets.today },
    { key: "earlier", label: "Trước đó", items: buckets.earlier }
  ];

  return ordered.filter((group) => group.items.length > 0);
}
