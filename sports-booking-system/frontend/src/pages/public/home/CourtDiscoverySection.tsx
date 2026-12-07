import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Flame, LocateFixed, Navigation, RefreshCw, ShieldAlert, Star } from "lucide-react";
import { useCourts } from "../../../features/courts/hooks/useCourts";
import { useUserLocation } from "../../../features/courts/hooks/useUserLocation";
import { courtArea } from "../../../lib/format";
import type { Court } from "../../../types/api";
import { courtImageFallbacks } from "./homeData";
import { CourtCard } from "./CourtCard";
import { Reveal, SectionShell, SkeletonCard } from "./homeUtils";

type DiscoveryTab = "featured" | "nearby" | "top-rated";

const TABS: Array<{ id: DiscoveryTab; label: string; icon: typeof Flame }> = [
  { id: "featured", label: "Nổi bật nhất", icon: Flame },
  { id: "nearby", label: "Gần bạn", icon: LocateFixed },
  { id: "top-rated", label: "Đánh giá cao", icon: Star }
];

function formatCourtPrice(minPrice: number | null | undefined): string {
  if (minPrice != null && Number(minPrice) > 0) {
    return `Từ ${Number(minPrice).toLocaleString("vi-VN")}đ/giờ`;
  }
  return "Xem bảng giá";
}

function toCardProps(court: Court, index: number, showDistance: boolean) {
  return {
    id: court.id,
    name: court.name,
    image: court.images?.[0]?.imageUrl || courtImageFallbacks[index % courtImageFallbacks.length],
    area: courtArea(court),
    sportLabel: court.category?.name,
    distance:
      showDistance && court.distanceKm != null && Number.isFinite(Number(court.distanceKm))
        ? `${Number(court.distanceKm).toFixed(1)} km`
        : undefined,
    price: formatCourtPrice(court.minPrice),
    rating: court.averageRating,
    reviewCount: court.reviewCount,
    surfaceCount: court.surfaceCount ?? court.surfaces?.length ?? court.courtCount
  };
}

/**
 * Unified court discovery hub replacing duplicated Nearby / Trending / AI Recommendation blocks.
 * Never requests browser geolocation automatically on page load; GPS is strictly user-initiated.
 */
export function CourtDiscoverySection() {
  const [tab, setTab] = useState<DiscoveryTab>("featured");
  const userLocation = useUserLocation({ autoRequest: false, enableRealtimeWatch: false });
  const hasLocation = Boolean(userLocation.location);

  const baseCourts = useCourts({ limit: 24 });
  const nearbyCourts = useCourts(
    {
      limit: 8,
      latitude: userLocation.location?.latitude,
      longitude: userLocation.location?.longitude,
      radiusKm: 15,
      sortBy: "distance",
      sortOrder: "asc"
    },
    { enabled: tab === "nearby" && hasLocation }
  );

  const featuredItems = useMemo(() => {
    const list = [...(baseCourts.data?.items ?? [])];
    list.sort(
      (a, b) =>
        (b.reviewCount ?? 0) - (a.reviewCount ?? 0) ||
        Number(Boolean(b.verified)) - Number(Boolean(a.verified)) ||
        (b.averageRating ?? 0) - (a.averageRating ?? 0)
    );
    return list.slice(0, 8);
  }, [baseCourts.data?.items]);

  const topRatedItems = useMemo(() => {
    const list = [...(baseCourts.data?.items ?? [])];
    list.sort(
      (a, b) =>
        (b.averageRating ?? 0) - (a.averageRating ?? 0) ||
        (b.reviewCount ?? 0) - (a.reviewCount ?? 0) ||
        (Number(a.minPrice ?? Infinity) - Number(b.minPrice ?? Infinity))
    );
    return list.slice(0, 8);
  }, [baseCourts.data?.items]);

  const nearbyItems = useMemo(() => {
    if (hasLocation && (nearbyCourts.data?.items?.length ?? 0) > 0) {
      return nearbyCourts.data!.items.slice(0, 8);
    }
    return featuredItems.slice(0, 8);
  }, [featuredItems, hasLocation, nearbyCourts.data]);

  const activeItems = tab === "featured" ? featuredItems : tab === "top-rated" ? topRatedItems : nearbyItems;
  const isLoading = tab === "nearby" && hasLocation ? nearbyCourts.isLoading : baseCourts.isLoading;

  function handleTabChange(nextTab: DiscoveryTab) {
    setTab(nextTab);
    if (nextTab === "nearby" && !hasLocation && userLocation.status !== "DENIED" && userLocation.status !== "UNSUPPORTED") {
      userLocation.refreshLocation();
    }
  }

  return (
    <SectionShell
      eyebrow="Khám phá sân thể thao"
      title="Sân chất lượng sẵn sàng đón bạn ra sân"
      description="Chọn nhanh giữa các cơ sở nổi bật, gần vị trí của bạn hoặc được người chơi đánh giá cao nhất."
      className="bg-field"
      action={
        <Link
          to="/courts"
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-4 py-2 text-sm font-bold text-emerald-700 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50"
        >
          Xem tất cả sân
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      }
    >
      {/* Tab Controls */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex rounded-full border border-slate-200/90 bg-white p-1 shadow-sm"
          role="tablist"
          aria-label="Lọc danh sách sân nổi bật"
        >
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleTabChange(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition sm:text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  active
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 hover:text-ink"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>

        {tab === "nearby" && hasLocation && (
          <button
            type="button"
            onClick={userLocation.refreshLocation}
            disabled={userLocation.loading}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${userLocation.loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Cập nhật vị trí
          </button>
        )}
      </div>

      {/* Friendly opt-in banner when on "Gần bạn" without granted location */}
      {tab === "nearby" && !hasLocation && (
        <div
          className={`mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border px-4 py-3.5 ${
            userLocation.status === "DENIED" || userLocation.status === "UNSUPPORTED"
              ? "border-amber-200 bg-amber-50/90 text-amber-950"
              : "border-emerald-200 bg-emerald-50/80 text-emerald-950"
          }`}
        >
          <div className="flex items-start gap-3">
            {userLocation.status === "DENIED" || userLocation.status === "UNSUPPORTED" ? (
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
            ) : (
              <Navigation className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            )}
            <div>
              <p className="text-sm font-bold">
                {userLocation.status === "DENIED"
                  ? "Quyền vị trí đang bị tắt trên trình duyệt"
                  : "Bật vị trí để sắp xếp sân theo khoảng cách thực tế"}
              </p>
              <p className="mt-0.5 text-xs opacity-80">
                {userLocation.status === "DENIED"
                  ? "Hãy cho phép vị trí trong cài đặt trình duyệt rồi bấm thử lại. Trong lúc này, hệ thống đang hiển thị các sân nổi bật."
                  : "Chúng tôi chỉ dùng tọa độ hiện tại để tính khoảng cách km tới từng sân quanh bạn."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={userLocation.refreshLocation}
            disabled={userLocation.loading}
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
          >
            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            {userLocation.loading ? "Đang xác định..." : "Bật vị trí của tôi"}
          </button>
        </div>
      )}

      {/* Court Cards Grid */}
      {isLoading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <SkeletonCard key={index} />
          ))}
        </div>
      ) : activeItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <p className="text-base font-bold text-ink">Hiện chưa có sân nào phù hợp</p>
          <p className="mt-1 text-sm text-slate-500">Bạn có thể xem toàn bộ danh sách sân đang mở lịch trên hệ thống.</p>
          <Link
            to="/courts"
            className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700"
          >
            Xem danh sách sân
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {activeItems.map((court, index) => (
            <Reveal key={`${tab}-${court.id}`} delay={index * 0.03}>
              <CourtCard {...toCardProps(court, index, tab === "nearby" && hasLocation)} />
            </Reveal>
          ))}
        </div>
      )}
    </SectionShell>
  );
}
