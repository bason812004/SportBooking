import { memo, useEffect, useState } from "react";
import { ArrowRight, MapPin, Star } from "lucide-react";
import { Link } from "react-router-dom";
import { getSportFallbackImages } from "../../../lib/courtImages";

export type CourtCardProps = {
  id: string;
  name: string;
  image: string;
  area: string;
  sportLabel?: string;
  distance?: string;
  price: string;
  rating?: number | string | null;
  reviewCount?: number;
  surfaceCount?: number;
  badge?: string;
  /** Optional legacy props preserved for unused components */
  bookings?: number | string;
  fillRate?: string;
};

export const CourtCard = memo(function CourtCard({
  id,
  name,
  image,
  area,
  sportLabel,
  distance,
  price,
  rating,
  reviewCount,
  surfaceCount,
  badge
}: CourtCardProps) {
  const sportFallback = getSportFallbackImages(`${sportLabel ?? ""} ${name}`, id)[0];
  const [imgSrc, setImgSrc] = useState(image || sportFallback);
  useEffect(() => {
    setImgSrc(image || sportFallback);
  }, [image, sportFallback]);
  const numericRating = rating != null ? Number(rating) : 0;
  const hasRating = Number.isFinite(numericRating) && numericRating > 0;
  const topLeftLabel = sportLabel || badge;

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-emerald-200 hover:shadow-xl hover:shadow-slate-900/10">
      <Link to={`/courts/${id}`} className="flex h-full flex-col focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
        {/* Image Frame (fixed 4:3) */}
        <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden bg-slate-100">
          <img
            src={imgSrc}
            alt={name}
            loading="lazy"
            decoding="async"
            onError={() => {
              if (imgSrc !== sportFallback) setImgSrc(sportFallback);
            }}
            className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105"
          />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-slate-950/40 to-transparent" />

          {topLeftLabel && (
            <span className="absolute left-3 top-3 inline-flex items-center rounded-full bg-slate-950/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
              {topLeftLabel}
            </span>
          )}

          <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-ink shadow-sm backdrop-blur-sm">
            <Star
              className={`h-3.5 w-3.5 ${hasRating ? "fill-amber-400 text-amber-400" : "text-slate-300"}`}
              aria-hidden="true"
            />
            {hasRating ? numericRating.toFixed(1) : "Mới"}
            {hasRating && reviewCount && reviewCount > 0 ? (
              <span className="font-medium text-slate-400">({reviewCount})</span>
            ) : null}
          </span>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col p-4">
          <h3 className="line-clamp-1 text-[15.5px] font-bold text-ink transition-colors group-hover:text-emerald-700">
            {name}
          </h3>

          <div className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <span className="line-clamp-1 flex-1">{area || "Đang cập nhật khu vực"}</span>
            {distance && (
              <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                {distance}
              </span>
            )}
          </div>

          {surfaceCount && surfaceCount > 0 ? (
            <p className="mt-1.5 text-[11.5px] font-medium text-slate-400">
              {surfaceCount} sân thi đấu đang mở lịch
            </p>
          ) : null}

          <div className="mt-auto pt-3.5">
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <div className="min-w-0">
                <p className="truncate text-[14.5px] font-extrabold text-emerald-700">
                  {price}
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-emerald-700 transition-transform duration-150 group-hover:translate-x-0.5">
                Đặt ngay
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </Link>
    </article>
  );
});
