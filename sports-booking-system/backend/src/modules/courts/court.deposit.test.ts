import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { courtDepositSchema } from "../partner/partner.validation.js";

let fakeCourt: any = null;
mock.module("./court.repository.js", {
  namedExports: {
    courtRepository: {
      findPublicById: async () => fakeCourt,
      nearby: async () => []
    }
  }
});
mock.module("../reviews/review.repository.js", {
  namedExports: {
    reviewRepository: {
      byCourt: async () => [],
      ratingSummaryByCourts: async () => new Map()
    }
  }
});

const { courtService, invalidateCourtsCache } = await import("./court.service.js");

describe("court deposit exposure and validation", () => {
  it("exposes camelCase depositPercent on public court detail", async () => {
    invalidateCourtsCache();
    fakeCourt = {
      id: "c-dep-1",
      name: "Sân có cọc",
      city: "TP.HCM",
      district: null,
      deposit_percent: "30.00",
      prices: [{ price: 150000 }],
      surfaces: [{ id: "s1" }]
    };
    const detail = (await courtService.detail("c-dep-1")) as any;
    assert.equal(detail.depositPercent, 30);
  });

  it("normalizes 0 or null deposit_percent to null depositPercent", async () => {
    invalidateCourtsCache();
    fakeCourt = {
      id: "c-dep-0",
      name: "Sân không cọc",
      city: "TP.HCM",
      district: null,
      deposit_percent: "0.00",
      prices: [{ price: 120000 }],
      surfaces: [{ id: "s1" }]
    };
    const detail = (await courtService.detail("c-dep-0")) as any;
    assert.equal(detail.depositPercent, null);
  });

  it("courtDepositSchema accepts 0, null, and values below 50, and rejects negative or >= 50", () => {
    for (const valid of [0, null, 15, 30, 49.99]) {
      const parsed = courtDepositSchema.safeParse({ body: { depositPercent: valid } });
      assert.equal(parsed.success, true, `expected ${valid} to be valid`);
    }
    for (const invalid of [-1, 50, 75]) {
      const parsed = courtDepositSchema.safeParse({ body: { depositPercent: invalid } });
      assert.equal(parsed.success, false, `expected ${invalid} to be rejected`);
    }
  });
});
