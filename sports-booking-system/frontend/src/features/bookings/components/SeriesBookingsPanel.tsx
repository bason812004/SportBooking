import clsx from "clsx";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Loader2, Repeat, XCircle } from "lucide-react";
import type { SeriesOccurrence } from "../../../types/api";
import { bookingStatusLabel, statusBadgeClass } from "../../../lib/format";
import { cancelOutlook as outlookOf } from "../cancelOutlook";

/** A series still waiting for its QR cannot be cancelled piecemeal (the backend refuses it). */
const CANCELLABLE = ["PENDING", "CONFIRMED", "DEPOSIT_PAID"];

function dayText(date: string) {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

/** What cancelling each occurrence of a weekly series now means (cancelOutlook: the backend's rule). */
function cancelOutlook(item: SeriesOccurrence, now: number) {
  return outlookOf({ date: item.bookingDate, time: item.startTime, bookingStatus: item.bookingStatus, paymentStatus: item.paymentStatus }, now, CANCELLABLE);
}

export function SeriesBookingsPanel({
  bookings,
  currentId,
  onCancelOne,
  onCancelRest,
  cancellingId,
  cancellingRest
}: {
  bookings: SeriesOccurrence[];
  currentId: string;
  onCancelOne: (bookingId: string, reason?: string) => void;
  onCancelRest: (reason?: string) => void;
  cancellingId: string | null;
  cancellingRest: boolean;
}) {
  const { t } = useTranslation("booking");
  const [reason, setReason] = useState("");
  const now = Date.now();
  const anyCancellable = bookings.some((item) => {
    const outlook = cancelOutlook(item, now);
    return outlook === "refundable" || outlook === "notRefundable";
  });

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.18em] text-emerald-700">
        <Repeat className="h-4 w-4" />
        {t("recurring.seriesTitle")}
      </p>
      <p className="mt-2 text-xs text-slate-600">{t("recurring.seriesDescription")}</p>
      <p className="mt-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] font-semibold text-sky-800">{t("recurring.policy")}</p>

      <ul className="mt-4 space-y-2">
        {bookings.map((item) => {
          const outlook = cancelOutlook(item, now);
          const canCancel = outlook === "refundable" || outlook === "notRefundable";
          return (
            <li
              key={item.id}
              className={clsx("rounded-2xl border p-3 text-xs", item.id === currentId ? "border-emerald-300 bg-emerald-50/50" : "border-slate-200")}
            >
              <div className="flex items-center justify-between gap-2">
                <Link to={`/user/bookings/${item.id}`} className="font-black text-slate-900 hover:text-emerald-700">
                  {dayText(item.bookingDate)} · {item.startTime}–{item.endTime}
                </Link>
                <span className={clsx("rounded-full px-2 py-0.5 text-[10px] font-black", statusBadgeClass("BOOKING", item.bookingStatus))}>
                  {bookingStatusLabel(item.bookingStatus)}
                </span>
              </div>
              {outlook && (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span
                    className={clsx(
                      "text-[11px] font-semibold",
                      outlook === "refundable" ? "text-emerald-700" : outlook === "notRefundable" ? "text-amber-700" : "text-slate-500"
                    )}
                  >
                    {t(`cancelPolicy.${outlook}`)}
                  </span>
                  {canCancel && (
                    <button
                      type="button"
                      disabled={cancellingId !== null || cancellingRest}
                      onClick={() => {
                        if (window.confirm(t("recurring.cancelOneConfirm", { date: dayText(item.bookingDate) }))) onCancelOne(item.id, reason.trim() || undefined);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-black text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                    >
                      {cancellingId === item.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <XCircle className="h-3 w-3" />}
                      {t("recurring.cancelOne")}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {anyCancellable && (
        <div className="mt-4">
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={2}
            placeholder="Lý do hủy (tùy chọn)..."
            className="w-full rounded-2xl border border-slate-200 bg-white p-3 text-sm outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
          />
          <button
            type="button"
            disabled={cancellingId !== null || cancellingRest}
            onClick={() => {
              if (window.confirm(t("recurring.cancelRestConfirm"))) onCancelRest(reason.trim() || undefined);
            }}
            className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 text-sm font-black text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {cancellingRest ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
            {t("recurring.cancelRest")}
          </button>
        </div>
      )}
    </section>
  );
}
