import { useState } from "react";
import { ChevronDown } from "lucide-react";
import clsx from "clsx";
import { policies } from "./detailData";
import { DetailSection } from "./detailUtils";

export function PolicySection({ depositPercent }: { depositPercent?: number | null }) {
  const [open, setOpen] = useState(0);
  const hasDeposit = typeof depositPercent === "number" && depositPercent > 0;
  const depositPolicy = {
    title: hasDeposit ? `Chính sách đặt cọc (${depositPercent}% tiền sân)` : "Chính sách đặt cọc (Không yêu cầu cọc)",
    content: hasDeposit
      ? `Sân này yêu cầu đặt cọc trước ${depositPercent}% tiền sân (tính sau ưu đãi/voucher) qua chuyển khoản QR để giữ lịch. Phần tiền sân còn lại và dịch vụ đi kèm được thanh toán trực tiếp tại sân.`
      : "Sân này không yêu cầu đặt cọc trước. Bạn có thể chọn thanh toán trực tiếp tại sân khi đến chơi hoặc chuyển khoản thanh toán trước tiền sân."
  };
  const items = [depositPolicy, ...policies];
  return (
    <DetailSection title="Chính sách" description="Minh bạch điều kiện đặt cọc, hủy, hoàn tiền, thanh toán và nội quy.">
      <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200">
        {items.map((item, index) => (
          <button key={item.title} onClick={() => setOpen(open === index ? -1 : index)} className="w-full p-4 text-left">
            <span className="flex items-center justify-between font-black">
              {item.title}
              <ChevronDown className={clsx("h-5 w-5 transition", open === index && "rotate-180")} />
            </span>
            {open === index && <p className="mt-3 text-slate-600">{item.content}</p>}
          </button>
        ))}
      </div>
    </DetailSection>
  );
}
