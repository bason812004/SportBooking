import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarDays, Clock3, MapPin, Plus, Trophy, UsersRound } from "lucide-react";
import { useTeamPosts, useTournaments } from "../../../features/content/hooks/useContent";
import { courtArea, formatDate } from "../../../lib/format";
import { Reveal, SectionShell } from "./homeUtils";

type CommunityTab = "teammates" | "tournaments";

/**
 * Combined Community & Tournaments showcase backed 100% by real API records.
 * Displays clean empty states with actionable CTAs when no active items exist.
 */
export function CommunitySection() {
  const [tab, setTab] = useState<CommunityTab>("teammates");
  const posts = useTeamPosts();
  const tournaments = useTournaments();

  const teamItems = (posts.data ?? []).slice(0, 3);
  const tournamentItems = (tournaments.data ?? []).slice(0, 3);

  return (
    <SectionShell
      eyebrow="Cộng đồng & Giải đấu"
      title="Kết nối đồng đội và tham gia giải đấu phong trào"
      description="Tìm người ghép kèo cùng trình độ gần bạn hoặc đăng ký tranh tài tại các giải đấu đang mở."
      className="bg-white"
      action={
        <Link
          to={tab === "teammates" ? "/teammates" : "/tournaments"}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700 transition hover:text-emerald-800"
        >
          {tab === "teammates" ? "Xem tất cả kèo" : "Xem tất cả giải đấu"}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      }
    >
      {/* Switchable Tabs */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex rounded-full border border-slate-200/90 bg-slate-50 p-1"
          role="tablist"
          aria-label="Chọn mục cộng đồng"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "teammates"}
            onClick={() => setTab("teammates")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition sm:text-sm ${
              tab === "teammates"
                ? "bg-white text-emerald-700 shadow-sm"
                : "text-slate-600 hover:text-ink"
            }`}
          >
            <UsersRound className="h-4 w-4" aria-hidden="true" />
            Tìm đồng đội
            {posts.data && posts.data.length > 0 && (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-800">
                {posts.data.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === "tournaments"}
            onClick={() => setTab("tournaments")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition sm:text-sm ${
              tab === "tournaments"
                ? "bg-white text-emerald-700 shadow-sm"
                : "text-slate-600 hover:text-ink"
            }`}
          >
            <Trophy className="h-4 w-4" aria-hidden="true" />
            Giải đấu sắp diễn ra
            {tournaments.data && tournaments.data.length > 0 && (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-extrabold text-emerald-800">
                {tournaments.data.length}
              </span>
            )}
          </button>
        </div>

        {tab === "teammates" && (
          <Link
            to="/teammates/create"
            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Đăng kèo tìm đồng đội
          </Link>
        )}
      </div>

      {/* Teammates Tab */}
      {tab === "teammates" ? (
        posts.isLoading ? (
          <div className="grid gap-5 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-60 animate-pulse rounded-2xl border border-slate-200 bg-slate-100" />
            ))}
          </div>
        ) : teamItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-field px-6 py-12 text-center">
            <div className="grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600">
              <UsersRound className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="mt-3.5 text-base font-bold text-ink">Chưa có kèo tìm đồng đội nào đang mở</p>
            <p className="mt-1 max-w-md text-sm text-slate-500">
              Thiếu người đánh cầu lông, đá bóng hay giao lưu pickleball? Đăng bài ngay để rủ thêm thành viên tham gia.
            </p>
            <Link
              to="/teammates/create"
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tạo kèo tìm đồng đội đầu tiên
            </Link>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-3">
            {teamItems.map((post, index) => (
              <Reveal key={post.id} delay={index * 0.04}>
                <article className="flex h-full flex-col rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-emerald-200 hover:shadow-lg">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                      {post.sportType}
                    </span>
                    <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-600">
                      Còn thiếu {post.missingPlayers} chỗ
                    </span>
                  </div>

                  <h3 className="mt-3.5 line-clamp-2 text-lg font-bold leading-snug text-ink">
                    {post.title}
                  </h3>

                  <div className="mt-3 space-y-1.5 text-xs font-medium text-slate-500">
                    <p className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      <span className="line-clamp-1">{post.address}</span>
                    </p>
                    <p className="flex items-center gap-2">
                      <Clock3 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      <span>
                        {(post.startTime || "").slice(0, 5)} – {(post.endTime || "").slice(0, 5)}
                        {post.playingDate ? ` • ${formatDate(post.playingDate)}` : ""}
                      </span>
                    </p>
                  </div>

                  <div className="mt-auto pt-4">
                    <div className="flex items-center justify-between border-t border-slate-100 pt-3.5">
                      <span className="text-xs font-bold text-slate-600">
                        {post.currentPlayers}/{post.maxPlayers} người tham gia
                      </span>
                      <Link
                        to={`/teammates/${post.id}`}
                        className="inline-flex items-center gap-1 rounded-full bg-ink px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-700"
                      >
                        Tham gia
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>
        )
      ) : /* Tournaments Tab */
      tournaments.isLoading ? (
        <div className="grid gap-5 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-slate-100" />
          ))}
        </div>
      ) : tournamentItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-field px-6 py-12 text-center">
          <div className="grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600">
            <Trophy className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-3.5 text-base font-bold text-ink">Hiện chưa có giải đấu đang mở đăng ký</p>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            Các giải đấu phong trào mới tại các cụm sân đối tác sẽ sớm được cập nhật tại trang Giải đấu.
          </p>
          <Link
            to="/tournaments"
            className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-5 py-2.5 text-sm font-bold text-emerald-700 transition hover:bg-emerald-50"
          >
            Xem trang giải đấu
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-3">
          {tournamentItems.map((item, index) => {
            const imageUrl = item.coverImageUrl ?? item.court?.imageUrl;
            const spotsLeft = Math.max(0, (item.maxParticipants ?? 0) - (item.currentParticipants ?? 0));

            return (
              <Reveal key={item.id} delay={index * 0.04}>
                <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-emerald-200 hover:shadow-lg">
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
                    {imageUrl ? (
                      <img
                        src={imageUrl}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="grid h-full w-full place-items-center bg-gradient-to-br from-emerald-50 to-teal-100 text-emerald-600">
                        <Trophy className="h-10 w-10" aria-hidden="true" />
                      </div>
                    )}
                    <span className="absolute left-3 top-3 rounded-full bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                      {item.sportType}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <h3 className="line-clamp-2 text-base font-bold leading-snug text-ink group-hover:text-emerald-700">
                      {item.title}
                    </h3>

                    <div className="mt-3 space-y-1.5 text-xs font-medium text-slate-500">
                      <p className="flex items-center gap-2">
                        <CalendarDays className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                        Khởi tranh: {formatDate(item.startDate)}
                      </p>
                      <p className="flex items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                        <span className="line-clamp-1">{item.court ? courtArea(item.court) : "Đang cập nhật địa điểm"}</span>
                      </p>
                    </div>

                    <div className="mt-auto pt-4">
                      <div className="flex items-center justify-between border-t border-slate-100 pt-3.5">
                        <span className="text-xs font-bold text-slate-600">
                          {item.currentParticipants}/{item.maxParticipants} đội
                          {spotsLeft > 0 ? ` • Còn ${spotsLeft}` : " • Đủ đội"}
                        </span>
                        <Link
                          to={`/tournaments/${item.slug}`}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-700"
                        >
                          Đăng ký
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  </div>
                </article>
              </Reveal>
            );
          })}
        </div>
      )}
    </SectionShell>
  );
}
