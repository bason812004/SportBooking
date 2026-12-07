import { X } from "lucide-react";
import { toast } from "sonner";
import type { NotificationItem } from "../api/notificationApi";
import { getNotificationVisual } from "../notificationVisuals";

export type NotificationToastPayload = {
  id?: string;
  title: string;
  content: string;
  type: string;
  metadata?: unknown;
  createdAt?: string;
};

let lastToastAt = 0;

/**
 * Displays a crisp Facebook-style in-app live notification card via Sonner.
 * Clicking the card dismisses it, marks the notification read, and opens its target route.
 */
export function showNotificationToast(options: {
  payload: NotificationToastPayload;
  onOpen: (item: NotificationItem) => void;
}) {
  const now = Date.now();
  // Throttle burst arrivals so multiple simultaneous socket events don't flood the screen.
  if (now - lastToastAt < 1200) return;
  lastToastAt = now;

  const { payload, onOpen } = options;
  const normalizedItem: NotificationItem = {
    id: payload.id ?? `live-${now}`,
    title: payload.title,
    content: payload.content,
    type: payload.type ?? "SYSTEM",
    metadata: payload.metadata,
    isRead: false,
    createdAt: payload.createdAt ?? new Date(now).toISOString()
  };

  const visual = getNotificationVisual(normalizedItem.type);
  const Icon = visual.icon;
  const SubIcon = visual.subBadge?.icon;

  toast.custom(
    (toastId) => (
      <div
        role="button"
        tabIndex={0}
        onClick={() => {
          toast.dismiss(toastId);
          onOpen(normalizedItem);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            toast.dismiss(toastId);
            onOpen(normalizedItem);
          }
        }}
        className="group pointer-events-auto flex w-[340px] max-w-[calc(100vw-24px)] cursor-pointer items-start gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 text-left shadow-[0_14px_38px_-10px_rgba(15,23,42,0.22)] ring-1 ring-slate-900/5 transition hover:border-emerald-200 hover:bg-emerald-50/30"
      >
        <div className="relative mt-0.5 shrink-0">
          <span
            className={`grid h-9 w-9 place-items-center rounded-full ${visual.bgClass} ${visual.textClass}`}
            aria-hidden="true"
          >
            <Icon className="h-[18px] w-[18px]" strokeWidth={2.2} />
          </span>
          {visual.subBadge && SubIcon && (
            <span
              className={`absolute -bottom-0.5 -right-0.5 grid h-4 w-4 place-items-center rounded-full ring-2 ring-white ${visual.subBadge.bgClass} ${visual.subBadge.textClass}`}
              aria-hidden="true"
            >
              <SubIcon className="h-2.5 w-2.5" strokeWidth={3} />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-600" aria-hidden="true" />
            <p className="truncate text-[13px] font-bold text-slate-950">{normalizedItem.title}</p>
          </div>
          <p className="mt-0.5 line-clamp-1 text-xs text-slate-600">{normalizedItem.content}</p>
          <p className="mt-1 text-[11px] font-semibold text-emerald-700">Vừa xong • Bấm để xem</p>
        </div>

        <button
          type="button"
          aria-label="Đóng thông báo"
          onClick={(event) => {
            event.stopPropagation();
            toast.dismiss(toastId);
          }}
          className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    ),
    {
      id: payload.id ? `notif-${payload.id}` : undefined,
      duration: 5000
    }
  );
}
