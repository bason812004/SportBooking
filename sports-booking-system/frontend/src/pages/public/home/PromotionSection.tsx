import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarClock, Check, Copy, Ticket } from "lucide-react";
import { toast } from "sonner";
import { useVouchers } from "../../../features/content/hooks/useContent";
import { formatDate } from "../../../lib/format";
import { Reveal, SectionShell } from "./homeUtils";

const ACCENT_STYLES = [
  { badge: "bg-emerald-50 text-emerald-700 border-emerald-200", strip: "from-emerald-600 to-teal-600" },
  { badge: "bg-teal-50 text-teal-700 border-teal-200", strip: "from-slate-900 to-emerald-800" },
  { badge: "bg-amber-50 text-amber-800 border-amber-200", strip: "from-amber-600 to-orange-600" }
];

export function PromotionSection() {
  const vouchers = useVouchers();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const items = (vouchers.data ?? []).slice(0, 3);

  async function handleCopy(id: string, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      toast.success(`Đã sao chép mã ${code}`);
      window.setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current));
      }, 2000);
    } catch {
      toast.error("Không thể sao chép mã. Vui lòng chọn và sao chép thủ công.");
    }
  }

  return (
    <SectionShell
      eyebrow="Ưu đãi & Voucher"
      title="Mã giảm giá nổi bật hôm nay"
      description="Lưu nhanh mã ưu đãi để tiết kiệm chi phí cho trận đấu tiếp theo của bạn."
      className="bg-white"
      action={
        <Link
          to="/vouchers"
          className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700 transition hover:text-emerald-800"
        >
          Xem kho ưu đãi
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      }
    >
      {vouchers.isLoading ? (
        <div className="grid gap-5 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-[228px] animate-pulse rounded-2xl border border-slate-200 bg-slate-100" />
          ))}
        </div>
      ) : !items.length ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-field px-6 py-10 text-center">
          <Ticket className="h-8 w-8 text-emerald-600" aria-hidden="true" />
          <p className="mt-3 text-sm font-bold text-ink">Hiện chưa có mã ưu đãi đang phát hành</p>
          <p className="mt-1 text-xs text-slate-500">Các chương trình khuyến mãi mới từ sân đối tác sẽ sớm xuất hiện tại đây.</p>
          <Link
            to="/vouchers"
            className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-4 py-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-50"
          >
            Kiểm tra kho ưu đãi
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-3">
          {items.map((voucher, index) => {
            const style = ACCENT_STYLES[index % ACCENT_STYLES.length];
            const discountText =
              voucher.discountType === "PERCENTAGE"
                ? `Giảm ${voucher.discountValue}%`
                : `Giảm ${Number(voucher.discountValue).toLocaleString("vi-VN")}đ`;
            const minText = voucher.minBookingAmount
              ? `Đơn tối thiểu ${Number(voucher.minBookingAmount).toLocaleString("vi-VN")}đ`
              : "Áp dụng cho mọi đơn đặt sân";
            const maxCapText =
              voucher.discountType === "PERCENTAGE" && voucher.maxDiscountAmount
                ? ` • Tối đa ${Number(voucher.maxDiscountAmount).toLocaleString("vi-VN")}đ`
                : "";
            const isCopied = copiedId === voucher.id;

            return (
              <Reveal key={voucher.id} delay={index * 0.04}>
                <article className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-emerald-200 hover:shadow-lg">
                  {/* Top visual ticket header */}
                  <div className={`relative bg-gradient-to-r ${style.strip} px-5 py-4 text-white`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white/85">
                        <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                        Mã ưu đãi
                      </span>
                      {voucher.endDate && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-white/95 backdrop-blur-sm">
                          <CalendarClock className="h-3 w-3" aria-hidden="true" />
                          HSD: {formatDate(voucher.endDate)}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2.5 text-2xl font-black tracking-tight">{discountText}</h3>
                    <p className="mt-0.5 line-clamp-1 text-xs font-medium text-white/85">
                      {voucher.title || `${minText}${maxCapText}`}
                    </p>
                  </div>

                  {/* Coupon perforated divider with side circular notches */}
                  <div className="relative flex items-center bg-white">
                    <span
                      className="absolute -left-2.5 h-5 w-5 rounded-full border border-slate-200 bg-white"
                      aria-hidden="true"
                    />
                    <div className="mx-4 w-full border-t border-dashed border-slate-200" />
                    <span
                      className="absolute -right-2.5 h-5 w-5 rounded-full border border-slate-200 bg-white"
                      aria-hidden="true"
                    />
                  </div>

                  {/* Bottom details & copy action */}
                  <div className="flex flex-1 flex-col justify-between gap-3.5 p-5 pt-4">
                    <p className="text-xs font-medium text-slate-600">
                      {minText}
                      {maxCapText}
                    </p>

                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/90 px-3 py-2">
                      <code className="truncate font-mono text-sm font-extrabold tracking-wider text-ink">
                        {voucher.code}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopy(voucher.id, voucher.code)}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                          isCopied
                            ? "bg-emerald-600 text-white"
                            : "bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white"
                        }`}
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Đã sao chép
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            Sao chép mã
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              </Reveal>
            );
          })}
        </div>
      )}
    </SectionShell>
  );
}
