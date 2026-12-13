import crypto from "node:crypto";
import { prisma } from "../../config/db.js";
import { env } from "../../config/env.js";

let lastMs = 0;
let seqInMs = 0;

/**
 * Generates a globally unique positive safe integer string (<= Number.MAX_SAFE_INTEGER)
 * suitable for PayOS `orderCode`. Uses Postgres sequence `seq_payos_order_code` when
 * migrated, falling back to a monotonic high-entropy value otherwise.
 */
export async function nextPayosOrderCode(): Promise<string> {
  try {
    if (typeof (prisma as { $queryRaw?: unknown }).$queryRaw === "function") {
      const rows = await prisma.$queryRaw<Array<{ nextval: bigint | number | string }>>`
        SELECT nextval('seq_payos_order_code') AS nextval
      `;
      if (rows?.[0]?.nextval != null) {
        return String(rows[0].nextval);
      }
    }
  } catch {
    // Sequence may not be migrated yet in local/test DB; fall back safely.
  }

  const now = Date.now();
  if (now === lastMs) {
    seqInMs = (seqInMs + 1) % 1000;
  } else {
    lastMs = now;
    seqInMs = crypto.randomInt(0, 1000);
  }
  const epochOffset = Math.max(1, now - 1_577_836_800_000); // ms since 2020-01-01
  return String(epochOffset * 1000 + seqInMs);
}

/**
 * Best-effort cancellation of a PayOS payment link if the local booking transaction
 * failed or conflicted after creating the provider link, preventing orphan QR payments.
 */
export async function cancelPayosOrderLink(externalOrderId: string, reason = "Booking conflict or creation aborted"): Promise<void> {
  if (env.PAYMENT_PROVIDER !== "PAYOS" || !env.PAYMENT_API_KEY || !env.PAYMENT_SECRET_KEY) return;
  const orderCode = Number.parseInt(externalOrderId, 10);
  if (!Number.isSafeInteger(orderCode) || orderCode <= 0) return;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      await fetch(`https://api-merchant.payos.vn/v2/payment-requests/${orderCode}/cancel`, {
        method: "POST",
        headers: {
          "x-client-id": env.PAYMENT_API_KEY,
          "x-api-key": env.PAYMENT_SECRET_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ cancellationReason: reason }),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    console.warn(`[PayOS] Best-effort cancel failed for orderCode=${orderCode}:`, error);
  }
}
