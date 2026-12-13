import compression from "compression";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { env } from "./config/env.js";
import { getSwaggerSpec } from "./config/swagger.js";
import { errorMiddleware } from "./middlewares/error.middleware.js";
import { performanceLogger } from "./middlewares/performance.middleware.js";
import { ForbiddenError } from "./shared/errors/AppError.js";
import { adminRoutes } from "./modules/admin/admin.routes.js";
import { adminReportRoutes, partnerReportRoutes, recipientReportRoutes } from "./modules/business-report/report.routes.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { blogRoutes } from "./modules/blogs/blog.routes.js";
import { bookingRoutes } from "./modules/bookings/booking.routes.js";
import { categoryRoutes } from "./modules/categories/category.routes.js";
import { courtRoutes } from "./modules/courts/court.routes.js";
import { publicDemandPredictionRoutes, partnerDemandPredictionRoutes } from "./modules/demand-prediction/demandPrediction.routes.js";
import { publicDynamicPricingRoutes, partnerDynamicPricingRoutes } from "./modules/dynamic-pricing/dynamicPricing.routes.js";
import { partnerRoutes } from "./modules/partner/partner.routes.js";
import { recipientRoutes } from "./modules/recipient/recipient.routes.js";
import { notificationRoutes } from "./modules/notifications/notification.routes.js";
import { paymentRoutes } from "./modules/payments/payment.routes.js";
import { payoutRoutes } from "./modules/payouts/payout.routes.js";
import { reportRoutes } from "./modules/reports/report.routes.js";
import { reviewRoutes } from "./modules/reviews/review.routes.js";
import { teamPostRoutes } from "./modules/team-posts/teamPost.routes.js";
import { partnerTournamentRoutes } from "./modules/tournaments/tournamentPrivate.routes.js";
import { tournamentRoutes } from "./modules/tournaments/tournament.routes.js";
import { sportTypeRoutes } from "./modules/sport-types/sportType.routes.js";
import { userRoutes } from "./modules/users/user.routes.js";
import { bookingVoucherRoutes, partnerVoucherRoutes, userVoucherRoutes } from "./modules/vouchers/voucherPrivate.routes.js";
import { voucherRoutes } from "./modules/vouchers/voucher.routes.js";
import { weeklyScheduleRoutes } from "./modules/weekly-schedule/weeklySchedule.routes.js";
import { slotHoldRoutes } from "./modules/slot-holds/slotHold.routes.js";
import { partnerWalletRoutes, adminWalletRoutes } from "./modules/wallets/wallet.routes.js";
import { partnerSettlementRoutes, adminSettlementRoutes } from "./modules/settlements/settlement.routes.js";
import { partnerWithdrawalRoutes, adminWithdrawalRoutes } from "./modules/withdrawals/withdrawal.routes.js";
import { adminBookingReminderRoutes } from "./modules/booking-reminders/bookingReminder.routes.js";
import { uploadRoutes } from "./modules/uploads/upload.routes.js";
import { serviceRoutes } from "./modules/services/service.routes.js";
import { inventoryRoutes } from "./modules/inventory/inventory.routes.js";
import { cashierRoutes } from "./modules/cashier/cashier.routes.js";
import { checkoutRoutes } from "./modules/checkout/checkout.routes.js";
import { chatbotRoutes } from "./modules/chatbot/chatbot.routes.js";
import { scheduledJobRoutes } from "./modules/scheduled-jobs/scheduledJobs.routes.js";
import { liveSyncRoutes } from "./modules/live-sync/liveSync.routes.js";
import { registerWeeklyScheduleCacheInvalidator } from "./modules/realtime/realtime.service.js";
import { invalidateWeeklyScheduleCache } from "./modules/weekly-schedule/weeklySchedule.service.js";

// Register the weekly-schedule invalidator on app boot so both long-running Node (server.ts)
// and Vercel Serverless (api/index.js) always evict stale schedule cache on booking/hold mutations.
registerWeeklyScheduleCacheInvalidator((courtId, weekStart) => {
  invalidateWeeklyScheduleCache(courtId, weekStart);
});

export const app = express();
app.set("trust proxy", 1);

const configuredFrontendOrigins = env.FRONTEND_URL.split(",")
  .map((item) => item.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const allowedOrigins = new Set([
  ...configuredFrontendOrigins,
  ...(env.NODE_ENV !== "production"
    ? [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8081",
        "http://127.0.0.1:8081",
        "http://localhost:19006",
        "http://127.0.0.1:19006"
      ]
    : [])
]);

app.use(helmet());
app.use(compression());
app.use(
  cors({
    origin(origin, callback) {
      const normalized = origin?.replace(/\/+$/, "");
      if (
        !normalized ||
        allowedOrigins.has(normalized) ||
        (env.NODE_ENV !== "production" &&
          /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(normalized))
      ) {
        return callback(null, true);
      }
      return callback(new ForbiddenError("Nguồn truy cập không được phép"));
    },
    credentials: true
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(performanceLogger);

app.get("/", (_req, res) =>
  res.json({
    success: true,
    data: {
      service: "sports-booking-api",
      status: "ok",
      health: "/health",
      ...(env.NODE_ENV !== "production" ? { docs: "/api/docs" } : {})
    }
  })
);
app.get("/health", (_req, res) => res.json({ success: true, data: { status: "ok" } }));
if (env.NODE_ENV !== "production") {
  app.use("/api/docs", swaggerUi.serve, (req: express.Request, res: express.Response, next: express.NextFunction) =>
    swaggerUi.setup(getSwaggerSpec())(req, res, next)
  );
}

const globalApiRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    req.path === "/realtime/sync" ||
    req.path.startsWith("/payments/webhook") ||
    req.path.startsWith("/internal/jobs")
});
app.use("/api", globalApiRateLimit);

const authRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 50, standardHeaders: true, legacyHeaders: false });
app.use("/api/auth", authRateLimit);
app.use("/api/auth", authRoutes);
app.use("/api/courts/:courtId/dynamic-price", publicDynamicPricingRoutes);
app.use("/api/courts/:courtId/demand-prediction", publicDemandPredictionRoutes);
app.use("/api/courts/:courtId/weekly-schedule", weeklyScheduleRoutes);
const slotHoldRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false
});
app.use("/api/courts/:courtId/slot-holds", slotHoldRateLimit, slotHoldRoutes);
app.use("/api/sport-types", sportTypeRoutes);
app.use("/api/courts", courtRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/payouts", payoutRoutes);
app.use("/api/vouchers", voucherRoutes);
app.use("/api/blogs", blogRoutes);
app.use("/api/tournaments", tournamentRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/users", userVoucherRoutes);
app.use("/api/users", notificationRoutes);
app.use("/api/users", userRoutes);
app.use("/api/bookings", bookingVoucherRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/team-posts", teamPostRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/partner/dynamic-pricing", partnerDynamicPricingRoutes);
app.use("/api/partner/demand-prediction", partnerDemandPredictionRoutes);
app.use("/api/partner/vouchers", partnerVoucherRoutes);
app.use("/api/partner/tournaments", partnerTournamentRoutes);
app.use("/api/partner/report", partnerReportRoutes);
app.use("/api/partner/wallet", partnerWalletRoutes);
app.use("/api/partner/settlements", partnerSettlementRoutes);
app.use("/api/partner/withdrawals", partnerWithdrawalRoutes);
app.use("/api/services", serviceRoutes);
app.use("/api/partner/inventory", inventoryRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/cashier", cashierRoutes);
app.use("/api/checkouts", checkoutRoutes);
app.use("/api/chatbot", chatbotRoutes);
app.use("/api/partner", partnerRoutes);
app.use("/api/recipient/report", recipientReportRoutes);
app.use("/api/recipient", recipientRoutes);
app.use("/api/admin/report", adminReportRoutes);
app.use("/api/admin/wallets", adminWalletRoutes);
app.use("/api/admin/settlements", adminSettlementRoutes);
app.use("/api/admin/withdrawals", adminWithdrawalRoutes);
app.use("/api/admin/booking-reminders", adminBookingReminderRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/realtime", liveSyncRoutes);
app.use("/api/internal/jobs", scheduledJobRoutes);

app.use(errorMiddleware);
