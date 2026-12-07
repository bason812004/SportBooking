import { memo } from "react";
import { Check, ExternalLink, MessagesSquare } from "lucide-react";
import { formatDateTime } from "../../../lib/format";
import type { NotificationItem } from "../api/notificationApi";
import { formatRelativeNotificationTime, getNotificationVisual } from "../notificationVisuals";

export type NotificationItemCardProps = {
  item: NotificationItem;
  variant?: "compact" | "full";
  focused?: boolean;
  hasTargetRoute?: boolean;
  targetLabel?: string;
  targetIcon?: "external" | "messages";
  onSelect?: (item: NotificationItem) => void;
  onMarkRead?: (id: string) => void;
  onOpenTarget?: (item: NotificationItem) => void;
};

/**
 * Shared Facebook-style notification row used both inside the header bell dropdown ("compact")
 * and on the full `/notifications` screen ("full").
 */
export const NotificationItemCard = memo(function NotificationItemCard({
  item,
  variant = "compact",
  focused = false,
  hasTargetRoute = false,
  targetLabel = "Mở chi tiết",
  targetIcon = "external",
  onSelect,
  onMarkRead,
  onOpenTarget
}: NotificationItemCardProps) {
  const visual = getNotificationVisual(item.type);
  const Icon = visual.icon;
  const SubIcon = visual.subBadge?.icon;
  const relativeTime = formatRelativeNotificationTime(item.createdAt);
  const exactTime = formatDateTime(item.createdAt);
  const isUnread = !item.isRead;

  if (variant === "compact") {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect?.(item)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSelect?.(item);
          }
        }}
        className={`group relative mx-2 flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
          isUnread ? "bg-emerald-50/55 hover:bg-emerald-50/95" : "bg-white hover:bg-slate-100/80"
        }`}
      >
        {/* Left: 44x44 categorized circular avatar + optional mini status sub-badge */}
        <div className="relative mt-0.5 shrink-0">
          <span
            className={`grid h-11 w-11 place-items-center rounded-full ${visual.bgClass} ${visual.textClass}`}
            aria-hidden="true"
          >
            <Icon className="h-5 w-5" strokeWidth={2.1} />
          </span>
          {visual.subBadge && SubIcon && (
            <span
              className={`absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] place-items-center rounded-full ring-2 ring-white ${visual.subBadge.bgClass} ${visual.subBadge.textClass}`}
              aria-hidden="true"
            >
              <SubIcon className="h-2.5 w-2.5" strokeWidth={3} />
            </span>
          )}
        </div>

        {/* Center: Title, 2-line content preview, and Vietnamese relative time */}
        <div className="min-w-0 flex-1 pr-1">
          <p
            className={`truncate text-[13.5px] leading-snug ${
              isUnread ? "font-semibold text-slate-950" : "font-medium text-slate-700"
            }`}
          >
            {item.title}
          </p>
          <p
            className={`mt-0.5 line-clamp-2 text-[13px] leading-snug ${
              isUnread ? "font-normal text-slate-800" : "font-normal text-slate-500"
            }`}
          >
            {item.content}
          </p>
          <p
            title={exactTime}
            className={`mt-1 text-[11.5px] ${
              isUnread ? "font-semibold text-emerald-700" : "font-medium text-slate-400"
            }`}
          >
            {relativeTime}
          </p>
        </div>

        {/* Right: Unread emerald dot + hover quick "Mark as read" action */}
        <div className="flex shrink-0 flex-col items-center justify-center self-center pl-1">
          {isUnread ? (
            <div className="relative flex h-7 w-7 items-center justify-center">
              <span
                className="h-2.5 w-2.5 rounded-full bg-emerald-600 transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0"
                aria-label="Chưa đọc"
              />
              {onMarkRead && (
                <button
                  type="button"
                  title="Đánh dấu đã đọc"
                  aria-label="Đánh dấu đã đọc"
                  onClick={(event) => {
                    event.stopPropagation();
                    onMarkRead(item.id);
                  }}
                  className="absolute inset-0 grid place-items-center rounded-full border border-emerald-200 bg-white text-emerald-700 opacity-0 shadow-sm transition-all duration-150 hover:border-emerald-400 hover:bg-emerald-600 hover:text-white focus:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 group-hover:opacity-100 group-focus-within:opacity-100"
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2.6} />
                </button>
              )}
            </div>
          ) : (
            <span className="h-7 w-7" aria-hidden="true" />
          )}
        </div>
      </div>
    );
  }

  // Full variant for `/notifications` page
  return (
    <article
      id={item.id}
      className={`group rounded-2xl border p-4 transition-all duration-150 sm:p-5 ${
        isUnread
          ? "border-emerald-200/90 bg-emerald-50/45 hover:bg-emerald-50/75"
          : "border-slate-200/80 bg-white hover:border-slate-300/80 hover:bg-slate-50/60"
      } ${focused ? "ring-2 ring-emerald-500 ring-offset-2" : ""}`}
    >
      <div className="flex items-start gap-3.5">
        {/* Left avatar */}
        <div className="relative mt-0.5 shrink-0">
          <span
            className={`grid h-11 w-11 place-items-center rounded-full ${visual.bgClass} ${visual.textClass}`}
            aria-hidden="true"
          >
            <Icon className="h-5 w-5" strokeWidth={2.1} />
          </span>
          {visual.subBadge && SubIcon && (
            <span
              className={`absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] place-items-center rounded-full ring-2 ring-white ${visual.subBadge.bgClass} ${visual.subBadge.textClass}`}
              aria-hidden="true"
            >
              <SubIcon className="h-2.5 w-2.5" strokeWidth={3} />
            </span>
          )}
        </div>

        {/* Center content */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {isUnread && (
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-600" aria-label="Chưa đọc" />
                )}
                <h2
                  className={`text-[15px] leading-snug ${
                    isUnread ? "font-bold text-slate-950" : "font-semibold text-slate-700"
                  }`}
                >
                  {item.title}
                </h2>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${visual.pillClass}`}>
                  {visual.label}
                </span>
              </div>
              <p
                title={exactTime}
                className={`mt-1 text-xs ${
                  isUnread ? "font-semibold text-emerald-700" : "font-medium text-slate-400"
                }`}
              >
                {relativeTime}
                <span className="mx-1.5 text-slate-300">•</span>
                <span className="font-normal text-slate-400">{exactTime}</span>
              </p>
            </div>

            {/* Right actions */}
            <div className="flex shrink-0 items-center gap-1.5">
              {isUnread && onMarkRead && (
                <button
                  type="button"
                  onClick={() => onMarkRead(item.id)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 transition hover:border-emerald-400 hover:bg-emerald-600 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                  Đã đọc
                </button>
              )}
              {hasTargetRoute && onOpenTarget && (
                <button
                  type="button"
                  onClick={() => onOpenTarget(item)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  {targetIcon === "messages" ? (
                    <MessagesSquare className="h-3.5 w-3.5" />
                  ) : (
                    <ExternalLink className="h-3.5 w-3.5" />
                  )}
                  {targetLabel}
                </button>
              )}
            </div>
          </div>

          <p
            className={`mt-2.5 whitespace-pre-line break-words text-sm leading-relaxed ${
              isUnread ? "text-slate-800" : "text-slate-600"
            }`}
          >
            {item.content}
          </p>
        </div>
      </div>
    </article>
  );
});
