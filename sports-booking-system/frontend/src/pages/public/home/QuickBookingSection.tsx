import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { useCourts, useSportTypes } from "../../../features/courts/hooks/useCourts";
import { Reveal, SectionShell } from "./homeUtils";

const SPORT_ILLUSTRATIONS: Record<string, string> = {
  VOLLEYBALL: "https://images.unsplash.com/photo-1592656094267-764a45160876?auto=format&fit=crop&w=700&q=75",
  BONG_CHUYEN: "https://images.unsplash.com/photo-1592656094267-764a45160876?auto=format&fit=crop&w=700&q=75",
  MINI_FOOTBALL: "https://images.unsplash.com/photo-1579952363873-27f3bade9f55?auto=format&fit=crop&w=700&q=75",
  FOOTBALL: "https://images.unsplash.com/photo-1579952363873-27f3bade9f55?auto=format&fit=crop&w=700&q=75",
  BONG_DA: "https://images.unsplash.com/photo-1579952363873-27f3bade9f55?auto=format&fit=crop&w=700&q=75",
  BASKETBALL: "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=700&q=75",
  BONG_RO: "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=700&q=75",
  BADMINTON: "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=700&q=75",
  CAU_LONG: "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=700&q=75",
  PICKLEBALL: "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=700&q=75",
  TENNIS: "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=700&q=75"
};

function getSportImage(sport: { value: string; label: string }) {
  const val = (sport.value || "").toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  const label = (sport.label || "").toLowerCase();

  if (SPORT_ILLUSTRATIONS[val]) return SPORT_ILLUSTRATIONS[val];
  if (label.includes("chuyền") || label.includes("volleyball")) return SPORT_ILLUSTRATIONS.VOLLEYBALL;
  if (label.includes("đá") || label.includes("football") || label.includes("futsal")) return SPORT_ILLUSTRATIONS.FOOTBALL;
  if (label.includes("rổ") || label.includes("basketball")) return SPORT_ILLUSTRATIONS.BASKETBALL;
  if (label.includes("lông") || label.includes("badminton")) return SPORT_ILLUSTRATIONS.BADMINTON;
  if (label.includes("pickleball")) return SPORT_ILLUSTRATIONS.PICKLEBALL;
  if (label.includes("tennis")) return SPORT_ILLUSTRATIONS.TENNIS;

  return SPORT_ILLUSTRATIONS.FOOTBALL;
}

export function QuickBookingSection() {
  const sportTypes = useSportTypes();
  // Shares the already-cached HomePage query to display real active court counts per sport.
  const courts = useCourts({ limit: 12 });
  const items = sportTypes.data ?? [];

  const countsByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const court of courts.data?.items ?? []) {
      const id = court.category?.id;
      const name = court.category?.name?.toLowerCase();
      if (id) map.set(id, (map.get(id) ?? 0) + 1);
      if (name) map.set(name, (map.get(name) ?? 0) + 1);
    }
    return map;
  }, [courts.data?.items]);

  return (
    <SectionShell
      eyebrow="Danh mục môn thể thao"
      title="Chọn bộ môn bạn muốn ra sân hôm nay"
      description="Nhấn vào môn thể thao yêu thích để xem ngay danh sách cơ sở và khung giờ còn trống."
      className="bg-white"
      compact
      action={
        <Link
          to="/courts"
          className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700 transition hover:text-emerald-800"
        >
          Khám phá tất cả
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      }
    >
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
        {sportTypes.isLoading ? (
          Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="aspect-[4/3] animate-pulse rounded-2xl bg-slate-200/80" />
          ))
        ) : items.length === 0 ? (
          <p className="col-span-full rounded-2xl border border-dashed border-slate-200 bg-field py-8 text-center text-sm text-slate-500">
            Danh mục môn thể thao đang được cập nhật.
          </p>
        ) : (
          items.slice(0, 6).map((sport, index) => {
            const image = getSportImage(sport);
            const realCount =
              (sport.categoryId ? countsByCategory.get(sport.categoryId) : undefined) ??
              countsByCategory.get(sport.label.toLowerCase()) ??
              0;

            return (
              <Reveal key={sport.value} delay={index * 0.03}>
                <Link
                  to={`/courts?sportType=${encodeURIComponent(sport.value)}`}
                  className="group relative block aspect-[4/3] overflow-hidden rounded-2xl bg-slate-900 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <img
                    src={image}
                    alt={sport.label}
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-slate-950/10 transition-opacity duration-200 group-hover:from-slate-950/95" />
                  <div className="absolute inset-x-0 bottom-0 p-3.5 text-white">
                    <h3 className="truncate text-[15px] font-bold leading-snug">{sport.label}</h3>
                    <p className="mt-0.5 text-xs font-semibold text-emerald-300">
                      {realCount > 0 ? `${realCount} sân đang mở` : "Xem lịch trống"}
                    </p>
                  </div>
                </Link>
              </Reveal>
            );
          })
        )}
      </div>
    </SectionShell>
  );
}
