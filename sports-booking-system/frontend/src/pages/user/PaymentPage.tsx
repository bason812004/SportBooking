import { useEffect } from "react";
import { Link, useLocation, useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, QrCode, XCircle } from "lucide-react";
import { LoadingState, ErrorState } from "../../components/common/States";
import { QrPaymentPanel } from "../../components/payment/QrPaymentPanel";
import { paymentApi } from "../../features/payments/api/paymentApi";

function money(value: number) {
  return `${value.toLocaleString("vi-VN")} VND`;
}

/** What the booking page hands over after checkout: the bookings this one payment covers. */
type PaymentPageState = { bookings?: Array<{ bookingId: string; bookingDate: string; totalAmount: number }>; isRecurring?: boolean } | null;

function dayText(date: string) {
  const [year, month, day] = date.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

export function PaymentPage() {
  const { paymentId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { t } = useTranslation("booking");
  const handedOver = (useLocation().state as PaymentPageState) ?? null;
  const orderBookings = handedOver?.bookings ?? [];

  const payment = useQuery({ queryKey: ["payment", paymentId], queryFn: () => paymentApi.detail(paymentId!), enabled: Boolean(paymentId) });
  const status = useQuery({
    queryKey: ["payment-status", paymentId],
    queryFn: () => paymentApi.status(paymentId!),
    enabled: Boolean(paymentId),
    refetchInterval: (query) => {
      const current = query.state.data?.status;
      return current && ["PAID", "FAILED", "EXPIRED", "CANCELLED"].includes(current) ? false : 3000;
    },
    refetchIntervalInBackground: false
  });

  const currentStatus = status.data?.status ?? payment.data?.status;
  const targetTime = status.data?.expiresAt ?? payment.data?.expiresAt;

  const paid = currentStatus === "PAID";
  const failed = currentStatus === "FAILED" || currentStatus === "EXPIRED" || currentStatus === "CANCELLED";

  useEffect(() => {
    if (paid && payment.data?.bookingId) {
      void queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      void queryClient.invalidateQueries({ queryKey: ["booking"] });
      void queryClient.invalidateQueries({ queryKey: ["weekly-schedule"] });
      navigate(`/user/bookings/${payment.data.bookingId}`);
    }
  }, [paid, payment.data?.bookingId, navigate, queryClient]);

  if (payment.isLoading) return <LoadingState />;
  if (payment.isError) return <ErrorState message={payment.error.message} />;
  if (!payment.data) return <ErrorState message="Không tìm thấy thanh toán." />;

  const amount = Number(payment.data.amount);
  const rawCourtDeposit =
    payment.data.booking.court.depositPercent ??
    (payment.data.booking.court as { deposit_percent?: number | string | null }).deposit_percent;
  const courtDepositPercent = rawCourtDeposit != null && Number(rawCourtDeposit) > 0 ? Number(rawCourtDeposit) : null;
  const paymentTypeLabel =
    payment.data.paymentType === "DEPOSIT"
      ? courtDepositPercent
        ? `Đặt cọc ${courtDepositPercent}%`
        : "Đặt cọc giữ sân"
      : payment.data.paymentType === "REMAINING_PAYMENT"
        ? "Thanh toán phần còn lại"
        : "Thanh toán toàn bộ";

  return (
    <div className="mx-auto grid max-w-5xl gap-5 px-3 py-5 sm:gap-6 sm:px-4 sm:py-8 md:grid-cols-[minmax(0,1fr)_320px] lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="min-w-0 rounded-xl border border-line bg-white p-4 sm:p-6 shadow-sm flex flex-col items-center">
        {paid ? (
          <div className="flex flex-col items-center animate-fade-in">
            <CheckCircle2 className="h-16 w-16 text-emerald-600 animate-bounce" />
            <h1 className="mt-4 text-2xl font-bold text-slate-800">Thanh toán thành công</h1>
            <p className="mt-1 text-slate-500">Cảm ơn bạn đã sử dụng dịch vụ của chúng tôi.</p>
          </div>
        ) : failed ? (
          <div className="flex flex-col items-center">
            <XCircle className="h-16 w-16 text-red-600" />
            <h1 className="mt-4 text-2xl font-bold text-slate-800">Thanh toán thất bại hoặc hết hạn</h1>
            <p className="mt-1 text-slate-500 text-sm text-center">
              Vui lòng thử lại hoặc liên hệ hỗ trợ trực tiếp qua{" "}
              <a
                href="https://zalo.me/0986966745"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-emerald-700 hover:underline"
              >
                Zalo: 0986966745
              </a>
            </p>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center text-center">
            <div className="p-3 bg-emerald-50 rounded-full">
              <QrCode className="h-10 w-10 text-[#0f766e]" />
            </div>
            <h1 className="mt-4 text-xl sm:text-2xl font-bold text-slate-800">Thanh toán đặt sân</h1>
            <p className="mt-1 text-slate-500 text-sm">Vui lòng quét mã QR hoặc chuyển khoản theo thông tin bên dưới</p>
          </div>
        )}

        <div className="w-full border-t border-dashed border-slate-200 my-6"></div>

        {!paid && !failed && (
          <QrPaymentPanel
            payment={{
              id: payment.data.id,
              provider: payment.data.provider,
              qrCodeUrl: payment.data.qrCodeUrl,
              qrPayload: payment.data.qrPayload,
              paymentReference: payment.data.paymentReference,
              amount,
              expiresAt: targetTime ?? payment.data.expiresAt
            }}
            onExpired={() => {
              void status.refetch();
              void payment.refetch();
            }}
          />
        )}

        <div className="w-full flex flex-col gap-3">
          <Link
            to="/user/bookings"
            className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-emerald-300 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 shadow-sm transition hover:border-emerald-400 hover:bg-emerald-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            Xem lịch sử đặt sân
          </Link>
        </div>
      </section>

      <aside className="min-w-0 h-max rounded-xl border border-line bg-white p-4 sm:p-5 shadow-sm">
        <h2 className="font-bold text-lg text-slate-800 border-b border-slate-100 pb-3 mb-4">Thông tin đặt sân</h2>
        <div className="mb-4">
          <p className="font-bold text-slate-900 text-base">{payment.data.booking.court.name}</p>
          <p className="mt-1 text-xs text-slate-500 leading-normal">{payment.data.booking.court.address}</p>
        </div>
        <div className="space-y-3 text-sm">
          {orderBookings.length > 1 ? (
            <div>
              <p className="text-xs font-semibold text-slate-400 mb-2">
                {handedOver?.isRecurring ? t("recurring.paymentDates", { count: orderBookings.length }) : "Các ngày đặt:"}
              </p>
              {orderBookings.map((item) => (
                <div key={item.bookingId} className="flex justify-between items-center text-xs py-1 text-slate-600 bg-slate-50 px-2.5 rounded-md mb-1.5">
                  <span>{dayText(item.bookingDate)}</span>
                  <span className="font-semibold text-slate-800">{money(Number(item.totalAmount))}</span>
                </div>
              ))}
            </div>
          ) : (
            <Row label="Ngày đặt" value={String(payment.data.booking.bookingDate).slice(0, 10)} />
          )}
          <Row label="Trạng thái" value={currentStatus ?? "PENDING"} />
          <Row label="Hình thức" value={paymentTypeLabel} />
          <div className="border-t border-slate-100 my-2 pt-2">
            <p className="text-xs font-semibold text-slate-400 mb-2">Khung giờ đã đặt:</p>
            {(payment.data.booking.bookingSlots ?? []).map((slot) => (
              <div key={slot.id} className="flex justify-between items-center text-xs py-1 text-slate-600 bg-slate-50 px-2.5 rounded-md mb-1.5">
                <span>{String(slot.startTime).slice(11, 16)} - {String(slot.endTime).slice(11, 16)}</span>
                <span className="font-semibold text-slate-800">{money(Number(slot.slotPrice))}</span>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-0.5">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-semibold text-slate-800">{value}</span>
    </div>
  );
}

