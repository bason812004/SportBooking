import { Link } from "react-router-dom";
import { ArrowRight, CalendarClock, Receipt, ShieldCheck, Wallet } from "lucide-react";
import { Reveal } from "./homeUtils";

const PARTNER_PILLARS = [
  {
    icon: CalendarClock,
    title: "Quản lý lịch & mặt sân",
    desc: "Cập nhật lịch trống realtime, chặn lịch bảo trì và cấu hình giá theo khung giờ, cuối tuần, ngày lễ."
  },
  {
    icon: Receipt,
    title: "Vận hành quầy lễ tân (POS)",
    desc: "Check-in nhanh, nhận khách vãng lai, bán nước uống – thuê dụng cụ và tự động trừ tồn kho."
  },
  {
    icon: Wallet,
    title: "Ví & đối soát minh bạch",
    desc: "Theo dõi doanh thu gộp, hoa hồng rõ ràng theo từng đơn và gửi yêu cầu rút tiền về tài khoản ngân hàng."
  }
];

export function PartnerLandingSection() {
  return (
    <section className="bg-white py-12 md:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <Reveal>
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 px-6 py-10 text-white shadow-2xl sm:px-10 md:px-12 md:py-14">
            {/* Subtle ambient glow */}
            <div
              className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-emerald-500/20 blur-3xl"
              aria-hidden="true"
            />

            <div className="relative grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
              <div>
                <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Dành cho chủ sân & cụm thể thao
                </span>

                <h2 className="mt-4 text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl md:text-4xl">
                  Số hóa quản lý sân và tối ưu công suất cùng SportBooking
                </h2>

                <p className="mt-3.5 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                  Tiếp cận hàng loạt người chơi đặt sân trực tuyến mỗi ngày, đồng bộ lịch quầy lễ tân và theo dõi doanh thu – đối soát tập trung trên một bảng điều khiển.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    to="/register-partner"
                    className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-6 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-emerald-950/40 transition hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                  >
                    Đăng ký trở thành đối tác
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/partner"
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/15"
                  >
                    Tìm hiểu thêm
                  </Link>
                </div>
              </div>

              <div className="grid gap-3">
                {PARTNER_PILLARS.map((item) => (
                  <div
                    key={item.title}
                    className="flex items-start gap-3.5 rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/20 text-emerald-300">
                      <item.icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-white">{item.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-300">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
