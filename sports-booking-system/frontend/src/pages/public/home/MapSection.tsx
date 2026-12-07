import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, MapPin, Star } from "lucide-react";
import { useCourts } from "../../../features/courts/hooks/useCourts";
import { courtAddress, courtArea } from "../../../lib/format";
import { courtImageFallbacks } from "./homeData";
import { Reveal, SectionShell } from "./homeUtils";

export function MapSection() {
  const courts = useCourts({ limit: 24 });
  const items = useMemo(() => (courts.data?.items ?? []).slice(0, 4), [courts.data?.items]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedId && items.length > 0) {
      setSelectedId(items[0].id);
    }
  }, [items, selectedId]);

  const activeCourt = items.find((item) => item.id === selectedId) ?? items[0];

  const mapQuery = useMemo(() => {
    if (!activeCourt) return "sân thể thao Hồ Chí Minh";
    if (activeCourt.latitude && activeCourt.longitude) {
      return `${activeCourt.latitude},${activeCourt.longitude}`;
    }
    return `${activeCourt.name} ${courtAddress(activeCourt)}`;
  }, [activeCourt]);

  return (
    <SectionShell
      eyebrow="Bản đồ sân"
      title="Xem vị trí sân trực quan theo khu vực"
      description="Chọn một cơ sở bên trái để xem nhanh vị trí trên bản đồ và kiểm tra lịch trống ngay."
      className="bg-field"
      action={
        <Link
          to="/courts"
          className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700 transition hover:text-emerald-800"
        >
          Mở tìm kiếm nâng cao
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[380px_1fr] lg:items-stretch">
        {/* Left: Interactive Court List */}
        <div className="flex flex-col gap-2.5">
          {courts.isLoading ? (
            Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-[92px] animate-pulse rounded-2xl border border-slate-200 bg-white" />
            ))
          ) : items.length === 0 ? (
            <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
              Danh sách sân theo khu vực đang được cập nhật.
            </div>
          ) : (
            items.map((court, index) => {
              const isSelected = activeCourt?.id === court.id;
              const priceLabel =
                court.minPrice && Number(court.minPrice) > 0
                  ? `Từ ${Number(court.minPrice).toLocaleString("vi-VN")}đ/giờ`
                  : "Xem bảng giá";

              return (
                <div
                  key={court.id}
                  onClick={() => setSelectedId(court.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelectedId(court.id);
                    }
                  }}
                  className={`group flex cursor-pointer items-center gap-3 rounded-2xl border p-2.5 text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                    isSelected
                      ? "border-emerald-500 bg-white shadow-md ring-1 ring-emerald-500/20"
                      : "border-slate-200/90 bg-white hover:border-emerald-300 hover:shadow-sm"
                  }`}
                >
                  <img
                    src={court.images?.[0]?.imageUrl || courtImageFallbacks[index % courtImageFallbacks.length]}
                    alt={court.name}
                    loading="lazy"
                    decoding="async"
                    className="h-[72px] w-[88px] shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate text-sm font-bold text-ink group-hover:text-emerald-700">
                        {court.name}
                      </h3>
                      {court.averageRating ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-bold text-amber-600">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                          {Number(court.averageRating).toFixed(1)}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-500">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                      <span className="truncate">{courtArea(court)}</span>
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-emerald-700">{priceLabel}</span>
                      <Link
                        to={`/courts/${court.id}`}
                        onClick={(event) => event.stopPropagation()}
                        className="text-xs font-bold text-slate-700 underline-offset-2 hover:text-emerald-700 hover:underline"
                      >
                        Đặt sân →
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right: Clean Map Preview synced to selected court */}
        <Reveal className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
          <div className="relative h-[340px] w-full flex-1 bg-slate-100 lg:min-h-[400px]">
            <iframe
              key={mapQuery}
              title={activeCourt ? `Vị trí ${activeCourt.name}` : "Bản đồ sân thể thao"}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="h-full w-full border-0"
              src={`https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed`}
            />
          </div>
          {activeCourt && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink">{activeCourt.name}</p>
                <p className="truncate text-xs text-slate-500">{courtAddress(activeCourt)}</p>
              </div>
              <Link
                to={`/courts/${activeCourt.id}`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700"
              >
                Xem lịch trống
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
        </Reveal>
      </div>
    </SectionShell>
  );
}
