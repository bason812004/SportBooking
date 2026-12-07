import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  MapPin,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  Trophy,
  Zap
} from "lucide-react";
import { useSportTypes } from "../../../features/courts/hooks/useCourts";
import { localDateKey } from "../../../lib/format";
import { heroImage } from "./homeData";

type PickerName = "location" | "sport" | "time" | null;
type Option = { value: string; label: string; hint?: string };

const locationSuggestions: Option[] = [
  { label: "TP. Hồ Chí Minh", value: "Hồ Chí Minh", hint: "Quận 1, Thủ Đức, Phú Nhuận, Gò Vấp" },
  { label: "Hà Nội", value: "Hà Nội", hint: "Cầu Giấy, Mỹ Đình, Thanh Xuân" },
  { label: "Đà Nẵng", value: "Đà Nẵng", hint: "Hải Châu, Sơn Trà, Ngũ Hành Sơn" },
  { label: "TP. Thủ Đức", value: "Thủ Đức", hint: "Thảo Điền, Sala, Linh Trung" },
  { label: "Quận Phú Nhuận", value: "Phú Nhuận", hint: "Cầu lông, bóng đá, tennis" },
  { label: "Quận Gò Vấp", value: "Gò Vấp", hint: "Cầu lông, pickleball, bóng đá" }
];

const timeOptions: Option[] = [
  { value: "", label: "Mọi khung giờ", hint: "Hiển thị toàn bộ lịch trống" },
  { value: "06:00-09:00", label: "06:00 - 09:00", hint: "Sáng sớm" },
  { value: "09:00-12:00", label: "09:00 - 12:00", hint: "Buổi sáng" },
  { value: "14:00-17:00", label: "14:00 - 17:00", hint: "Buổi chiều" },
  { value: "18:00-22:00", label: "18:00 - 22:00", hint: "Giờ vàng buổi tối" }
];

const quickTagSpecs = [
  { label: "Cầu lông tối nay", match: ["cầu lông", "badminton"], extra: "timeRange=18:00-22:00", fallbackKeyword: "Cầu lông" },
  { label: "Bóng đá sân 7", match: ["bóng đá", "football", "futsal"], extra: "", fallbackKeyword: "Bóng đá" },
  { label: "Pickleball gần đây", match: ["pickleball"], extra: "", fallbackKeyword: "Pickleball" },
  { label: "Tennis cuối tuần", match: ["tennis"], extra: "", fallbackKeyword: "Tennis" }
];

export function HeroSection() {
  const navigate = useNavigate();
  const sportTypes = useSportTypes();
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const [openPicker, setOpenPicker] = useState<PickerName>(null);
  const [keyword, setKeyword] = useState("");
  const [sportType, setSportType] = useState("");
  const [date, setDate] = useState("");
  const [timeRange, setTimeRange] = useState("");
  const todayStr = useMemo(() => localDateKey(), []);

  useEffect(() => {
    if (!openPicker) return;
    function handleOutside(event: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setOpenPicker(null);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenPicker(null);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [openPicker]);

  const sportOptions = useMemo<Option[]>(() => {
    const fromApi = (sportTypes.data ?? []).map((item) => ({
      value: item.value,
      label: item.label,
      hint: "Sân đang mở đặt lịch"
    }));
    return [{ value: "", label: "Tất cả môn thể thao", hint: "Bóng đá, cầu lông, pickleball, tennis..." }, ...fromApi];
  }, [sportTypes.data]);

  const selectedSport = sportOptions.find((item) => item.value === sportType) ?? sportOptions[0];
  const selectedTime = timeOptions.find((item) => item.value === timeRange) ?? timeOptions[0];

  const resolvedQuickTags = useMemo(() => {
    const apiSports = sportTypes.data ?? [];
    return quickTagSpecs.map((spec) => {
      const matched = apiSports.find((s) =>
        spec.match.some((kw) => s.label.toLowerCase().includes(kw) || s.value.toLowerCase().includes(kw))
      );
      const params = new URLSearchParams(spec.extra);
      if (matched) params.set("sportType", matched.value);
      else params.set("keyword", spec.fallbackKeyword);
      return { label: spec.label, query: `?${params.toString()}` };
    });
  }, [sportTypes.data]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOpenPicker(null);
    const params = new URLSearchParams();
    const trimmed = keyword.trim();
    if (trimmed) {
      const matchedSuggestion = locationSuggestions.some(
        (s) => s.value.toLowerCase() === trimmed.toLowerCase() || s.label.toLowerCase() === trimmed.toLowerCase()
      );
      params.set(matchedSuggestion ? "district" : "keyword", trimmed);
    }
    if (sportType) params.set("sportType", sportType);
    if (date) params.set("date", date);
    if (timeRange) params.set("timeRange", timeRange);
    navigate(`/courts${params.toString() ? `?${params.toString()}` : ""}`);
  }

  return (
    <section className="relative overflow-hidden bg-slate-950 text-white">
      {/* Crisp optimized hero backdrop (single image, no infinite animation overhead) */}
      <div className="absolute inset-0">
        <img
          src={heroImage}
          alt="Sân thể thao SportBooking"
          fetchPriority="high"
          decoding="async"
          className="h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950/85 via-slate-950/60 to-emerald-950/55" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,rgba(16,185,129,0.22),transparent_42%)]" />
      </div>

      {/* Compact height fits cleanly above-the-fold on 1366x768 laptops */}
      <div className="relative mx-auto flex min-h-[540px] max-w-7xl flex-col justify-center px-4 py-12 sm:px-6 lg:min-h-[580px] lg:py-16">
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-bold tracking-wide text-emerald-200 backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            Đặt sân thể thao trực tuyến • Xác nhận tức thì
          </span>

          <h1 className="mt-4 text-3xl font-black leading-[1.12] tracking-tight text-white sm:text-5xl lg:text-[54px]">
            Tìm & đặt sân thể thao
            <br />
            <span className="text-emerald-400">chỉ trong vài giây</span>
          </h1>

          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base lg:text-[17px]">
            Kiểm tra chính xác lịch trống từng mặt sân theo thời gian thực, chọn khung giờ phù hợp và thanh toán VietQR an toàn không cần gọi điện hỏi sân.
          </p>
        </div>

        {/* Floating Airbnb/Traveloka Search Card */}
        <div
          ref={searchBoxRef}
          className="relative mt-7 rounded-2xl border border-white/20 bg-white p-2.5 text-ink shadow-[0_24px_60px_-16px_rgba(2,6,23,0.55)] sm:p-3"
        >
          <form onSubmit={submitSearch} className="grid gap-2 lg:grid-cols-[1.35fr_1.05fr_0.9fr_0.95fr_auto] lg:items-center">
            {/* Location / Keyword */}
            <div className="flex h-14 items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 transition focus-within:border-emerald-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-emerald-100">
              <MapPin className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <label htmlFor="hero-location" className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Khu vực / Tên sân
                </label>
                <input
                  id="hero-location"
                  value={keyword}
                  onFocus={() => setOpenPicker("location")}
                  onChange={(event) => {
                    setKeyword(event.target.value);
                    setOpenPicker("location");
                  }}
                  placeholder="Nhập quận, thành phố hoặc tên sân..."
                  className="w-full bg-transparent text-sm font-bold text-ink outline-none placeholder:font-medium placeholder:text-slate-400"
                />
              </div>
            </div>

            {/* Sport Type */}
            <button
              type="button"
              onClick={() => setOpenPicker(openPicker === "sport" ? null : "sport")}
              aria-expanded={openPicker === "sport"}
              className={`flex h-14 w-full items-center gap-3 rounded-xl border px-3.5 text-left transition ${
                openPicker === "sport"
                  ? "border-emerald-500 bg-white ring-2 ring-emerald-100"
                  : "border-slate-200/80 bg-slate-50/70 hover:border-slate-300 hover:bg-white"
              }`}
            >
              <Trophy className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Môn thể thao
                </span>
                <span className="block truncate text-sm font-bold text-ink">{selectedSport.label}</span>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${openPicker === "sport" ? "rotate-180 text-emerald-600" : ""}`}
                aria-hidden="true"
              />
            </button>

            {/* Date */}
            <div className="flex h-14 items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 transition focus-within:border-emerald-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-emerald-100">
              <CalendarDays className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <label htmlFor="hero-date" className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Ngày chơi
                </label>
                <input
                  id="hero-date"
                  type="date"
                  min={todayStr}
                  value={date}
                  onFocus={() => setOpenPicker(null)}
                  onChange={(event) => setDate(event.target.value)}
                  className="w-full bg-transparent text-sm font-bold text-ink outline-none"
                />
              </div>
            </div>

            {/* Time slot */}
            <button
              type="button"
              onClick={() => setOpenPicker(openPicker === "time" ? null : "time")}
              aria-expanded={openPicker === "time"}
              className={`flex h-14 w-full items-center gap-3 rounded-xl border px-3.5 text-left transition ${
                openPicker === "time"
                  ? "border-emerald-500 bg-white ring-2 ring-emerald-100"
                  : "border-slate-200/80 bg-slate-50/70 hover:border-slate-300 hover:bg-white"
              }`}
            >
              <Clock3 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Khung giờ
                </span>
                <span className="block truncate text-sm font-bold text-ink">{selectedTime.label}</span>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${openPicker === "time" ? "rotate-180 text-emerald-600" : ""}`}
                aria-hidden="true"
              />
            </button>

            {/* Primary CTA */}
            <button
              type="submit"
              className="inline-flex h-14 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-extrabold text-white shadow-lg shadow-emerald-700/25 transition hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>Tìm sân ngay</span>
            </button>
          </form>

          {/* Picker Popover */}
          {openPicker && (
            <div className="mt-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
              <p className="px-2 pb-2 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                {openPicker === "location"
                  ? "Khu vực phổ biến"
                  : openPicker === "sport"
                    ? "Chọn môn thể thao"
                    : "Chọn khung giờ chơi"}
              </p>
              <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {(openPicker === "location"
                  ? locationSuggestions
                  : openPicker === "sport"
                    ? sportOptions
                    : timeOptions
                ).map((item) => {
                  const active =
                    openPicker === "location"
                      ? keyword === item.value
                      : openPicker === "sport"
                        ? sportType === item.value
                        : timeRange === item.value;
                  return (
                    <button
                      key={item.value || "all"}
                      type="button"
                      onClick={() => {
                        if (openPicker === "location") setKeyword(item.value);
                        else if (openPicker === "sport") setSportType(item.value);
                        else setTimeRange(item.value);
                        setOpenPicker(null);
                      }}
                      className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition ${
                        active ? "bg-emerald-50 text-emerald-900" : "hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${
                          active ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {active ? <Check className="h-3.5 w-3.5" /> : <MapPin className="h-3.5 w-3.5" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-ink">{item.label}</span>
                        {item.hint && <span className="block truncate text-xs text-slate-500">{item.hint}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Quick Popular Tags */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-300">Gợi ý nhanh:</span>
          {resolvedQuickTags.map((tag) => (
            <button
              key={tag.label}
              type="button"
              onClick={() => navigate(`/courts${tag.query}`)}
              className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-white/95 backdrop-blur-sm transition hover:border-emerald-300/60 hover:bg-emerald-500/25"
            >
              {tag.label}
            </button>
          ))}
        </div>

        {/* Authentic Trust Strip (zero fabricated stats) */}
        <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2.5 border-t border-white/10 pt-5 text-xs font-semibold text-slate-200 sm:text-[13px]">
          <span className="inline-flex items-center gap-2">
            <Zap className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Lịch trống cập nhật tức thì
          </span>
          <span className="inline-flex items-center gap-2">
            <QrCode className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Thanh toán VietQR an toàn
          </span>
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Xác nhận giữ chỗ ngay lập tức
          </span>
        </div>
      </div>
    </section>
  );
}
