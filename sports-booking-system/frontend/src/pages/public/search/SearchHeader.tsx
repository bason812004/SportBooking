import { MapPin, Search } from "lucide-react";

export function SearchHeader({
  keyword,
  district,
  onKeywordChange,
  onDistrictChange,
  onSearch
}: {
  keyword: string;
  district: string;
  onKeywordChange: (value: string) => void;
  onDistrictChange: (value: string) => void;
  onSearch?: () => void;
}) {
  return (
    <div className="border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur lg:sticky lg:top-[68px] lg:z-20">
      <div className="mx-auto max-w-[1600px] px-3 py-3 sm:px-4 sm:py-4">
        <div className="grid gap-2.5 rounded-2xl border border-slate-200 bg-white p-2.5 sm:gap-3 sm:rounded-[1.5rem] sm:p-3 lg:grid-cols-[1.4fr_1fr_auto]">
          <label className="flex min-h-12 items-center gap-3 rounded-xl bg-slate-50 px-3.5 sm:min-h-14 sm:rounded-2xl sm:px-4">
            <Search className="h-5 w-5 shrink-0 text-[#0f766e]" aria-hidden="true" />
            <input
              value={keyword}
              onChange={(event) => onKeywordChange(event.target.value)}
              placeholder="Tìm kiếm tên sân, địa điểm..."
              className="min-w-0 w-full bg-transparent text-sm font-semibold outline-none sm:text-base"
            />
          </label>
          <label className="flex min-h-12 items-center gap-3 rounded-xl bg-slate-50 px-3.5 sm:min-h-14 sm:rounded-2xl sm:px-4">
            <MapPin className="h-5 w-5 shrink-0 text-[#0f766e]" aria-hidden="true" />
            <input
              value={district}
              onChange={(event) => onDistrictChange(event.target.value)}
              placeholder="Phường/Xã, thành phố"
              className="min-w-0 w-full bg-transparent text-sm font-semibold outline-none sm:text-base"
            />
          </label>
          <button
            type="button"
            aria-label="Tìm kiếm sân"
            onClick={onSearch}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0f766e] px-6 text-sm font-black text-white transition hover:bg-[#115e59] focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 sm:min-h-14 sm:rounded-2xl sm:text-base"
          >
            <Search className="h-5 w-5" aria-hidden="true" />
            Tìm kiếm
          </button>
        </div>
      </div>
    </div>
  );
}
