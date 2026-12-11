import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";

const emitted: Array<{ event: string; payload: unknown }> = [];
let shouldFail = false;
let bumpedCalls: Array<{ domains: string[]; meta?: unknown }> = [];

mock.module("./liveSync.repository.js", {
  namedExports: {
    liveSyncRepository: {
      bump: async (domains: string[], meta?: unknown) => {
        if (shouldFail) throw new Error("db unavailable");
        bumpedCalls.push({ domains, meta });
        return domains.map((domain, index) => ({
          domain,
          version: index + 2,
          lastEntityId: (meta as { entityId?: string | null } | undefined)?.entityId ?? null,
          lastAction: (meta as { action?: string | null } | undefined)?.action ?? null,
          updatedAt: "2026-12-11T00:00:00.000Z"
        }));
      },
      getAll: async () => [
        { domain: "vouchers", version: 5, lastEntityId: "v1", lastAction: "VOUCHER_ACTIVATED", updatedAt: "2026-12-11T00:00:00.000Z" },
        { domain: "courts", version: 3, lastEntityId: "c1", lastAction: "COURT_APPROVED", updatedAt: "2026-12-11T00:00:00.000Z" }
      ],
      getUserRealtimeState: async (userId: string) =>
        userId === "u-locked"
          ? { locked: true, unreadCount: 0, latestNotification: null }
          : {
              locked: false,
              unreadCount: 2,
              latestNotification: {
                id: "n1",
                title: "Thông báo mới",
                content: "Nội dung",
                type: "SYSTEM",
                metadata: null,
                isRead: false,
                createdAt: "2026-12-11T00:00:00.000Z"
              }
            }
    }
  }
});

mock.module("../realtime/realtime.service.js", {
  namedExports: {
    realtimeService: {
      toPublic: (event: string, payload: unknown) => {
        emitted.push({ event, payload });
      }
    }
  }
});

const { liveSyncService } = await import("./liveSync.service.js");

describe("liveSyncService", () => {
  beforeEach(() => {
    shouldFail = false;
    emitted.length = 0;
    bumpedCalls = [];
  });

  it("bumps domain versions and broadcasts sync:updated", async () => {
    await liveSyncService.bump(["vouchers", "notifications"], { entityId: "v123", action: "VOUCHER_ACTIVATED" });
    assert.equal(bumpedCalls.length, 1);
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].event, "sync:updated");
    assert.deepEqual((emitted[0].payload as any).versions, { vouchers: 2, notifications: 3 });
  });

  it("swallows repository errors so admin mutations never fail", async () => {
    shouldFail = true;
    await assert.doesNotReject(() => liveSyncService.bump(["courts"], { entityId: "c1", action: "COURT_APPROVED" }));
    assert.equal(emitted.length, 0);
  });

  it("returns domain versions, metadata, and optional user realtime state", async () => {
    const anon = await liveSyncService.snapshot();
    assert.deepEqual(anon.versions, { vouchers: 5, courts: 3 });
    assert.equal(anon.meta.vouchers.lastAction, "VOUCHER_ACTIVATED");
    assert.equal(anon.userState, null);

    const authed = await liveSyncService.snapshot("u-active");
    assert.equal(authed.userState?.locked, false);
    assert.equal(authed.userState?.unreadCount, 2);
    assert.equal(authed.userState?.latestNotification?.id, "n1");

    const locked = await liveSyncService.snapshot("u-locked");
    assert.equal(locked.userState?.locked, true);
  });
});
