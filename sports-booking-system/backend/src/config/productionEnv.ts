type RawEnv = Record<string, string | undefined>;

/** Variables hosting platforms set on their servers (Render, Railway, Fly.io, Heroku, Cloud Run, Vercel). */
const HOSTING_MARKERS = ["RENDER", "RAILWAY_ENVIRONMENT", "FLY_APP_NAME", "DYNO", "K_SERVICE", "VERCEL"];

const isSet = (raw: RawEnv, key: string) => Boolean(raw[key]?.trim());
const isLocalUrl = (value?: string) => !value?.trim() || /\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)([:/]|$)/i.test(value);

/**
 * A hosted server running in development mode: the dev-complete payment shortcut is open to every customer and
 * CORS accepts any origin. NODE_ENV=production is the only switch that turns both off.
 */
export function deployedWithoutProductionMode(raw: RawEnv) {
  return raw.NODE_ENV !== "production" && HOSTING_MARKERS.some((key) => isSet(raw, key));
}

/**
 * Settings a production server must be given explicitly, because their development defaults would send customers to
 * localhost or partners' commission payments to a developer's bank account. Empty when the server is ready.
 */
export function missingProductionSettings(raw: RawEnv) {
  const missing: string[] = [];
  if (isLocalUrl(raw.FRONTEND_URL)) missing.push("FRONTEND_URL");
  for (const key of ["PAYMENT_BANK_ID", "PAYMENT_BANK_ACCOUNT", "PAYMENT_BANK_OWNER"]) {
    if (!isSet(raw, key)) missing.push(key);
  }
  if (raw.PAYMENT_PROVIDER?.trim().toUpperCase() === "PAYOS") {
    for (const key of ["PAYMENT_API_KEY", "PAYMENT_SECRET_KEY", "PAYMENT_WEBHOOK_SECRET"]) {
      if (!isSet(raw, key)) missing.push(key);
    }
    if (isLocalUrl(raw.PAYMENT_RETURN_URL)) missing.push("PAYMENT_RETURN_URL");
  }
  if (raw.PAYOUT_PROVIDER === "fake") missing.push("PAYOUT_PROVIDER (fake is for development only)");
  return missing;
}
