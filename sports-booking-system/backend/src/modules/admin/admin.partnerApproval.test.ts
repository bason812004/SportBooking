import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";

mock.module("../../config/db.js", { namedExports: { prisma: {} } });
const { adminRepository } = await import("./admin.repository.js");
const { partnerApprovalBlockers } = await import("./admin.courtReview.js");

describe("approving a partner needs a venue", () => {
  it("is blocked until the partner has sent at least one venue", () => {
    assert.equal(partnerApprovalBlockers({ courtCount: 0 }).length, 1);
    assert.deepEqual(partnerApprovalBlockers({ courtCount: 2 }), []);
  });

  it("checks the venue in the same statement that approves, and not when rejecting", async () => {
    const wheres: unknown[] = [];
    const db = { partnerProfile: { updateMany: async ({ where }: { where: unknown }) => { wheres.push(where); return { count: 1 }; } } };
    await adminRepository.decidePendingPartner("pp1", "APPROVED", db as never);
    await adminRepository.decidePendingPartner("pp1", "REJECTED", db as never);
    assert.deepEqual(wheres, [
      { id: "pp1", approvalStatus: "PENDING", courts: { some: {} } },
      { id: "pp1", approvalStatus: "PENDING" }
    ]);
  });
});
