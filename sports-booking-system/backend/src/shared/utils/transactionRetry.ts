import { Prisma } from "@prisma/client";

/** Postgres SQLSTATEs of a transaction that lost a race and can simply run again: serialization failure, deadlock. */
const RETRYABLE_SQLSTATES = new Set(["40001", "40P01"]);

export const SERIALIZABLE_MAX_ATTEMPTS = 6;

/**
 * True when Postgres aborted a Serializable transaction because of a concurrent one (Prisma P2034, or a raw query
 * failing with 40001/40P01). Nothing of the aborted transaction was saved.
 */
export function isSerializationFailure(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (error.code === "P2034") return true;
  const sqlState = (error.meta as { code?: unknown } | undefined)?.code;
  return typeof sqlState === "string" && RETRYABLE_SQLSTATES.has(sqlState);
}

/** 10-40 ms, 20-80 ms, 40-160 ms... (capped): random, so transactions that collided do not collide again in step. */
function backoffMs(attempt: number) {
  const base = Math.min(10 * 2 ** (attempt - 1), 160);
  return base + Math.floor(Math.random() * base * 3);
}

/**
 * Runs a Serializable transaction again when Postgres aborts it for a concurrent one, as Postgres asks of
 * applications using that level. Each run checks everything again (an overlapping booking committed meanwhile is
 * then seen and refused as usual), so retrying never lets a conflict through. Bookings of different slots, even of
 * different courts, can abort each other because they read the same rows; without a retry the customer got
 * "vui lòng thử lại" for a free slot.
 *
 * `beforeRetry` resets what the aborted run left outside the database (e.g. collected stock alerts) before the next.
 */
export async function retrySerializable<T>(
  run: () => Promise<T>,
  options: { attempts?: number; beforeRetry?: () => void } = {}
): Promise<T> {
  const attempts = options.attempts ?? SERIALIZABLE_MAX_ATTEMPTS;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      if (attempt >= attempts || !isSerializationFailure(error)) throw error;
      options.beforeRetry?.();
      await new Promise((resolve) => setTimeout(resolve, backoffMs(attempt)));
    }
  }
}
