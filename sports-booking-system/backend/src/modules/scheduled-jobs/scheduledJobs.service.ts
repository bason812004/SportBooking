import { env } from "../../config/env.js";
import { bookingOverdueService } from "../booking-overdue/bookingOverdue.service.js";
import { bookingReminderService } from "../booking-reminders/bookingReminder.service.js";
import { deliverPendingAdminNotifications } from "../notifications/notificationOutbox.service.js";
import { expireOverdueQrPayments } from "../payments/payment.expiry.js";
import { pollPendingPayments } from "../payments/payment.poller.js";

/**
 * The background jobs without a long-running process. server.ts runs them on timers; Vercel runs only request
 * handlers, so there they run from:
 * - runAll: every job once, called by a scheduler through /api/internal/jobs/run (docs/DEPLOYMENT.md);
 * - runDueRequestJobs: the light jobs, at most once a minute per server instance, before a request (api/index.js),
 *   so an abandoned QR frees its slots, money a missed webhook never reported is still found at the provider, and
 *   admins get their notices, even when no scheduler is set up.
 * Every job is safe to run twice at once (two instances, or a timer and a scheduler): QR expiry claims each payment
 * with a conditional update, the provider poll applies money through applyWebhook (idempotent, as a webhook and the
 * poll can already meet), the admin outbox locks its rows, and the overdue job re-checks each booking in a
 * Serializable transaction.
 */

export type JobOutcome = { ok: true; ms: number; result: unknown } | { ok: false; ms: number; error: string } | { ok: true; skipped: string };

async function runJob(name: string, job: () => Promise<unknown>): Promise<JobOutcome> {
  const started = Date.now();
  try {
    const result = await job();
    return { ok: true, ms: Date.now() - started, result };
  } catch (error) {
    console.error(`[ScheduledJobs] ${name} failed:`, error);
    return { ok: false, ms: Date.now() - started, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Request ticks on one instance are at least this far apart. */
export const REQUEST_JOBS_EVERY_MS = 60_000;
/** A request waits this long at most for its tick; a slower tick finishes in the background. */
export const REQUEST_JOBS_WAIT_MS = 3_000;
/** QR payments one request tick expires; the rest wait for the next tick. */
const REQUEST_JOBS_EXPIRY_BATCH = 20;
/** Open payments one request tick asks the provider about, newest first (one HTTP call each). */
export const REQUEST_JOBS_POLL_BATCH = 5;

let lastRequestJobsAt = 0;
let requestJobsRunning = false;
let lastPatternRemindersAt = 0;

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms).unref());
}

export const scheduledJobsService = {
  /**
   * One pass of every background job, in order: ask the payment provider about open payments first (so a payment
   * whose webhook lagged is confirmed before expiry runs), then expire overdue QR holds, deliver queued admin notices,
   * remind and finish overdue bookings, and, when switched on, the booking-pattern reminders (no more often than
   * BOOKING_REMINDER_INTERVAL_MS on this instance; the job itself never sends the same reminder twice). One job
   * failing does not stop the others.
   */
  async runAll(now = Date.now()) {
    const providerPoll = await runJob("providerPoll", () => pollPendingPayments());
    const expiredPayments = await runJob("expiredPayments", () => expireOverdueQrPayments());
    const adminNotifications = await runJob("adminNotifications", () => deliverPendingAdminNotifications());
    const overdueBookings = await runJob("overdueBookings", () => bookingOverdueService.runOnce());

    let patternReminders: JobOutcome = { ok: true, skipped: "BOOKING_REMINDER_ENABLED is off" };
    if (env.BOOKING_REMINDER_ENABLED) {
      if (now - lastPatternRemindersAt >= env.BOOKING_REMINDER_INTERVAL_MS) {
        lastPatternRemindersAt = now;
        patternReminders = await runJob("patternReminders", () => bookingReminderService.runDetectionAndNotify());
      } else {
        patternReminders = { ok: true, skipped: "ran less than BOOKING_REMINDER_INTERVAL_MS ago" };
      }
    }

    return { expiredPayments, providerPoll, adminNotifications, overdueBookings, patternReminders };
  },

  /**
   * The light jobs a request runs itself when the last tick on this instance is a minute old: expiring overdue QR
   * holds, asking the provider about the newest open payments (the two booking writes allowed on any request, see
   * CLAUDE.md) and delivering queued admin notices. The two payment jobs never touch the same payment: the poll asks
   * only about unexpired ones, the expiry takes only expired ones. Resolves when they finish or after
   * REQUEST_JOBS_WAIT_MS, whichever comes first; never rejects.
   */
  runDueRequestJobs(now = Date.now()): Promise<void> {
    if (requestJobsRunning || now - lastRequestJobsAt < REQUEST_JOBS_EVERY_MS) return Promise.resolve();
    lastRequestJobsAt = now;
    requestJobsRunning = true;
    const tick = Promise.all([
      runJob("expiredPayments", () => expireOverdueQrPayments(REQUEST_JOBS_EXPIRY_BATCH)),
      runJob("providerPoll", () => pollPendingPayments(REQUEST_JOBS_POLL_BATCH)),
      runJob("adminNotifications", () => deliverPendingAdminNotifications())
    ]).then(
      () => undefined,
      () => undefined
    ).finally(() => {
      requestJobsRunning = false;
    });
    return Promise.race([tick, wait(REQUEST_JOBS_WAIT_MS)]);
  }
};
