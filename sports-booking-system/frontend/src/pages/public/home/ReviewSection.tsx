import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, MessageSquareQuote, Star } from "lucide-react";
import { useCourts } from "../../../features/courts/hooks/useCourts";
import { formatDate } from "../../../lib/format";
import { Reveal, SectionShell } from "./homeUtils";

export function ReviewSection() {
  const courts = useCourts({ limit: 12 });

  const reviews = useMemo(() => {
    return (courts.data?.items ?? [])
      .flatMap((court) =>
        (court.reviews ?? [])
          .filter((review) => Boolean(review.comment?.trim()))
          .map((review) => ({
            id: review.id,
            name: review.user?.fullName || "Người chơi",
            courtId: court.id,
            courtName: court.name,
            rating: review.rating,
            text: review.comment!.trim(),
            avatar: review.user?.avatarUrl,
            createdAt: review.updatedAt ?? review.createdAt
          }))
      )
      .sort((a, b) => b.rating - a.rating || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 3);
  }, [courts.data?.items]);

  return (
    <SectionShell
      eyebrow="Đánh giá từ người chơi"
      title="Trải nghiệm thực tế sau mỗi lượt đặt sân"
      description="Nhận xét từ những khách hàng đã chơi trực tiếp tại sân giúp bạn an tâm trước khi giữ chỗ."
      className="bg-white"
    >
      {courts.isLoading ? (
        <div className="grid gap-5 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-slate-100" />
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-field px-6 py-10 text-center">
          <MessageSquareQuote className="h-8 w-8 text-emerald-600" aria-hidden="true" />
          <p className="mt-3 text-sm font-bold text-ink">Chưa có đánh giá nào được đăng tải</p>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            Sau mỗi lượt đặt sân hoàn tất, bạn có thể để lại nhận xét để giúp cộng đồng chọn được mặt sân ưng ý.
          </p>
          <Link
            to="/courts"
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-800"
          >
            Khám phá sân ngay
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-3">
          {reviews.map((review, index) => (
            <Reveal key={review.id} delay={index * 0.04}>
              <article className="flex h-full flex-col rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition-all duration-200 hover:border-emerald-200 hover:shadow-md">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-0.5" aria-label={`${review.rating} trên 5 sao`}>
                    {Array.from({ length: 5 }).map((_, starIdx) => (
                      <Star
                        key={starIdx}
                        className={`h-4 w-4 ${
                          starIdx < review.rating ? "fill-amber-400 text-amber-400" : "text-slate-200"
                        }`}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                  <span className="text-xs font-medium text-slate-400">{formatDate(review.createdAt)}</span>
                </div>

                <p className="mt-3.5 line-clamp-4 flex-1 text-sm leading-relaxed text-slate-700">
                  “{review.text}”
                </p>

                <div className="mt-5 flex items-center gap-3 border-t border-slate-100 pt-4">
                  {review.avatar ? (
                    <img
                      src={review.avatar}
                      alt={review.name}
                      loading="lazy"
                      decoding="async"
                      className="h-10 w-10 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-100 text-sm font-extrabold text-emerald-800">
                      {review.name.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink">{review.name}</p>
                    <Link
                      to={`/courts/${review.courtId}`}
                      className="block truncate text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      {review.courtName}
                    </Link>
                  </div>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      )}
    </SectionShell>
  );
}
