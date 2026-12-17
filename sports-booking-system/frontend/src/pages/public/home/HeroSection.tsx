import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Flame,
  MapPin,
  Moon,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Trophy,
  X,
  Zap,
  type LucideIcon
} from "lucide-react";
import { useSportTypes } from "../../../features/courts/hooks/useCourts";
import { localDateKey } from "../../../lib/format";
import { heroImage } from "./homeData";

type PickerName = "location" | "sport" | "date" | "time" | null;
type LocationOption = { value: string; label: string; hint: string };
type TimeOption = { value: string; label: string; hint: string; icon: LucideIcon; popular?: boolean };
type SportMeta = { key: string; hint: string };

const locationSuggestions: LocationOption[] = [
  { label: "TP. Hồ Chí Minh", value: "Hồ Chí Minh", hint: "Quận 1, Thủ Đức, Phú Nhuận, Gò Vấp" },
  { label: "Hà Nội", value: "Hà Nội", hint: "Cầu Giấy, Mỹ Đình, Thanh Xuân" },
  { label: "Đà Nẵng", value: "Đà Nẵng", hint: "Hải Châu, Sơn Trà, Ngũ Hành Sơn" },
  { label: "TP. Thủ Đức", value: "Thủ Đức", hint: "Thảo Điền, Sala, Linh Trung" },
  { label: "Quận Phú Nhuận", value: "Phú Nhuận", hint: "Cầu lông, bóng đá, tennis" },
  { label: "Quận Gò Vấp", value: "Gò Vấp", hint: "Cầu lông, pickleball, bóng đá" }
];

const timeOptions: TimeOption[] = [
  { value: "06:00-09:00", label: "06:00 – 09:00", hint: "Sáng sớm", icon: Sunrise },
  { value: "09:00-12:00", label: "09:00 – 12:00", hint: "Buổi sáng", icon: Sun },
  { value: "14:00-17:00", label: "14:00 – 17:00", hint: "Buổi chiều", icon: Sunset },
  { value: "18:00-22:00", label: "18:00 – 22:00", hint: "Buổi tối", icon: Moon, popular: true }
];

const quickTagSpecs = [
  { label: "Cầu lông tối nay", match: ["cầu lông", "badminton"], extra: "timeRange=18:00-22:00", fallbackKeyword: "Cầu lông" },
  { label: "Bóng đá sân 7", match: ["bóng đá", "football", "futsal"], extra: "", fallbackKeyword: "Bóng đá" },
  { label: "Pickleball gần đây", match: ["pickleball"], extra: "", fallbackKeyword: "Pickleball" },
  { label: "Tennis cuối tuần", match: ["tennis"], extra: "", fallbackKeyword: "Tennis" }
];

const WEEKDAY_HEADERS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const WEEKDAY_SHORT_VI = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

function resolveSportMeta(value: string, label: string): SportMeta {
  const s = `${value} ${label}`.toLowerCase();
  if (s.includes("lông") || s.includes("badminton")) return { key: "badminton", hint: "Thảm trong nhà" };
  if (s.includes("đá") || s.includes("football") || s.includes("futsal")) return { key: "football", hint: "Sân 5 · Sân 7" };
  if (s.includes("pickleball")) return { key: "pickleball", hint: "Ngoài trời · Mái che" };
  if (s.includes("tennis")) return { key: "tennis", hint: "Sân cứng · Đèn đêm" };
  if (s.includes("rổ") || s.includes("basketball")) return { key: "basketball", hint: "Nửa sân · Toàn sân" };
  if (s.includes("chuyền") || s.includes("volleyball")) return { key: "volleyball", hint: "Trong nhà · Ngoài trời" };
  return { key: "other", hint: "Đặt lịch trực tuyến" };
}

function SportGlyph({ sportKey, className = "h-[18px] w-[18px]" }: { sportKey: string; className?: string }) {
  switch (sportKey) {
    case "football":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" />
          <polygon points="12 7.5 16 10.4 14.5 15 9.5 15 8 10.4" />
          <path d="M12 2.5v5M16 10.4l4.8-1.5M14.5 15l3 4.3M9.5 15l-3 4.3M8 10.4 3.2 8.9" />
        </svg>
      );
    case "badminton":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M6.5 17.5a3 3 0 0 0 4.2 0l1.3-1.3-4.2-4.2-1.3 1.3a3 3 0 0 0 0 4.2Z" />
          <path d="M12 16.2 20 8.5l-4.5-4.5-7.7 8" />
          <path d="M10.4 10.4 17 5.5M13.6 13.6l4.9-6.6" />
        </svg>
      );
    case "pickleball":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="6" y="2.5" width="10" height="12.5" rx="4.5" />
          <path d="M11 15v6.5" />
          <circle cx="18.5" cy="17.5" r="2.75" />
          <circle cx="10" cy="7.5" r="0.7" fill="currentColor" stroke="none" />
          <circle cx="12.5" cy="10" r="0.7" fill="currentColor" stroke="none" />
        </svg>
      );
    case "tennis":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" />
          <path d="M4.8 6.5a8.5 8.5 0 0 1 0 11" />
          <path d="M19.2 6.5a8.5 8.5 0 0 0 0 11" />
        </svg>
      );
    case "basketball":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" />
          <path d="M2.5 12h19M12 2.5v19" />
          <path d="M5.2 5.4c3.5 3.6 3.5 9.6 0 13.2M18.8 5.4c-3.5 3.6-3.5 9.6 0 13.2" />
        </svg>
      );
    case "volleyball":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" />
          <path d="M12 12c-2.5-3.2-2.2-6.8.5-9.4" />
          <path d="M12 12c4-.8 7.2.7 9.1 3.7" />
          <path d="M12 12c-1.5 3.8-4.5 6-8.3 6" />
          <path d="M7.2 4.6c2.6 2 4.4 4.5 4.8 7.4" />
        </svg>
      );
    default:
      return <Trophy className={className} aria-hidden="true" />;
  }
}

function addDays(base: Date, days: number) {
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  return next;
}

function nextWeekendDate(base: Date) {
  const day = base.getDay(); // 0 = Sun, 6 = Sat
  const diff = day === 6 ? 0 : day === 0 ? 6 : 6 - day;
  return addDays(base, diff);
}

function parseDateKey(key: string): Date | null {
  if (!key) return null;
  const [y, m, d] = key.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function formatDateDisplayVi(key: string, todayKey: string, tomorrowKey: string): string {
  if (!key) return "Chọn ngày";
  const parsed = parseDateKey(key);
  if (!parsed) return "Chọn ngày";
  const dd = String(parsed.getDate()).padStart(2, "0");
  const mm = String(parsed.getMonth() + 1).padStart(2, "0");
  if (key === todayKey) return `Hôm nay, ${dd}/${mm}`;
  if (key === tomorrowKey) return `Ngày mai, ${dd}/${mm}`;
  return `${WEEKDAY_SHORT_VI[parsed.getDay()]}, ${dd}/${mm}/${parsed.getFullYear()}`;
}

function buildCalendarDays(year: number, month: number) {
  const firstDay = new Date(year, month, 1);
  const offset = (firstDay.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<{ date: Date; key: string } | null> = [];
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    const d = new Date(year, month, day);
    cells.push({ date: d, key: localDateKey(d) });
  }
  return cells;
}

export function HeroSection() {
  const navigate = useNavigate();
  const sportTypes = useSportTypes();
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const [openPicker, setOpenPicker] = useState<PickerName>(null);
  const [keyword, setKeyword] = useState("");
  const [sportType, setSportType] = useState("");
  const [date, setDate] = useState("");
  const [timeRange, setTimeRange] = useState("");

  const now = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => localDateKey(now), [now]);
  const tomorrowStr = useMemo(() => localDateKey(addDays(now, 1)), [now]);
  const weekendStr = useMemo(() => localDateKey(nextWeekendDate(now)), [now]);

  const [calendarCursor, setCalendarCursor] = useState(() => ({
    year: now.getFullYear(),
    month: now.getMonth()
  }));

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

  const sportItems = useMemo(() => {
    return (sportTypes.data ?? []).map((item) => {
      const meta = resolveSportMeta(item.value, item.label);
      return {
        value: item.value,
        label: item.label,
        hint: meta.hint,
        sportKey: meta.key
      };
    });
  }, [sportTypes.data]);

  const selectedSport = sportItems.find((item) => item.value === sportType) ?? null;
  const selectedTime = timeOptions.find((item) => item.value === timeRange) ?? null;

  const filteredLocations = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    if (!q) return locationSuggestions;
    return locationSuggestions.filter(
      (loc) =>
        loc.label.toLowerCase().includes(q) ||
        loc.value.toLowerCase().includes(q) ||
        loc.hint.toLowerCase().includes(q)
    );
  }, [keyword]);

  const calendarCells = useMemo(
    () => buildCalendarDays(calendarCursor.year, calendarCursor.month),
    [calendarCursor.year, calendarCursor.month]
  );

  const canGoPrevMonth =
    calendarCursor.year > now.getFullYear() ||
    (calendarCursor.year === now.getFullYear() && calendarCursor.month > now.getMonth());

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

  function openDatePicker() {
    if (openPicker === "date") {
      setOpenPicker(null);
      return;
    }
    const target = parseDateKey(date) ?? now;
    setCalendarCursor({ year: target.getFullYear(), month: target.getMonth() });
    setOpenPicker("date");
  }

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

  function shiftMonth(delta: number) {
    setCalendarCursor((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  }

  return (
    <section className="relative z-20 bg-slate-950 text-white">
      {/* Backdrop clipped inside its own wrapper so floating search popovers never clip or cause layout shift */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <img
          src={heroImage}
          alt="Sân thể thao SportBooking"
          fetchPriority="high"
          decoding="async"
          className="h-full w-full object-cover object-[65%_22%]"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/92 via-slate-950/72 to-slate-950/35" />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-transparent to-slate-950/35" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_16%_20%,rgba(16,185,129,0.22),transparent_44%)]" />
      </div>

      {/* Compact height fits cleanly above-the-fold on 1366x768 laptops */}
      <div className="relative mx-auto flex min-h-[540px] max-w-7xl flex-col justify-center px-4 py-12 sm:px-6 lg:min-h-[580px] lg:py-16">
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-emerald-200 backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
            Đặt sân thể thao trực tuyến · Minh bạch 24/7
          </span>

          <h1 className="mt-4 text-3xl font-black leading-[1.12] tracking-tight text-white sm:text-5xl lg:text-[54px]">
            Tìm & đặt sân thể thao
            <br />
            <span className="text-emerald-400">chỉ trong vài giây</span>
          </h1>

          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-200/95 sm:text-base lg:text-[17px]">
            Kiểm tra chính xác lịch trống từng mặt sân theo thời gian thực, chọn khung giờ phù hợp và thanh toán VietQR an toàn không cần gọi điện hỏi sân.
          </p>
        </div>

        {/* Unified High-Craft Search Dock (no double-boxing, zero CLS popovers) */}
        <div
          ref={searchBoxRef}
          className="relative mt-7 rounded-2xl bg-white p-2 text-ink shadow-[0_24px_60px_-14px_rgba(2,6,23,0.68)] ring-1 ring-white/25"
        >
          <form
            onSubmit={submitSearch}
            className="grid gap-1.5 lg:grid-cols-[1.45fr_1.05fr_0.95fr_0.95fr_auto] lg:items-center lg:gap-0"
          >
            {/* 1. Location / Keyword */}
            <div className="relative">
              <div
                className={`flex h-14 items-center gap-3 rounded-xl px-3.5 transition ${
                  openPicker === "location"
                    ? "bg-emerald-50/70 ring-2 ring-emerald-500/90"
                    : "hover:bg-slate-100/80 focus-within:bg-emerald-50/60 focus-within:ring-2 focus-within:ring-emerald-500/90"
                }`}
              >
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg transition ${
                    openPicker === "location" || keyword ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <label htmlFor="hero-location" className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Khu vực / Tên sân
                  </label>
                  <input
                    id="hero-location"
                    value={keyword}
                    autoComplete="off"
                    onFocus={() => setOpenPicker("location")}
                    onChange={(event) => {
                      setKeyword(event.target.value);
                      setOpenPicker("location");
                    }}
                    placeholder="Quận, thành phố hoặc tên sân..."
                    className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none placeholder:font-medium placeholder:text-slate-400"
                  />
                </div>
                {keyword && (
                  <button
                    type="button"
                    aria-label="Xóa từ khóa tìm kiếm"
                    onClick={() => setKeyword("")}
                    className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-slate-400 transition hover:bg-slate-200/80 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Anchored Location Popover */}
              {openPicker === "location" && (
                <div
                  role="listbox"
                  aria-label="Khu vực phổ biến"
                  className="absolute inset-x-0 top-[calc(100%+12px)] z-50 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-[0_24px_54px_-12px_rgba(15,23,42,0.28)] sm:w-[440px] lg:left-0"
                >
                  <div className="flex items-center justify-between px-2 pb-2.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      Khu vực phổ biến
                    </span>
                    {keyword && (
                      <button
                        type="button"
                        onClick={() => setKeyword("")}
                        className="text-xs font-semibold text-emerald-700 hover:underline"
                      >
                        Xóa bộ lọc
                      </button>
                    )}
                  </div>
                  {filteredLocations.length > 0 ? (
                    <div className="grid gap-1 sm:grid-cols-2">
                      {filteredLocations.map((loc) => {
                        const active = keyword.trim().toLowerCase() === loc.value.toLowerCase();
                        return (
                          <button
                            key={loc.value}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onClick={() => {
                              setKeyword(loc.value);
                              setOpenPicker(null);
                            }}
                            className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition ${
                              active
                                ? "bg-emerald-50 text-emerald-950 ring-1 ring-emerald-500/40"
                                : "hover:bg-slate-50"
                            }`}
                          >
                            <span
                              className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                                active ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {active ? <Check className="h-4 w-4" /> : <MapPin className="h-4 w-4" />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-bold text-slate-900">{loc.label}</span>
                              <span className="block truncate text-xs text-slate-500">{loc.hint}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setOpenPicker(null)}
                      className="flex w-full items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5 text-left text-sm font-semibold text-slate-700 transition hover:bg-emerald-50 hover:text-emerald-800"
                    >
                      <Search className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                      <span>
                        Tìm sân theo từ khóa <strong className="text-slate-900">&ldquo;{keyword.trim()}&rdquo;</strong>
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* 2. Sport Type */}
            <div className="relative lg:border-l lg:border-slate-200/80 lg:pl-1.5">
              <button
                type="button"
                onClick={() => setOpenPicker(openPicker === "sport" ? null : "sport")}
                aria-expanded={openPicker === "sport"}
                aria-haspopup="listbox"
                className={`flex h-14 w-full items-center gap-3 rounded-xl px-3.5 text-left transition ${
                  openPicker === "sport"
                    ? "bg-emerald-50/70 ring-2 ring-emerald-500/90"
                    : "hover:bg-slate-100/80"
                }`}
              >
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg transition ${
                    openPicker === "sport" || selectedSport
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {selectedSport ? (
                    <SportGlyph sportKey={selectedSport.sportKey} className="h-4 w-4" />
                  ) : (
                    <Trophy className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Môn thể thao
                  </span>
                  <span className="block truncate text-sm font-bold text-slate-900">
                    {selectedSport ? selectedSport.label : "Tất cả môn"}
                  </span>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                    openPicker === "sport" ? "rotate-180 text-emerald-600" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>

              {/* Anchored Symmetric Sport Popover (zero orphan row, sport-specific icons) */}
              {openPicker === "sport" && (
                <div
                  role="listbox"
                  aria-label="Chọn môn thể thao"
                  className="absolute inset-x-0 top-[calc(100%+12px)] z-50 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-[0_24px_54px_-12px_rgba(15,23,42,0.28)] sm:w-[480px] lg:left-1/2 lg:w-[540px] lg:-translate-x-1/2"
                >
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      Chọn môn thể thao
                    </span>
                    <button
                      type="button"
                      role="option"
                      aria-selected={!sportType}
                      onClick={() => {
                        setSportType("");
                        setOpenPicker(null);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition ${
                        !sportType
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
                      }`}
                    >
                      {!sportType && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                      Tất cả môn
                    </button>
                  </div>

                  {sportItems.length > 0 ? (
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {sportItems.map((item) => {
                        const active = sportType === item.value;
                        return (
                          <button
                            key={item.value}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onClick={() => {
                              setSportType(item.value);
                              setOpenPicker(null);
                            }}
                            className={`group relative flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                              active
                                ? "border-emerald-500 bg-emerald-50/85 shadow-sm ring-1 ring-emerald-500/20"
                                : "border-slate-200/70 bg-white hover:border-emerald-300 hover:bg-emerald-50/35"
                            }`}
                          >
                            <span
                              className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg transition ${
                                active
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-100 text-slate-600 group-hover:bg-emerald-100 group-hover:text-emerald-700"
                              }`}
                            >
                              <SportGlyph sportKey={item.sportKey} className="h-[18px] w-[18px]" />
                            </span>
                            <span className="min-w-0 flex-1 pr-2">
                              <span className="block truncate text-sm font-bold text-slate-900">{item.label}</span>
                              <span className="block truncate text-[11px] font-medium text-slate-500">{item.hint}</span>
                            </span>
                            {active && (
                              <span className="absolute right-2 top-2 grid h-4 w-4 place-items-center rounded-full bg-emerald-600 text-white">
                                <Check className="h-2.5 w-2.5" aria-hidden="true" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="py-6 text-center text-xs font-medium text-slate-500">Đang tải danh mục môn thể thao...</p>
                  )}
                </div>
              )}
            </div>

            {/* 3. Vietnamese Date Picker (eliminates ugly English mm/dd/yyyy & duplicate calendar icons) */}
            <div className="relative lg:border-l lg:border-slate-200/80 lg:pl-1.5">
              <button
                type="button"
                onClick={openDatePicker}
                aria-expanded={openPicker === "date"}
                aria-haspopup="dialog"
                className={`flex h-14 w-full items-center gap-3 rounded-xl px-3.5 text-left transition ${
                  date ? "pr-9" : ""
                } ${
                  openPicker === "date"
                    ? "bg-emerald-50/70 ring-2 ring-emerald-500/90"
                    : "hover:bg-slate-100/80"
                }`}
              >
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg transition ${
                    openPicker === "date" || date ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Ngày chơi
                  </span>
                  <span className={`block truncate text-sm ${date ? "font-bold text-slate-900" : "font-medium text-slate-400"}`}>
                    {formatDateDisplayVi(date, todayStr, tomorrowStr)}
                  </span>
                </div>
                {!date && (
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                      openPicker === "date" ? "rotate-180 text-emerald-600" : ""
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>
              {date && (
                <button
                  type="button"
                  aria-label="Xóa ngày đã chọn"
                  onClick={() => setDate("")}
                  className="absolute right-2.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-slate-400 transition hover:bg-slate-200/80 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}

              {/* Anchored Vietnamese Calendar Popover */}
              {openPicker === "date" && (
                <div
                  role="dialog"
                  aria-label="Chọn ngày chơi"
                  className="absolute inset-x-0 top-[calc(100%+12px)] z-50 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-[0_24px_54px_-12px_rgba(15,23,42,0.28)] sm:w-[320px] lg:left-1/2 lg:-translate-x-1/2"
                >
                  {/* Quick presets */}
                  <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-3">
                    {[
                      { label: "Hôm nay", key: todayStr },
                      { label: "Ngày mai", key: tomorrowStr },
                      { label: "Cuối tuần", key: weekendStr }
                    ].map((preset) => {
                      const active = date === preset.key;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setDate(preset.key);
                            setOpenPicker(null);
                          }}
                          className={`rounded-full px-2.5 py-1 text-xs font-bold transition ${
                            active
                              ? "bg-emerald-600 text-white shadow-sm"
                              : "bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-800"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                    {date && (
                      <button
                        type="button"
                        onClick={() => {
                          setDate("");
                          setOpenPicker(null);
                        }}
                        className="ml-auto text-xs font-semibold text-slate-500 hover:text-slate-800"
                      >
                        Bất kỳ
                      </button>
                    )}
                  </div>

                  {/* Month navigation */}
                  <div className="mt-3 flex items-center justify-between px-1">
                    <button
                      type="button"
                      disabled={!canGoPrevMonth}
                      aria-label="Tháng trước"
                      onClick={() => shiftMonth(-1)}
                      className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span className="text-sm font-extrabold text-slate-900">
                      Tháng {calendarCursor.month + 1}, {calendarCursor.year}
                    </span>
                    <button
                      type="button"
                      aria-label="Tháng sau"
                      onClick={() => shiftMonth(1)}
                      className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 transition hover:bg-slate-100"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Weekday header */}
                  <div className="mt-2 grid grid-cols-7 gap-1 text-center">
                    {WEEKDAY_HEADERS.map((wd) => (
                      <span key={wd} className="py-1 text-[11px] font-bold text-slate-400">
                        {wd}
                      </span>
                    ))}
                    {calendarCells.map((cell, idx) => {
                      if (!cell) return <span key={`empty-${idx}`} />;
                      const isPast = cell.key < todayStr;
                      const isToday = cell.key === todayStr;
                      const isSelected = cell.key === date;
                      return (
                        <button
                          key={cell.key}
                          type="button"
                          disabled={isPast}
                          onClick={() => {
                            setDate(cell.key);
                            setOpenPicker(null);
                          }}
                          className={`grid h-9 w-full place-items-center rounded-lg text-xs font-bold transition ${
                            isSelected
                              ? "bg-emerald-600 text-white shadow-sm"
                              : isPast
                                ? "cursor-not-allowed text-slate-300"
                                : isToday
                                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-400 hover:bg-emerald-100"
                                  : "text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {cell.date.getDate()}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 4. Time slot */}
            <div className="relative lg:border-l lg:border-slate-200/80 lg:pl-1.5">
              <button
                type="button"
                onClick={() => setOpenPicker(openPicker === "time" ? null : "time")}
                aria-expanded={openPicker === "time"}
                aria-haspopup="listbox"
                className={`flex h-14 w-full items-center gap-3 rounded-xl px-3.5 text-left transition ${
                  openPicker === "time"
                    ? "bg-emerald-50/70 ring-2 ring-emerald-500/90"
                    : "hover:bg-slate-100/80"
                }`}
              >
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg transition ${
                    openPicker === "time" || selectedTime
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {selectedTime ? (
                    <selectedTime.icon className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Clock3 className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Khung giờ
                  </span>
                  <span className="block truncate text-sm font-bold text-slate-900">
                    {selectedTime ? selectedTime.label : "Mọi khung giờ"}
                  </span>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                    openPicker === "time" ? "rotate-180 text-emerald-600" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>

              {/* Anchored Time Slot Popover */}
              {openPicker === "time" && (
                <div
                  role="listbox"
                  aria-label="Chọn khung giờ chơi"
                  className="absolute inset-x-0 top-[calc(100%+12px)] z-50 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-[0_24px_54px_-12px_rgba(15,23,42,0.28)] sm:w-[360px] lg:left-auto lg:right-0"
                >
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      Khung giờ chơi
                    </span>
                    <button
                      type="button"
                      role="option"
                      aria-selected={!timeRange}
                      onClick={() => {
                        setTimeRange("");
                        setOpenPicker(null);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition ${
                        !timeRange
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
                      }`}
                    >
                      {!timeRange && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                      Mọi khung giờ
                    </button>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {timeOptions.map((item) => {
                      const active = timeRange === item.value;
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.value}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            setTimeRange(item.value);
                            setOpenPicker(null);
                          }}
                          className={`group relative flex flex-col gap-1.5 rounded-xl border p-3 text-left transition ${
                            active
                              ? "border-emerald-500 bg-emerald-50/85 shadow-sm ring-1 ring-emerald-500/20"
                              : "border-slate-200/70 bg-white hover:border-emerald-300 hover:bg-emerald-50/35"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span
                              className={`grid h-8 w-8 place-items-center rounded-lg transition ${
                                active
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-100 text-slate-600 group-hover:bg-emerald-100 group-hover:text-emerald-700"
                              }`}
                            >
                              <Icon className="h-4 w-4" aria-hidden="true" />
                            </span>
                            {item.popular && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200/80">
                                <Flame className="h-2.5 w-2.5" aria-hidden="true" />
                                Giờ vàng
                              </span>
                            )}
                          </div>
                          <div>
                            <span className="block text-sm font-extrabold text-slate-900">{item.label}</span>
                            <span className="block text-xs font-medium text-slate-500">{item.hint}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 5. Primary CTA */}
            <div className="lg:pl-2">
              <button
                type="submit"
                className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-extrabold text-white shadow-lg shadow-emerald-700/25 transition hover:bg-emerald-700 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 lg:w-auto"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                <span>Tìm sân ngay</span>
              </button>
            </div>
          </form>
        </div>

        {/* Quick Popular Tags */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-300">Gợi ý nhanh:</span>
          {resolvedQuickTags.map((tag) => (
            <button
              key={tag.label}
              type="button"
              onClick={() => navigate(`/courts${tag.query}`)}
              className="rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition hover:border-emerald-300/60 hover:bg-emerald-500/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              {tag.label}
            </button>
          ))}
        </div>

        {/* Authentic Trust Strip */}
        <div className="mt-7 flex flex-wrap items-center gap-x-7 gap-y-2.5 border-t border-white/15 pt-5 text-xs font-semibold text-slate-200 sm:text-[13px]">
          <span className="inline-flex items-center gap-2">
            <Zap className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Lịch trống cập nhật realtime
          </span>
          <span className="inline-flex items-center gap-2">
            <QrCode className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Thanh toán VietQR tự động
          </span>
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Giữ chỗ chống trùng lịch
          </span>
        </div>
      </div>
    </section>
  );
}
