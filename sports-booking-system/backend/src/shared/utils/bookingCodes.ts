import { randomInt } from "node:crypto";

/** Crockford base32: digits and capitals without I, L, O, U, so a code read out at the counter is not misheard. */
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * A booking code: prefix + UTC yyMMddHHmmss + 5 random characters, 19 characters like before, so the counter's
 * bank-transfer content ("SPPAY" + this code, 24 characters) does not grow. 32^5 (33.5 million) codes per second,
 * where the old 3 random digits (900) clashed as soon as a few dozen bookings were made in the same second
 * (409 DUPLICATE on the unique booking_code).
 */
export function generateBookingCode(prefix: "BK" | "WI", now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:.TZ]/g, "").slice(2, 14);
  let suffix = "";
  for (let index = 0; index < 5; index += 1) suffix += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `${prefix}${stamp}${suffix}`;
}

let lastOrderCode = 0;

/**
 * The payment's external order id, also payOS's numeric orderCode. It stays the current time in milliseconds (13
 * digits), the size payOS already accepts in production (its API documents orderCode only as an integer), but is
 * strictly increasing in this process: two payments made in the same millisecond get consecutive codes instead of
 * the same Date.now() (409 DUPLICATE on the unique external_order_id; payOS too refuses a reused orderCode).
 */
export function generatePaymentOrderCode(now = Date.now()): string {
  lastOrderCode = Math.max(now, lastOrderCode + 1);
  return String(lastOrderCode);
}
