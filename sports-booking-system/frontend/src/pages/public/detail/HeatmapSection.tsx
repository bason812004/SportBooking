import { heatmap } from "./detailData";
import { DetailSection } from "./detailUtils";

export function HeatmapSection() {
  return (
    <DetailSection title="Heatmap theo giờ" description="Nhìn nhanh giờ đông nhất để chọn khung phù hợp hơn.">
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
        {heatmap.map((item) => (
          <div key={item.time} className="rounded-2xl p-3 text-center text-xs font-black text-white sm:p-4 sm:text-sm" style={{ backgroundColor: `rgb(${70 + item.level * 1.7}, ${180 - item.level}, 70)` }}>
            <p>{item.time}</p>
            <p>{item.level}%</p>
          </div>
        ))}
      </div>
    </DetailSection>
  );
}
