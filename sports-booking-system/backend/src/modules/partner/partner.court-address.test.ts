import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { createDynamicFakePrisma } from "../../shared/testing/fakePrisma.js";

const fake = createDynamicFakePrisma();
mock.module("../../config/db.js", { namedExports: { prisma: fake.client } });
const saved: any[] = [];
mock.module("./partner.repository.js", { namedExports: { partnerRepository: {
  profileByUser: async () => ({ id: "p1", user: { email: "p@x.vn" } }),
  createCourt: async (data: any) => { saved.push(data); return { id: "c1", ...data }; },
  // Stored before the reform: an old district, and a court already approved.
  courtByPartner: async () => ({
    id: "c1", name: "Sân A", categoryId: "cat1", address: "5 Nguyễn Huệ", ward: null, city: "TP.HCM", district: "Quận 1",
    openingTime: new Date("1970-01-01T06:00:00Z"), closingTime: new Date("1970-01-01T22:00:00Z"), approvalStatus: "APPROVED"
  }),
  upcomingBookings: async () => [],
  updateCourt: async (_id: string, data: any) => { saved.push(data); return { id: "c1", ...data }; }
} } });
const located: unknown[] = [];
let point: { latitude: number; longitude: number; precision: string } | null = null;
mock.module("../../shared/services/geocoding.service.js", { namedExports: { geocodingService: {
  locate: async (input: unknown) => { located.push(input); return point; }
} } });
const { partnerService } = await import("./partner.service.js");
const { courtWriteSchema } = await import("./partner.validation.js");

const court = {
  categoryId: "cat1", name: "Sân A", address: "12 Lê Lợi", ward: "Phường Bến Thành", city: "TP.HCM",
  openingTime: "06:00", closingTime: "22:00"
};

describe("court address after the 2025 reform (address + ward + city)", () => {
  it("needs a ward and no district", () => {
    assert.equal(courtWriteSchema.safeParse({ body: court }).success, true);
    const { ward: _ward, ...withoutWard } = court;
    assert.equal(courtWriteSchema.safeParse({ body: withoutWard }).success, false);
  });

  it("registers a court without a district", async () => {
    saved.length = 0;
    await partnerService.createCourt("user1", court);
    assert.equal(saved[0].district, null);
    assert.equal(saved[0].ward, "Phường Bến Thành");
  });

  it("re-entering the address drops the old district; other edits leave it alone", async () => {
    saved.length = 0;
    await partnerService.updateCourt("user1", "c1", { address: "12 Lê Lợi", ward: "Phường Bến Thành", city: "TP.HCM" });
    await partnerService.updateCourt("user1", "c1", { name: "Sân A mới" });
    assert.equal(saved[0].district, null);
    assert.equal("district" in saved[1], false);
  });

  it("sends the court back to review only when what identifies it changes, and keeps its link", async () => {
    saved.length = 0;
    await partnerService.updateCourt("user1", "c1", { name: "Sân A mới" });
    await partnerService.updateCourt("user1", "c1", { description: "Có bãi giữ xe", openingTime: "05:00", closingTime: "22:00" });
    await partnerService.updateCourt("user1", "c1", { name: "  Sân  A ", city: "TP.HCM" });
    assert.equal(saved[0].approvalStatus, "PENDING");
    assert.equal("slug" in saved[0], false, "renaming keeps the court's address");
    assert.equal("approvalStatus" in saved[1], false, "description and hours apply at once");
    assert.equal("approvalStatus" in saved[2], false, "the same name with other spacing is no change");
  });

  it("looks up the point of a new or changed address, not of other edits", async () => {
    saved.length = 0;
    located.length = 0;
    point = { latitude: 10.7731, longitude: 106.6983, precision: "STREET" };
    await partnerService.createCourt("user1", court);
    await partnerService.updateCourt("user1", "c1", { address: "12 Lê Lợi" });
    await partnerService.updateCourt("user1", "c1", { name: "Sân A mới", description: "Mới sơn lại" });
    assert.deepEqual(located, [
      { address: "12 Lê Lợi", ward: "Phường Bến Thành", city: "TP.HCM" },
      // Only the street was typed again: the ward and city are the court's own.
      { address: "12 Lê Lợi", ward: null, city: "TP.HCM" }
    ]);
    assert.deepEqual([saved[0].latitude, saved[0].longitude], [10.7731, 106.6983]);
    assert.deepEqual([saved[1].latitude, saved[1].longitude], [10.7731, 106.6983]);
    assert.equal("latitude" in saved[2], false);
  });

  it("clears the old point when a new address cannot be placed, and keeps coordinates the client sent", async () => {
    saved.length = 0;
    located.length = 0;
    point = null;
    await partnerService.updateCourt("user1", "c1", { address: "99 Đường Không Có", ward: "Phường Bến Thành" });
    await partnerService.createCourt("user1", { ...court, latitude: 10.1, longitude: 106.1 });
    assert.deepEqual([saved[0].latitude, saved[0].longitude], [null, null]);
    assert.deepEqual([saved[1].latitude, saved[1].longitude], [10.1, 106.1]);
    assert.equal(located.length, 1);
  });

  it("refuses hours that close before they open", async () => {
    await assert.rejects(partnerService.updateCourt("user1", "c1", { openingTime: "22:00" }), (error: any) => error.statusCode === 400);
  });
});
