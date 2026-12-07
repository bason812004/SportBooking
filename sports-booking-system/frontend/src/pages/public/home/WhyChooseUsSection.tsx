import { whyChooseUs } from "./homeData";
import { Reveal, SectionShell } from "./homeUtils";

export function WhyChooseUsSection() {
  return (
    <SectionShell
      eyebrow="Vì sao chọn SportBooking"
      title="Đặt sân nhanh gọn, minh bạch từ lúc chọn giờ đến khi ra sân"
      description="Mọi thông tin lịch trống, bảng giá, dịch vụ đi kèm và xác nhận thanh toán đều rõ ràng trên một nền tảng."
      className="bg-field"
      compact
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {whyChooseUs.map((item, index) => (
          <Reveal key={item.title} delay={index * 0.04}>
            <article className="flex h-full flex-col rounded-2xl border border-slate-200/85 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                <item.icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-[15.5px] font-bold text-ink">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.description}</p>
            </article>
          </Reveal>
        ))}
      </div>
    </SectionShell>
  );
}
