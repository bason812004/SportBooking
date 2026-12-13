import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

const calls: string[] = [];
let overdueFails = false;
let expiryFails = false;
const env = { BOOKING_REMINDER_ENABLED: false, BOOKING_REMINDER_INTERVAL_MS: 21_600_000 };

mock.module("../../config/env.js", { namedExports: { env } });
mock.module("../payments/payment.expiry.js", {
  namedExports: {
    expireOverdueQrPayments: async (limit?: number) => {
      calls.push(`expire:${limit ?? "all"}`);
      if (expiryFails) throw new Error("database unreachable");
      return 2;
    }
  }
});
mock.module("../payments/payment.poller.js", {
  namedExports: { pollPendingPayments: async (limit?: number) => { calls.push(`poll:${limit ?? "all"}`); return 0; } }
});
mock.module("../notifications/notificationOutbox.service.js", {
  namedExports: { deliverPendingAdminNotifications: async () => { calls.push("outbox"); return 1; } }
});
mock.module("../booking-overdue/bookingOverdue.service.js", {
  namedExports: {
    bookingOverdueService: {
      runOnce: async () => {
        calls.push("overdue");
        if (overdueFails) throw new Error("wallet check failed");
        return { finished: 1, reminded: 0 };
      }
    }
  }
});
mock.module("../booking-reminders/bookingReminder.service.js", {
  namedExports: { bookingReminderService: { runDetectionAndNotify: async () => { calls.push("patterns"); return { candidates: 0, sent: 0 }; } } }
});

let caseId = 0;
async function loadService() {
  caseId += 1;
  const mod = await import(`./scheduledJobs.service.js?case=${caseId}`);
  return mod as typeof import("./scheduledJobs.service.js");
}

beforeEach(() => {
  calls.length = 0;
  overdueFails = false;
  expiryFails = false;
  env.BOOKING_REMINDER_ENABLED = false;
});

test("runAll runs every job once, polling the provider before expiring QR holds", async () => {
  const { scheduledJobsService } = await loadService();
  const result = await scheduledJobsService.runAll();

  assert.deepEqual(calls, ["poll:all", "expire:all", "outbox", "overdue"]);
  assert.deepEqual(result.expiredPayments, { ...result.expiredPayments, ok: true, result: 2 });
  assert.deepEqual(result.patternReminders, { ok: true, skipped: "BOOKING_REMINDER_ENABLED is off" });
});

test("one failing job does not stop the others", async () => {
  overdueFails = true;
  expiryFails = true;
  const { scheduledJobsService } = await loadService();
  const result = await scheduledJobsService.runAll();

  assert.deepEqual(calls, ["poll:all", "expire:all", "outbox", "overdue"]);
  assert.equal(result.expiredPayments.ok, false);
  assert.equal(result.overdueBookings.ok, false);
  assert.equal(result.adminNotifications.ok, true);
});

test("pattern reminders run when switched on, no more often than their interval", async () => {
  env.BOOKING_REMINDER_ENABLED = true;
  const { scheduledJobsService } = await loadService();
  const start = 1_000_000_000_000;

  await scheduledJobsService.runAll(start);
  const again = await scheduledJobsService.runAll(start + 60_000);
  await scheduledJobsService.runAll(start + env.BOOKING_REMINDER_INTERVAL_MS);

  assert.equal(calls.filter((call) => call === "patterns").length, 2);
  assert.equal((again.patternReminders as { skipped?: string }).skipped, "ran less than BOOKING_REMINDER_INTERVAL_MS ago");
});

test("a request runs the light jobs, provider poll included (a missed webhook), at most once a minute per instance", async () => {
  const { scheduledJobsService, REQUEST_JOBS_EVERY_MS, REQUEST_JOBS_POLL_BATCH } = await loadService();
  const start = 1_000_000_000_000;
  const tickCalls = ["expire:20", "outbox", `poll:${REQUEST_JOBS_POLL_BATCH}`];

  await scheduledJobsService.runDueRequestJobs(start);
  await scheduledJobsService.runDueRequestJobs(start + 1_000);
  assert.deepEqual(calls.sort(), tickCalls);

  calls.length = 0;
  await scheduledJobsService.runDueRequestJobs(start + REQUEST_JOBS_EVERY_MS);
  assert.deepEqual(calls.sort(), tickCalls);
});

test("a failing request job never fails the request", async () => {
  expiryFails = true;
  const { scheduledJobsService } = await loadService();

  await assert.doesNotReject(scheduledJobsService.runDueRequestJobs(1_000_000_000_000));
  assert.ok(calls.includes("outbox"));
});
