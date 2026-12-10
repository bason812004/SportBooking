import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";
import { createDynamicFakePrisma } from "../../shared/testing/fakePrisma.js";

const fake = createDynamicFakePrisma();
mock.module("../../config/db.js", { namedExports: { prisma: fake.client } });
let decided: boolean;
let state: { id: string; userId: string; approvalStatus: string; _count: { courts: number } } | null;
let listRows: any[];
let detailRow: any;
let calls: unknown[][];
mock.module("./admin.repository.js", { namedExports: { adminRepository: {
  // One transaction per action: the writes and the audit entry get the same client.
  transaction: async (work: (tx: unknown) => unknown) => work("tx"),
  decidePendingPartner: async (id: string, status: string) => { calls.push(["decide", id, status]); return decided; },
  partnerApprovalState: async () => state,
  addModerationHistory: async (entry: any) => { calls.push(["history", entry.action, entry.reason]); return {}; },
  partners: async () => [listRows, listRows.length],
  partnerDetail: async () => detailRow,
  moderationHistory: async () => []
} } });
mock.module("./admin.audit.js", { namedExports: {
  recordAdminAction: async (...args: unknown[]) => { calls.push(["audit", args[1]]); return {}; },
  verifyAuditChain: async () => ({})
} });
mock.module("../notifications/notification.service.js", { namedExports: { notificationService: {
  create: async (notice: any) => { calls.push(["notify", notice.userId, notice.type, notice.content]); return {}; }
} } });
mock.module("../realtime/realtime.service.js", { namedExports: { realtimeService: { toPublic: () => {}, toAdmin: () => {}, toPartner: () => {}, toUser: () => {} } } });
const { adminService } = await import("./admin.service.js");

beforeEach(() => {
  decided = true;
  state = { id: "pp1", userId: "u9", approvalStatus: "APPROVED", _count: { courts: 1 } };
  listRows = [];
  calls = [];
});

describe("admin partner decisions", () => {
  it("approves a pending partner once and tells the partner, with the admin's note", async () => {
    await adminService.approvePartner("admin1", "pp1", "Hồ sơ đầy đủ.");
    assert.deepEqual(calls, [
      ["decide", "pp1", "APPROVED"],
      ["history", "APPROVED", "Hồ sơ đầy đủ."],
      ["audit", "PARTNER_APPROVED"],
      ["notify", "u9", "PARTNER_APPROVED", "Ghi chú: Hồ sơ đầy đủ. Admin sẽ duyệt tiếp các cụm sân bạn đã gửi; sân được duyệt sẽ hiện cho khách tìm và đặt."]
    ]);
  });

  it("sends the rejection reason to the partner so they know what to fix", async () => {
    state = { ...state!, approvalStatus: "REJECTED" };
    await adminService.rejectPartner("admin1", "pp1", "Thiếu giấy phép kinh doanh");
    assert.deepEqual(calls.at(-1), [
      "notify",
      "u9",
      "PARTNER_REJECTED",
      "Lý do: Thiếu giấy phép kinh doanh. Hãy cập nhật thông tin trong trang Cài đặt rồi lưu để gửi duyệt lại."
    ]);
  });

  it("refuses a second decision instead of recording it twice", async () => {
    decided = false;
    await assert.rejects(adminService.rejectPartner("admin1", "pp1", "Trễ"), (error: any) => error.statusCode === 409);
    assert.deepEqual(calls, [["decide", "pp1", "REJECTED"]]);
  });

  it("refuses to approve a partner that has not sent a venue yet, and says why", async () => {
    decided = false;
    state = { id: "pp1", userId: "u9", approvalStatus: "PENDING", _count: { courts: 0 } };
    await assert.rejects(adminService.approvePartner("admin1", "pp1"), (error: any) => {
      assert.equal(error.statusCode, 409);
      assert.equal(error.code, "PARTNER_HAS_NO_COURT");
      assert.match(error.message, /chưa gửi cụm sân nào/);
      return true;
    });
    assert.deepEqual(calls, [["decide", "pp1", "APPROVED"]], "nothing recorded, nobody notified");
  });

  it("still lets the admin reject a partner without a venue", async () => {
    state = { id: "pp1", userId: "u9", approvalStatus: "REJECTED", _count: { courts: 0 } };
    await adminService.rejectPartner("admin1", "pp1", "Chưa có sân thật");
    assert.deepEqual(calls[0], ["decide", "pp1", "REJECTED"]);
  });

  it("answers 404 for an unknown partner", async () => {
    decided = false;
    state = null;
    await assert.rejects(adminService.approvePartner("admin1", "nope"), (error: any) => error.statusCode === 404);
  });
});

describe("admin partner list", () => {
  it("counts profile gaps without sending the tax code or bank holder to the list", async () => {
    listRows = [{
      id: "pp1",
      businessName: "Sai Gon Sport Hub",
      approvalStatus: "PENDING",
      verificationDocumentUrl: null,
      taxCode: "0312345678",
      bankAccountHolder: null,
      createdAt: new Date("2026-10-01"),
      user: { id: "u9", fullName: "Nguyễn Văn A", email: "a@example.com", phone: "0901234567", status: "ACTIVE", emailVerified: true },
      _count: { courts: 3 }
    }];
    const { items } = await adminService.partners({});
    assert.equal(items[0].missingChecks, 2, "no verification document, no bank holder");
    assert.equal(items[0].courtCount, 3);
    assert.equal("taxCode" in items[0], false);
    assert.equal("bankAccountHolder" in items[0], false);
    assert.equal("emailVerified" in items[0].user, false);
    assert.deepEqual(items[0].approvalBlockers, []);
  });

  it("marks a pending partner without a venue as not yet approvable", async () => {
    const row = {
      id: "pp2", businessName: "CLB Mới", approvalStatus: "PENDING", verificationDocumentUrl: null, taxCode: null, bankAccountHolder: null,
      createdAt: new Date("2026-12-01"), user: { id: "u2", fullName: "B", email: "b@example.com", phone: null, status: "ACTIVE", emailVerified: true },
      _count: { courts: 0 }
    };
    listRows = [row, { ...row, id: "pp3", approvalStatus: "REJECTED" }];
    const { items } = await adminService.partners({});
    assert.equal(items[0].approvalBlockers.length, 1);
    assert.deepEqual(items[1].approvalBlockers, [], "only a pending partner waits for a venue");
  });
});

describe("admin partner detail", () => {
  it("shows each venue with its sport, first photo and set-up counts", async () => {
    detailRow = {
      id: "pp1", approvalStatus: "PENDING", commissionRate: null, taxCode: null, verificationDocumentUrl: null, bankAccountHolder: null,
      user: { id: "u9", fullName: "A", email: "a@example.com", phone: null, emailVerified: true },
      courts: [{
        id: "c1", name: "Sân Hoàng Gia", approvalStatus: "PENDING", activeStatus: "ACTIVE", address: "12 Lê Lợi", ward: "Bến Thành", district: null, city: "TP.HCM",
        createdAt: new Date("2026-12-01"), category: { name: "Pickleball" }, images: [], imageRequests: [{ imageUrl: "https://img/1.jpg" }],
        _count: { surfaces: 3, prices: 2 }
      }]
    };
    const detail = await adminService.partnerDetail("pp1");
    assert.deepEqual(detail.courts[0], {
      id: "c1", name: "Sân Hoàng Gia", approvalStatus: "PENDING", activeStatus: "ACTIVE", address: "12 Lê Lợi", ward: "Bến Thành", district: null,
      city: "TP.HCM", createdAt: new Date("2026-12-01"), sport: "Pickleball", imageUrl: "https://img/1.jpg", surfaceCount: 3, priceCount: 2
    });
    assert.deepEqual(detail.approvalBlockers, []);
    detailRow = { ...detailRow, courts: [] };
    assert.equal((await adminService.partnerDetail("pp1")).approvalBlockers.length, 1);
  });
});
