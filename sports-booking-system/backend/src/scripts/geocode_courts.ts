import { prisma } from "../config/db.js";
import { geocodingService } from "../shared/services/geocoding.service.js";

/**
 * Looks up coordinates for courts that have none: registered before courts were looked up on save, or whose lookup
 * found no reliable point (shared/services/geocoding.service.ts). Prints what it finds; only --apply writes, and only
 * into courts still without coordinates, so a point a partner or the lookup on save set meanwhile is never replaced.
 * One request a second (OpenStreetMap's usage policy): about 2-3 seconds a court.
 *
 *   npx tsx src/scripts/geocode_courts.ts                 # every court without coordinates, dry run
 *   npx tsx src/scripts/geocode_courts.ts --court=c0042,c0044 --apply
 */

const apply = process.argv.includes("--apply");
const courtArg = process.argv.find((arg) => arg.startsWith("--court="));
const courtIds = courtArg ? courtArg.slice("--court=".length).split(",").map((id) => id.trim()).filter(Boolean) : [];

async function main() {
  const courts = await prisma.court.findMany({
    where: { OR: [{ latitude: null }, { longitude: null }], ...(courtIds.length ? { id: { in: courtIds } } : {}) },
    select: { id: true, name: true, address: true, ward: true, district: true, city: true },
    orderBy: { id: "asc" }
  });
  if (!courts.length) {
    console.log("Không có sân nào thiếu toạ độ.");
    return;
  }
  let found = 0;
  for (const court of courts) {
    const place = [court.address, court.ward, court.district, court.city].filter(Boolean).join(", ");
    // Looked up by street, ward and province only: wards renamed in 2025 no longer sit in the old districts.
    const location = await geocodingService.locate({ address: court.address, ward: court.ward, city: court.city });
    if (!location) {
      console.log(`${court.id} ${court.name} | ${place} -> không xác định được vị trí đủ tin cậy`);
      continue;
    }
    found += 1;
    const point = `${location.latitude.toFixed(6)}, ${location.longitude.toFixed(6)} (${location.precision === "HOUSE" ? "đúng số nhà" : "trên tuyến đường, sai số ≤ 1 km"})`;
    if (apply) {
      const { count } = await prisma.court.updateMany({
        where: { id: court.id, latitude: null },
        data: { latitude: location.latitude, longitude: location.longitude }
      });
      console.log(`${court.id} ${court.name} | ${place} -> ${point}${count ? " đã lưu" : " bỏ qua, sân vừa có toạ độ"}`);
    } else {
      console.log(`${court.id} ${court.name} | ${place} -> ${point}`);
    }
  }
  console.log(`${found}/${courts.length} sân tìm được vị trí.${apply ? "" : " Chạy thử: chưa lưu gì, thêm --apply để lưu."}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
