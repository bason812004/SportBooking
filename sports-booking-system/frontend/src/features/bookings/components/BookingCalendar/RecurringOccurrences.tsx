import clsx from "clsx";
import { useTranslation } from "react-i18next";
import { CalendarClock, Loader2, Repeat } from "lucide-react";
import type { RecurringOccurrence } from "../../api/bookingApi";
import type { Language } from "./utils";

export const REPEAT_WEEK_OPTIONS = [2, 3, 4] as const;

const DAY_LABELS: Record<Language, string[]> = {
  vi: ["CN", "T2", "T3", "T4", "T5", "T6", "T7"],
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
};

function occurrenceLabel(date: string, language: Language) {
  const day = new Date(`${date}T00:00:00`);
  return `${DAY_LABELS[language][day.getDay()]} ${String(day.getDate()).padStart(2, "0")}/${String(day.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * The "repeat weekly" switch and, once on, every occurrence the server checked: free ones can be left out, the others
 * are shown struck through and are skipped at checkout.
 */
export function RecurringOccurrences({
  repeatWeeks,
  onChangeRepeatWeeks,
  disabledReason,
  occurrences,
  templateLabels,
  skipDates,
  onToggleSkip,
  loading,
  error,
  language
}: {
  repeatWeeks: number | null;
  onChangeRepeatWeeks: (weeks: number | null) => void;
  /** Why repeating is not possible for the current selection (null when it is). */
  disabledReason: string | null;
  occurrences: RecurringOccurrence[];
  /** Hours of each picked day ("18:00–19:00, 20:00–21:00"), by template index. */
  templateLabels: string[];
  skipDates: string[];
  onToggleSkip: (date: string) => void;
  loading: boolean;
  error: string | null;
  language: Language;
}) {
  const { t } = useTranslation("booking");
  const bookable = occurrences.filter((item) => item.status === "AVAILABLE" && !skipDates.includes(item.bookingDate));

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-emerald-700">
            <Repeat className="h-3.5 w-3.5" />
            {t("recurring.title")}
          </p>
          <p className="mt-1 text-xs text-slate-500">{t("recurring.description")}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label={t("recurring.title")}>
        {[null, ...REPEAT_WEEK_OPTIONS].map((weeks) => {
          const active = repeatWeeks === weeks;
          const disabled = weeks !== null && Boolean(disabledReason);
          return (
            <button
              key={weeks ?? "off"}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChangeRepeatWeeks(weeks)}
              className={clsx(
                "rounded-full border px-3 py-1.5 text-xs font-black transition",
                active ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300",
                disabled && "cursor-not-allowed opacity-50 hover:border-slate-200"
              )}
            >
              {weeks === null ? t("recurring.off") : t("recurring.weeks", { count: weeks })}
            </button>
          );
        })}
      </div>

      {disabledReason && <p className="mt-2 text-[11px] font-semibold text-slate-500">{disabledReason}</p>}

      {repeatWeeks !== null && !disabledReason && (
        <div className="mt-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-black text-slate-700">{t("recurring.occurrences")}</p>
            {occurrences.length > 0 && (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-black text-emerald-700">
                {t("recurring.willBook", { booked: bookable.length, total: occurrences.length })}
              </span>
            )}
          </div>

          {loading && occurrences.length === 0 ? (
            <p className="mt-3 flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("recurring.checking")}
            </p>
          ) : error ? (
            <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">{error}</p>
          ) : (
            <ul className={clsx("mt-3 space-y-1.5", loading && "opacity-60")}>
              {occurrences.map((item) => {
                const available = item.status === "AVAILABLE";
                const skipped = skipDates.includes(item.bookingDate);
                return (
                  <li
                    key={item.bookingDate}
                    className={clsx(
                      "flex items-center gap-2 rounded-xl border px-3 py-2 text-xs",
                      available && !skipped ? "border-emerald-200 bg-emerald-50/50" : "border-slate-200 bg-slate-50"
                    )}
                  >
                    {available ? (
                      <input
                        type="checkbox"
                        checked={!skipped}
                        onChange={() => onToggleSkip(item.bookingDate)}
                        aria-label={occurrenceLabel(item.bookingDate, language)}
                        title={skipped ? undefined : t("recurring.skipped")}
                        className="h-4 w-4 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                    ) : (
                      <CalendarClock className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <div className={clsx("min-w-0 flex-1", (!available || skipped) && "text-slate-400 line-through")}>
                      <span className="font-black">{occurrenceLabel(item.bookingDate, language)}</span>
                      <span className="ml-1.5 text-slate-500">{templateLabels[item.templateIndex]}</span>
                    </div>
                    <span className="shrink-0 text-[10px] font-bold uppercase text-slate-400">{t("recurring.week", { week: item.week + 1 })}</span>
                    <span
                      className={clsx(
                        "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black",
                        available ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                      )}
                    >
                      {available ? t("recurring.status.AVAILABLE") : `${t(`recurring.status.${item.status}`)} · ${t("recurring.autoSkipped")}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          {!loading && !error && occurrences.length > 0 && bookable.length === 0 && (
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">{t("recurring.nothingToBook")}</p>
          )}
          <p className="mt-3 text-[11px] font-semibold text-slate-500">{t("recurring.prepayOnly")}</p>
        </div>
      )}
    </section>
  );
}
