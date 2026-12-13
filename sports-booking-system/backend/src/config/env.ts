import dotenv from "dotenv";
import { z } from "zod";
import { deployedWithoutProductionMode, missingProductionSettings } from "./productionEnv.js";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().default(8080),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_SECRET: z.string().min(24, "JWT_SECRET should be at least 24 characters"),
  JWT_ACCESS_SECRET: z.string().optional(),
  JWT_REFRESH_SECRET: z.string().optional(),
  JWT_EXPIRES_IN: z.string().default("7d"),
  ACCESS_TOKEN_EXPIRES_IN: z.string().default("7d"),
  REFRESH_TOKEN_EXPIRES_IN: z.string().default("7d"),
  BCRYPT_SALT_ROUNDS: z.coerce.number().default(10),
  GOOGLE_CLIENT_ID: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM_NAME: z.string().default("Sports Booking System"),
  MAIL_FROM_ADDRESS: z.string().email().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  CLOUDINARY_FOLDER: z.string().default("sports-booking"),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  FRONTEND_URL: z.string().default("http://localhost:5173"),
  PAYMENT_PROVIDER: z.string().default("LOCAL_QR"),
  PAYMENT_API_KEY: z.string().optional(),
  PAYMENT_SECRET_KEY: z.string().optional(),
  PAYMENT_WEBHOOK_SECRET: z.string().optional(),
  PAYMENT_RETURN_URL: z.string().optional(),
  PAYMENT_WEBHOOK_URL: z.string().optional(),
  PAYMENT_BANK_ID: z.string().default("mbbank"),
  PAYMENT_BANK_ACCOUNT: z.string().default("0123456789"),
  PAYMENT_BANK_OWNER: z.string().default("SPORT BOOKING DEMO"),
  PAYMENT_QR_EXPIRES_MINUTES: z.coerce.number().int().positive().default(15),
  BOOKING_HOLD_EXPIRES_MINUTES: z.coerce.number().int().positive().default(15),
  // manual: an admin approves, transfers from the bank and confirms "Đã chuyển khoản".
  // fake: development simulator that auto-confirms transfers without moving money (refused in production).
  PAYOUT_PROVIDER: z.enum(["manual", "fake"]).default("manual"),
  PAYOUT_WEBHOOK_SECRET: z.string().optional(),
  PAYOUT_FAKE_SUCCESS_RATE: z.coerce.number().min(0).max(1).default(0.8),
  APP_BASE_URL: z.string().default("http://localhost:8080"),
  // 0 = every withdrawal waits for an admin. A positive amount auto-approves requests up to it.
  WITHDRAWAL_AUTO_APPROVE_LIMIT: z.coerce.number().min(0).default(0),
  ML_SERVICE_URL: z.string().optional(),
  ML_API_KEY: z.string().optional(),
  ML_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(2000),
  ML_MIN_HISTORY: z.coerce.number().int().positive().default(50),
  // Court coordinates looked up from the address when a court is saved (shared/services/geocoding.service.ts).
  // OpenStreetMap Nominatim asks each application to name itself in the User-Agent; "off" skips the lookup.
  GEOCODING_PROVIDER: z.enum(["nominatim", "off"]).default("nominatim"),
  GEOCODING_BASE_URL: z.string().url().default("https://nominatim.openstreetmap.org"),
  GEOCODING_USER_AGENT: z.string().default("court-address-geocoder/1.0"),
  GEOCODING_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default("claude-sonnet-5"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-3.6-flash"),
  CHATBOT_LLM_PROVIDER: z.enum(["anthropic", "gemini"]).default("gemini"),
  CHATBOT_MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(1024),
  CHATBOT_TIMEOUT_MS: z.coerce.number().int().positive().default(45000),
  CHATBOT_MAX_TOOL_LOOPS: z.coerce.number().int().positive().default(6),
  BOOKING_REMINDER_ENABLED: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  BOOKING_REMINDER_INTERVAL_MS: z.coerce.number().int().positive().default(21_600_000),
  BOOKING_REMINDER_LOOKBACK_WEEKS: z.coerce.number().int().positive().default(8),
  BOOKING_REMINDER_MIN_OCCURRENCES: z.coerce.number().int().positive().default(3),
  BOOKING_REMINDER_LEAD_DAYS: z.coerce.number().int().min(1).default(2),
  BOOKING_REMINDER_VOUCHER_ID: z.string().optional(),
  // Bookings still open after their end time: staff are reminded after REMIND hours, the system finishes them after
  // FINISH hours (see booking-overdue). 0 turns that step off.
  BOOKING_OVERDUE_REMIND_HOURS: z.coerce.number().int().min(0).default(2),
  BOOKING_AUTO_FINISH_HOURS: z.coerce.number().int().min(0).default(48),
  BOOKING_OVERDUE_INTERVAL_MS: z.coerce.number().int().positive().default(900_000),
  // Opens GET/POST /api/internal/jobs/run (Authorization: Bearer <CRON_SECRET>): one pass of the background jobs, for a
  // host with no long-running process (Vercel). Unset, the endpoint refuses every call.
  CRON_SECRET: z.string().min(16, "CRON_SECRET should be at least 16 characters").optional()
});

// Treat empty env strings (common when leaving optional fields blank in Vercel/Render UI) as unset.
const normalizedRawEnv = Object.fromEntries(
  Object.entries(process.env).map(([key, value]) => [key, typeof value === "string" && value.trim() === "" ? undefined : value])
);

export const env = envSchema.parse(normalizedRawEnv);

// A deployed server refuses to start on development settings (docs/DEPLOYMENT.md).
if (deployedWithoutProductionMode(normalizedRawEnv)) {
  throw new Error(
    "NODE_ENV=production is required on a hosted server: development mode lets customers mark payments paid (dev-complete) and accepts any CORS origin."
  );
}
if (env.NODE_ENV === "production") {
  const missing = missingProductionSettings(normalizedRawEnv);
  if (missing.length) {
    throw new Error(`Missing production settings: ${missing.join(", ")}. See docs/DEPLOYMENT.md.`);
  }
}
