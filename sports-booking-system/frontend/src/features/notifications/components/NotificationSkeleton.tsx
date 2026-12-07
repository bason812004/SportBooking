export function NotificationSkeleton({
  count = 5,
  variant = "compact"
}: {
  count?: number;
  variant?: "compact" | "full";
}) {
  if (variant === "full") {
    return (
      <div className="space-y-3" aria-label="Đang tải thông báo" role="status">
        {Array.from({ length: count }).map((_, index) => (
          <div
            key={index}
            className="flex animate-pulse items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5"
          >
            <div className="h-11 w-11 shrink-0 rounded-full bg-slate-200/80" />
            <div className="min-w-0 flex-1 space-y-2.5 pt-0.5">
              <div className="flex items-center gap-2">
                <div className="h-4 w-44 rounded-full bg-slate-200/90" />
                <div className="h-4 w-16 rounded-full bg-slate-100" />
              </div>
              <div className="h-3 w-28 rounded-full bg-slate-100" />
              <div className="h-3.5 w-full rounded-full bg-slate-200/70" />
              <div className="h-3.5 w-4/5 rounded-full bg-slate-100" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-1 py-1" aria-label="Đang tải thông báo" role="status">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="mx-2 flex animate-pulse items-start gap-3 rounded-xl px-3 py-2.5">
          <div className="h-11 w-11 shrink-0 rounded-full bg-slate-200/80" />
          <div className="min-w-0 flex-1 space-y-2 pt-0.5">
            <div className="h-3.5 w-3/4 rounded-full bg-slate-200/90" />
            <div className="h-3 w-full rounded-full bg-slate-100" />
            <div className="h-2.5 w-20 rounded-full bg-slate-100" />
          </div>
          <div className="mt-3 h-2.5 w-2.5 shrink-0 rounded-full bg-slate-200/70" />
        </div>
      ))}
    </div>
  );
}
