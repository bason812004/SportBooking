let cachedApp = null;
let initPromise = null;
let requestJobs = null;

async function loadApp() {
  if (cachedApp) return cachedApp;
  const { app } = await import("../dist/app.js");
  cachedApp = app;
  // Vercel runs no timers between requests (server.ts is never started here): requests themselves expire abandoned
  // QR holds, ask the payment provider about the newest open payments (a missed webhook) and deliver admin notices,
  // at most once a minute per instance (modules/scheduled-jobs).
  requestJobs = await import("../dist/modules/scheduled-jobs/scheduledJobs.service.js")
    .then((m) => m.scheduledJobsService)
    .catch((error) => {
      console.error("[Vercel Backend] Request jobs unavailable:", error);
      return null;
    });

  return cachedApp;
}

/**
 * The modules' startup schema checks, started only by a request that waits for them. Started from /health or / as
 * well (which do not wait), they kept running after the response; Vercel froze the instance in the middle of
 * `alter table reviews`, the session kept the table's lock, and every request of every new instance hung until the
 * 30s cut (12/12). The statements themselves go through shared/utils/startupDdl.ts (lock_timeout, no lock when the
 * schema is already up to date).
 */
function ensureTables() {
  if (!initPromise) {
    initPromise = Promise.all([
      import("../dist/modules/team-posts/teamPost.repository.js").then((m) => m.ensureTeamChatTables()).catch(() => {}),
      import("../dist/modules/reviews/review.repository.js").then((m) => m.ensureReviewTables()).catch(() => {}),
      import("../dist/modules/bookings/booking.repository.js").then((m) => m.ensureBookingTables()).catch(() => {}),
      import("../dist/modules/services/service.repository.js").then((m) => m.ensureServiceTables()).catch(() => {})
    ]);
  }
  return initPromise;
}

export default async function handler(req, res) {
  try {
    const app = await loadApp();
    if (req.url !== "/health" && req.url !== "/") {
      await ensureTables();
      if (
        requestJobs &&
        req.method !== "OPTIONS" &&
        !req.url.startsWith("/api/internal/jobs") &&
        !req.url.startsWith("/api/realtime/sync")
      ) {
        await requestJobs.runDueRequestJobs();
      }
    }
    return app(req, res);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[Vercel Backend Boot Error]", error);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify({
        success: false,
        error: "BACKEND_BOOT_ERROR",
        message: process.env.NODE_ENV === "production" ? "Máy chủ tạm thời không khả dụng" : message
      })
    );
  }
}
