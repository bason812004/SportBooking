import { Link } from "react-router-dom";
import { Star } from "lucide-react";
import type { WeeklyScheduleSlot } from "../../../types/api";
import { bookingSelectionPath } from "./CourtDetailBookingSidePanel";

export function StickyBookingBar({
  courtId,
  price,
  rating,
  selectedDate,
  selectedSlots
}: {
  courtId: string;
  price: number;
  rating: number | string;
  selectedDate: string;
  selectedSlots: WeeklyScheduleSlot[];
}) {
  const disabled = selectedSlots.length === 0;

  return (
    <div className="sticky top-[68px] z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 sm:gap-4">
          <p className="text-base font-black text-emerald-600 sm:text-xl">Từ {price.toLocaleString("vi-VN")}đ</p>
          <p className="inline-flex items-center gap-1 text-sm font-black text-amber-600 sm:text-base">
            <Star className="h-4 w-4 fill-amber-400" aria-hidden="true" /> {rating}
          </p>
          <p className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold sm:px-3 sm:text-sm">
            {selectedDate} • {selectedSlots.length || 0} khung giờ
          </p>
        </div>
        {disabled ? (
          <button
            disabled
            className="w-full rounded-xl bg-slate-200 px-4 py-2.5 text-sm font-black text-slate-500 sm:w-auto sm:rounded-2xl sm:px-5 sm:py-3 sm:text-base"
          >
            Chọn khung giờ
          </button>
        ) : (
          <Link
            to={bookingSelectionPath(courtId, selectedSlots)}
            className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-center text-sm font-black text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:w-auto sm:rounded-2xl sm:px-5 sm:py-3 sm:text-base"
          >
            Đặt ngay
          </Link>
        )}
      </div>
    </div>
  );
}