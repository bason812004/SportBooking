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

/** Each key's queue, as the promise that settles once the last task queued under it has finished. */
const turnTails = new Map<string, Promise<void>>();

/** How long a task waits for the earlier ones under its key before it runs anyway. */
export const TURN_MAX_WAIT_MS = 10_000;

/**
 * Runs `task` once every task queued before it under the same `key` in this process has finished: one at a time, in
 * arrival order. Tasks under other keys run alongside. A task waits at most `maxWaitMs`, then runs anyway.
 */
export async function runInTurn<T>(key: string, task: () => Promise<T>, maxWaitMs = TURN_MAX_WAIT_MS): Promise<T> {
  const previous = turnTails.get(key) ?? Promise.resolve();
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const tail = previous.then(() => finished);
  turnTails.set(key, tail);

  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([previous, new Promise<void>((resolve) => (timer = setTimeout(resolve, maxWaitMs)))]);
  clearTimeout(timer);
  try {
    return await task();
  } finally {
    finish();
    if (turnTails.get(key) === tail) turnTails.delete(key);
  }
}

/**
 * The queue key of the transactions that create bookings of one court, online and at the counter. Two of them always
 * read and write the same part of the schedule index, so run together one of them is aborted even for different
 * slots; queued, neither is. Postgres still decides across server processes, so the queue only saves retries.
 */
export function bookingQueueKey(courtId: string) {
  return `booking:${courtId}`;
}

/**
 * Runs a Serializable transaction again when Postgres aborts it for a concurrent one, as Postgres asks of
 * applications using that level. Each run checks everything again (an overlapping booking committed meanwhile is
 * then seen and refused as usual), so retrying never lets a conflict through. Bookings of different slots, even of
 * different courts, can abort each other because they read the same rows; without a retry the customer got
 * "vui lòng thử lại" for a free slot.
 *
 * `beforeRetry` resets what the aborted run left outside the database (e.g. collected stock alerts) before the next.
 * `queueKey` runs the transaction (with its retries) after the earlier ones under that key in this process
 * (`runInTurn`), so transactions that would abort each other wait instead.
 */
export async function retrySerializable<T>(
  run: () => Promise<T>,
  options: { attempts?: number; beforeRetry?: () => void; queueKey?: string } = {}
): Promise<T> {
  const attempts = options.attempts ?? SERIALIZABLE_MAX_ATTEMPTS;
  const runWithRetries = async () => {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await run();
      } catch (error) {
        if (attempt >= attempts || !isSerializationFailure(error)) throw error;
        options.beforeRetry?.();
        await new Promise((resolve) => setTimeout(resolve, backoffMs(attempt)));
      }
    }
  };
  return options.queueKey ? runInTurn(options.queueKey, runWithRetries) : runWithRetries();
}
