import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, Bell, CheckCheck, RefreshCw } from "lucide-react";
import { useAuth } from "../../features/auth/hooks/useAuth";
import { ReportThreadModal } from "../../features/courtReports/components/ReportThreadModal";
import { reporterThreadId } from "../../features/courtReports/reportNotifications";
import type { NotificationItem } from "../../features/notifications/api/notificationApi";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useMyNotifications
} from "../../features/notifications/hooks/useNotifications";
import {
  setNotificationBellOpen,
  subscribeNotificationPulse
} from "../../features/notifications/notificationCache";
import {
  groupNotificationsByTime,
  resolveNotificationRoute
} from "../../features/notifications/notificationVisuals";
import { NotificationItemCard } from "../../features/notifications/components/NotificationItemCard";
import { NotificationSkeleton } from "../../features/notifications/components/NotificationSkeleton";

export { resolveNotificationRoute };

type BellTab = "all" | "unread";

function dedupeNotifications(items: NotificationItem[]): NotificationItem[] {
  const seen = new Map<string, NotificationItem>();
  for (const item of items) {
    if (!seen.has(item.id)) seen.set(item.id, item);
  }
  return Array.from(seen.values());
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<BellTab>("all");
  const [ringPulse, setRingPulse] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [threadId, setThreadId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const pulseTimerRef = useRef<number | null>(null);

  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  // Always active while signed in so the unread counter badge stays live at all times.
  const allQuery = useMyNotifications({ unread: false, limit: 15 });
  // Only fetched when the user switches to the "Chưa đọc" tab inside the opened dropdown.
  const unreadQuery = useMyNotifications({ unread: true, limit: 15, enabled: open && tab === "unread" });

  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const activeQuery = tab === "unread" ? unreadQuery : allQuery;
  const unreadCount = allQuery.data?.pages[0]?.unreadCount ?? unreadQuery.data?.pages[0]?.unreadCount ?? 0;
  const badgeText = unreadCount > 99 ? "99+" : String(unreadCount);

  const items = useMemo(
    () => dedupeNotifications(activeQuery.data?.pages.flatMap((page) => page.items) ?? []),
    [activeQuery.data]
  );

  // Close open report thread modal when switching accounts.
  useEffect(() => {
    setThreadId(null);
  }, [user?.id]);

  const groupedItems = useMemo(
    () => groupNotificationsByTime(items, new Date(nowTick)),
    [items, nowTick]
  );

  // Inform realtime toast handler whether the bell dropdown is open.
  useEffect(() => {
    setNotificationBellOpen(open);
    return () => setNotificationBellOpen(false);
  }, [open]);

  // Close when switching accounts or navigating to another page.
  useEffect(() => {
    setOpen(false);
  }, [user?.id, location.pathname, location.search, location.hash]);

  // Keep relative timestamps fresh every minute while the popup is open.
  useEffect(() => {
    if (!open) return;
    setNowTick(Date.now());
    const timer = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [open]);

  // Subtle ~420ms bell sway + badge pop whenever a live socket notification arrives.
  useEffect(() => {
    const unsubscribe = subscribeNotificationPulse(() => {
      setRingPulse(false);
      window.requestAnimationFrame(() => {
        setRingPulse(true);
        if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
        pulseTimerRef.current = window.setTimeout(() => setRingPulse(false), 450);
      });
    });
    return () => {
      unsubscribe();
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
    };
  }, []);

  // Close on outside click or Escape key (pure click-driven UX, zero hover-close glitches).
  useEffect(() => {
    if (!open) return;
    function handleMouseDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  // Smooth infinite scroll via IntersectionObserver inside the scrollable dropdown list.
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = activeQuery;
  useEffect(() => {
    if (!open || !hasNextPage) return;
    const sentinel = sentinelRef.current;
    const root = scrollContainerRef.current;
    if (!sentinel || !root) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { root, rootMargin: "120px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [open, hasNextPage, isFetchingNextPage, fetchNextPage, tab]);

  const handleSelectItem = useCallback(
    (item: NotificationItem) => {
      if (!item.isRead) markRead.mutate(item.id);
      setOpen(false);
      // A notice about the customer's report opens its conversation where they are.
      const reportId = reporterThreadId(item, user?.role);
      if (reportId) {
        setThreadId(reportId);
        return;
      }
      navigate(resolveNotificationRoute(item, user?.role) ?? `/notifications#${item.id}`);
    },
    [markRead, navigate, user?.role]
  );

  const handleQuickMarkRead = useCallback(
    (id: string) => {
      markRead.mutate(id);
    },
    [markRead]
  );

  return (
    <>
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className={`relative inline-flex h-10 w-10 items-center justify-center rounded-full border transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
          open
            ? "border-emerald-200 bg-emerald-50 text-emerald-700 shadow-sm"
            : "border-slate-200/90 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/70 hover:text-emerald-700"
        }`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unreadCount > 0 ? `Thông báo (${unreadCount} chưa đọc)` : "Thông báo"}
      >
        <Bell
          className={`h-[19px] w-[19px] transition-transform ${ringPulse ? "animate-notification-bell-ring" : ""}`}
          fill={open ? "currentColor" : "none"}
          fillOpacity={open ? 0.16 : 0}
          strokeWidth={2.1}
          aria-hidden="true"
        />
        {unreadCount > 0 && (
          <span
            key={ringPulse ? `pop-${unreadCount}` : "badge"}
            className={`absolute -right-1 -top-1 grid h-[19px] min-w-[19px] place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold leading-none text-white shadow-sm ring-2 ring-white ${
              ringPulse ? "animate-notification-badge-pop" : ""
            }`}
          >
            {badgeText}
          </span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Danh sách thông báo"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.985 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-x-3 top-[74px] z-50 flex max-h-[min(80dvh,580px)] origin-top-right flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_12px_40px_-8px_rgba(15,23,42,0.18)] ring-1 ring-slate-900/5 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2.5 sm:w-[420px]"
          >
            {/* Sticky Header */}
            <div className="shrink-0 border-b border-slate-100 bg-white px-4 pb-3 pt-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold tracking-tight text-ink">Thông báo</h2>
                <div className="flex items-center gap-1">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => markAllRead.mutate()}
                      disabled={markAllRead.isPending}
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                      title="Đánh dấu tất cả đã đọc"
                    >
                      <CheckCheck className="h-3.5 w-3.5" strokeWidth={2.4} />
                      <span>Đọc tất cả</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      navigate("/notifications");
                    }}
                    className="grid h-8 w-8 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                    title="Mở trang thông báo đầy đủ"
                    aria-label="Mở trang thông báo đầy đủ"
                  >
                    <ArrowUpRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Facebook-style Pill Tabs */}
              <div className="mt-2.5 flex items-center gap-1.5" role="tablist" aria-label="Lọc thông báo">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "all"}
                  onClick={() => setTab("all")}
                  className={`rounded-full px-3.5 py-1.5 text-[13px] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                    tab === "all"
                      ? "bg-emerald-50 font-bold text-emerald-700"
                      : "font-semibold text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  Tất cả
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "unread"}
                  onClick={() => setTab("unread")}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                    tab === "unread"
                      ? "bg-emerald-50 font-bold text-emerald-700"
                      : "font-semibold text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <span>Chưa đọc</span>
                  {unreadCount > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[11px] font-extrabold leading-none ${
                        tab === "unread" ? "bg-emerald-600 text-white" : "bg-slate-200/80 text-slate-700"
                      }`}
                    >
                      {badgeText}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div
              ref={scrollContainerRef}
              className="notification-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain py-1.5"
            >
              {activeQuery.isLoading ? (
                <NotificationSkeleton count={5} variant="compact" />
              ) : activeQuery.isError ? (
                <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                  <div className="grid h-12 w-12 place-items-center rounded-full bg-rose-50 text-rose-600">
                    <RefreshCw className="h-5 w-5" />
                  </div>
                  <p className="mt-3 text-sm font-bold text-slate-800">Không tải được thông báo</p>
                  <p className="mt-1 text-xs text-slate-500">Vui lòng kiểm tra kết nối mạng và thử lại.</p>
                  <button
                    type="button"
                    onClick={() => void activeQuery.refetch()}
                    className="mt-4 rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-700"
                  >
                    Thử lại
                  </button>
                </div>
              ) : items.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                  <div className="grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                    {tab === "unread" ? (
                      <CheckCheck className="h-6 w-6" strokeWidth={2.2} />
                    ) : (
                      <Bell className="h-6 w-6" strokeWidth={2} />
                    )}
                  </div>
                  <p className="mt-3.5 text-sm font-bold text-slate-900">
                    {tab === "unread" ? "Bạn đã xem hết tất cả thông báo!" : "Chưa có thông báo nào"}
                  </p>
                  <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-slate-500">
                    {tab === "unread"
                      ? "Mọi cập nhật mới về lịch đặt sân, thanh toán và ưu đãi sẽ xuất hiện ngay tại đây."
                      : "Khi có đơn đặt sân mới, cập nhật từ đối tác hoặc ưu đãi, bạn sẽ nhận được thông báo ngay."}
                  </p>
                </div>
              ) : (
                <div className="pb-1">
                  {groupedItems.map((group) => (
                    <section key={group.key} aria-label={group.label}>
                      <h3 className="px-4 pb-1.5 pt-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 first:pt-1.5">
                        {group.label}
                      </h3>
                      <div className="space-y-0.5">
                        {group.items.map((item) => (
                          <NotificationItemCard
                            key={item.id}
                            item={item}
                            variant="compact"
                            onSelect={handleSelectItem}
                            onMarkRead={handleQuickMarkRead}
                          />
                        ))}
                      </div>
                    </section>
                  ))}

                  {/* Infinite scroll sentinel & subtle shimmer while loading older notifications */}
                  <div ref={sentinelRef} className="h-1" aria-hidden="true" />
                  {isFetchingNextPage && <NotificationSkeleton count={2} variant="compact" />}
                  {hasNextPage && !isFetchingNextPage && (
                    <div className="px-4 pb-1 pt-2">
                      <button
                        type="button"
                        onClick={() => void fetchNextPage()}
                        className="w-full rounded-xl bg-slate-100/80 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-200/70"
                      >
                        Tải thêm thông báo trước đó
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Sticky Footer */}
            <div className="shrink-0 border-t border-slate-100 bg-white p-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate("/notifications");
                }}
                className="w-full rounded-xl py-2.5 text-center text-[13px] font-bold text-emerald-700 transition hover:bg-emerald-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                Xem tất cả thông báo
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    {threadId && <ReportThreadModal key={threadId} reportId={threadId} onClose={() => setThreadId(null)} />}
    </>
  );
}
