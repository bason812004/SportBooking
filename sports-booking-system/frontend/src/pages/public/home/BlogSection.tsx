import { Link } from "react-router-dom";
import { ArrowRight, CalendarDays, Clock3, FileText } from "lucide-react";
import { useBlogs } from "../../../features/content/hooks/useContent";
import { formatDate } from "../../../lib/format";
import { Reveal, SectionShell } from "./homeUtils";

function estimateReadingMinutes(text?: string | null): number {
  const words = (text ?? "").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(2, Math.ceil(words / 180));
}

export function BlogSection() {
  const blogs = useBlogs();
  const items = (blogs.data ?? []).slice(0, 4);
  const [featured, ...secondary] = items;

  return (
    <SectionShell
      eyebrow="Cẩm nang thể thao"
      title="Tin tức & kinh nghiệm ra sân mới nhất"
      description="Chia sẻ mẹo chọn sân, kỹ thuật luyện tập và kiến thức hữu ích dành cho người yêu thể thao."
      className="bg-field"
      action={
        <Link
          to="/blogs"
          className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700 transition hover:text-emerald-800"
        >
          Xem tất cả bài viết
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      }
    >
      {blogs.isLoading ? (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="h-[360px] animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-6" />
          <div className="space-y-4 lg:col-span-6">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-[108px] animate-pulse rounded-2xl border border-slate-200 bg-white" />
            ))}
          </div>
        </div>
      ) : !featured ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
          <FileText className="h-8 w-8 text-emerald-600" aria-hidden="true" />
          <p className="mt-3 text-sm font-bold text-ink">Chưa có bài viết nào được xuất bản</p>
          <p className="mt-1 text-xs text-slate-500">Các bài viết cẩm nang và kinh nghiệm thể thao sẽ sớm được cập nhật.</p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12 lg:items-stretch">
          {/* Editorial Lead Story */}
          <Reveal className={secondary.length > 0 ? "lg:col-span-6" : "lg:col-span-12"}>
            <Link
              to={`/blogs/${featured.slug}`}
              className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-lg"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
                {featured.coverImageUrl ? (
                  <img
                    src={featured.coverImageUrl}
                    alt={featured.title}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="grid h-full w-full place-items-center bg-gradient-to-br from-emerald-50 to-teal-100 text-emerald-600">
                    <FileText className="h-12 w-12" aria-hidden="true" />
                  </div>
                )}
                <span className="absolute left-3.5 top-3.5 rounded-full bg-slate-950/75 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md">
                  {featured.category?.name ?? "Cẩm nang"}
                </span>
              </div>
              <div className="flex flex-1 flex-col p-5">
                <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatDate(featured.publishedAt ?? featured.createdAt)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                    {estimateReadingMinutes(featured.content || featured.excerpt)} phút đọc
                  </span>
                </div>
                <h3 className="mt-2.5 line-clamp-2 text-xl font-extrabold leading-snug text-ink transition-colors group-hover:text-emerald-700">
                  {featured.title}
                </h3>
                {featured.excerpt && (
                  <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600">{featured.excerpt}</p>
                )}
                <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-bold text-emerald-700">
                  Đọc bài viết
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          </Reveal>

          {/* Secondary Editorial Stack */}
          {secondary.length > 0 && (
            <div className="flex flex-col gap-4 lg:col-span-6">
              {secondary.map((post, index) => (
                <Reveal key={post.id} delay={index * 0.04} className="flex-1">
                  <Link
                    to={`/blogs/${post.slug}`}
                    className="group flex h-full items-center gap-4 overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md"
                  >
                    <div className="aspect-[16/10] w-32 shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:w-40">
                      {post.coverImageUrl ? (
                        <img
                          src={post.coverImageUrl}
                          alt={post.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div className="grid h-full w-full place-items-center bg-emerald-50 text-emerald-600">
                          <FileText className="h-7 w-7" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                        {post.category?.name ?? "Tin tức"}
                      </span>
                      <h3 className="mt-1 line-clamp-2 text-[15px] font-bold leading-snug text-ink transition-colors group-hover:text-emerald-700">
                        {post.title}
                      </h3>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-medium text-slate-400">
                        <span>{formatDate(post.publishedAt ?? post.createdAt)}</span>
                        <span>•</span>
                        <span>{estimateReadingMinutes(post.content || post.excerpt)} phút đọc</span>
                      </div>
                    </div>
                  </Link>
                </Reveal>
              ))}
            </div>
          )}
        </div>
      )}
    </SectionShell>
  );
}
