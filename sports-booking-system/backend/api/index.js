let cachedApp = null;
let initPromise = null;
let requestJobs = null;

async function loadApp() {
  if (cachedApp) return cachedApp;
  const { app } = await import("../dist/app.js");
  cachedApp = app;
  // Vercel runs no timers between requests (server.ts is never started here): requests themselves expire abandoned
  // QR holds and deliver admin notices, at most once a minute per instance (modules/scheduled-jobs).
  requestJobs = await import("../dist/modules/scheduled-jobs/scheduledJobs.service.js")
    .then((m) => m.scheduledJobsService)
    .catch((error) => {
      console.error("[Vercel Backend] Request jobs unavailable:", error);
      return null;
    });

  if (!initPromise) {
    initPromise = Promise.all([
      import("../dist/modules/team-posts/teamPost.repository.js").then((m) => m.ensureTeamChatTables()).catch(() => {}),
      import("../dist/modules/reviews/review.repository.js").then((m) => m.ensureReviewTables()).catch(() => {}),
      import("../dist/modules/bookings/booking.repository.js").then((m) => m.ensureBookingTables()).catch(() => {}),
      import("../dist/modules/services/service.repository.js").then((m) => m.ensureServiceTables()).catch(() => {})
    ]);
  }

  return cachedApp;
}

export default async function handler(req, res) {
  try {
    const app = await loadApp();
    if (req.url !== "/health" && req.url !== "/") {
      await initPromise;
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
