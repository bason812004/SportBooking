import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Bell, CheckCheck } from "lucide-react";
import { PageHero } from "../../components/common/PageHero";
import { ErrorState } from "../../components/common/States";
import { TablePagination } from "../../components/common/TablePagination";
import { resolveNotificationRoute } from "../../components/layout/NotificationBell";
import { Button } from "../../components/ui/Button";
import { useAuth } from "../../features/auth/hooks/useAuth";
import { ReportThreadModal } from "../../features/courtReports/components/ReportThreadModal";
import { reporterThreadId } from "../../features/courtReports/reportNotifications";
import type { NotificationItem } from "../../features/notifications/api/notificationApi";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationPage
} from "../../features/notifications/hooks/useNotifications";
import { groupNotificationsByTime } from "../../features/notifications/notificationVisuals";
import { NotificationItemCard } from "../../features/notifications/components/NotificationItemCard";
import { NotificationSkeleton } from "../../features/notifications/components/NotificationSkeleton";

type Tab = "all" | "unread";

/**
 * Full inbox view (`/notifications`), synchronized visually and optimistically with the header bell.
 * Long announcements read in full here, and notifications linked by URL hash (`#<id>`) highlight smoothly.
 */
export function NotificationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [tab, setTab] = useState<Tab>("all");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [threadId, setThreadId] = useState<string | null>(null);
  const q = useNotificationPage(page, limit, tab === "unread");
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const focusId = location.hash.slice(1);

  useEffect(() => {
    if (focusId) {
      document.getElementById(focusId)?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [focusId, q.data]);

  const totalPages = q.data?.meta.totalPages;
  useEffect(() => {
    if (totalPages && page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const items = q.data?.items ?? [];
  const unreadCount = q.data?.unreadCount ?? 0;
  const badgeText = unreadCount > 99 ? "99+" : String(unreadCount);

  const groupedItems = useMemo(() => groupNotificationsByTime(items), [items]);

  const switchTab = (next: Tab) => {
    setPage(1);
    setTab(next);
  };

  const handleMarkRead = useCallback(
    (id: string) => {
      markRead.mutate(id);
    },
    [markRead]
  );

  const handleOpenTarget = useCallback(
    (item: NotificationItem) => {
      if (!item.isRead) markRead.mutate(item.id);
      const reportId = reporterThreadId(item, user?.role);
      if (reportId) {
        setThreadId(reportId);
        return;
      }
      const target = resolveNotificationRoute(item, user?.role);
      if (target) navigate(target);
    },
    [markRead, navigate, user?.role]
  );

  return (
    // The dashboard layout pads its content; on the customer site the page brings its own padding.
    <div className={user?.role === "USER" ? "min-h-[70vh] bg-[#f5f7fb] px-4 py-10" : ""}>
      <div className="mx-auto max-w-4xl space-y-5">
        <PageHero
          eyebrow="Tài khoản"
          title="Thông báo"
          subtitle="Tất cả thông báo của bạn, được phân loại rõ ràng theo sự kiện và thời gian."
        />

        {/* Toolbar matching Facebook-style pill tabs in the bell */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Lọc danh sách thông báo">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "all"}
              onClick={() => switchTab("all")}
              className={`rounded-full px-4 py-1.5 text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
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
              onClick={() => switchTab("unread")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                tab === "unread"
                  ? "bg-emerald-50 font-bold text-emerald-700"
                  : "font-semibold text-slate-600 hover:bg-slate-100"
              }`}
            >
              <span>Chưa đọc</span>
              {unreadCount > 0 && (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-extrabold leading-none ${
                    tab === "unread" ? "bg-emerald-600 text-white" : "bg-slate-200/80 text-slate-700"
                  }`}
                >
                  {badgeText}
                </span>
              )}
            </button>
          </div>

          <Button
            variant="secondary"
            disabled={!unreadCount || markAllRead.isPending}
            onClick={() => markAllRead.mutate()}
          >
            <CheckCheck className="h-4 w-4 text-emerald-700" />
            Đánh dấu tất cả đã đọc
          </Button>
        </div>

        {q.isLoading ? (
          <NotificationSkeleton count={5} variant="full" />
        ) : q.isError ? (
          <ErrorState message={q.error.message} onRetry={() => q.refetch()} />
        ) : !items.length ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white px-6 py-16 text-center shadow-sm">
            <div className="grid h-16 w-16 place-items-center rounded-full bg-emerald-50 text-emerald-600">
              {tab === "unread" ? (
                <CheckCheck className="h-7 w-7" strokeWidth={2.2} />
              ) : (
                <Bell className="h-7 w-7" strokeWidth={2} />
              )}
            </div>
            <h2 className="mt-4 text-base font-extrabold text-ink">
              {tab === "unread" ? "Bạn đã xem hết tất cả thông báo!" : "Chưa có thông báo nào"}
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-slate-500">
              {tab === "unread"
                ? "Tất cả thông báo mới nhất đã được bạn đọc. Bạn có thể chuyển sang tab Tất cả để xem lại lịch sử."
                : "Khi có đơn đặt sân, xác nhận thanh toán, đánh giá mới hoặc thông báo hệ thống, nội dung sẽ hiển thị tại đây."}
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-6">
              {groupedItems.map((group) => (
                <section key={group.key} aria-label={group.label} className="space-y-2.5">
                  <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500">
                    {group.label}
                  </h2>
                  <div className="space-y-2.5">
                    {group.items.map((item) => {
                      const reportId = reporterThreadId(item, user?.role);
                      const target = resolveNotificationRoute(item, user?.role);
                      return (
                        <NotificationItemCard
                          key={item.id}
                          item={item}
                          variant="full"
                          focused={focusId === item.id}
                          hasTargetRoute={Boolean(reportId || target)}
                          targetLabel={reportId ? "Xem trao đổi" : "Mở chi tiết"}
                          targetIcon={reportId ? "messages" : "external"}
                          onMarkRead={handleMarkRead}
                          onOpenTarget={handleOpenTarget}
                        />
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
            <TablePagination
              page={page}
              totalPages={q.data?.meta.totalPages ?? 1}
              total={q.data?.meta.total ?? 0}
              limit={limit}
              itemLabel="thông báo"
              pageSizeOptions={[20, 50]}
              onPageChange={setPage}
              onLimitChange={(value) => {
                setPage(1);
                setLimit(value);
              }}
            />
          </>
        )}
      </div>
      {threadId && <ReportThreadModal key={threadId} reportId={threadId} onClose={() => setThreadId(null)} />}
    </div>
  );
}
