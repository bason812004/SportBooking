import { DetailSection } from "./detailUtils";

export function QuickStats({
  price,
  rating,
  reviewCount = 0,
  openingHours = "05:00 - 23:00",
  surfaceCount = 1
}: {
  price: string;
  rating: number | string;
  reviewCount?: number;
  openingHours?: string;
  surfaceCount?: number;
}) {
  const numericRating = Number(rating);
  const ratingText = numericRating > 0 ? `${numericRating.toFixed(1)} ★` : "Mới";
  const stats = [
    { label: "Giá từ", value: price },
    { label: "Giờ hoạt động", value: openingHours },
    { label: "Quy mô sân", value: `${Math.max(1, surfaceCount)} sân` },
    { label: "Đánh giá", value: reviewCount > 0 ? `${ratingText} (${reviewCount})` : ratingText }
  ];
  return (
    <DetailSection title="Tổng quan nhanh">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((item) => (
          <div key={item.label} className="rounded-[1.5rem] bg-slate-50 p-5">
            <p className="text-xs font-black uppercase tracking-[0.14em] text-slate-400">{item.label}</p>
            <p className="mt-2 text-2xl font-black text-[#0b1220]">{item.value}</p>
          </div>
        ))}
      </div>
    </DetailSection>
  );
}
