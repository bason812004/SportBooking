import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { bookingQueueKey, isSerializationFailure, retrySerializable, runInTurn } from "./transactionRetry.js";

const knownError = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError("db error", { code, clientVersion: "test", meta });

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A task that records when it starts and ends in `log`, taking `ms`. */
const logged = (log: string[], name: string, ms: number, fail = false) => async () => {
  log.push(`${name} start`);
  await pause(ms);
  log.push(`${name} end`);
  if (fail) throw new Error(`${name} failed`);
  return name;
};

describe("runInTurn", () => {
  it("runs tasks with one key one at a time, in arrival order", async () => {
    const log: string[] = [];
    const results = await Promise.all([
      runInTurn("court:a", logged(log, "first", 20)),
      runInTurn("court:a", logged(log, "second", 5)),
      runInTurn("court:a", logged(log, "third", 1))
    ]);
    assert.deepEqual(results, ["first", "second", "third"]);
    assert.deepEqual(log, ["first start", "first end", "second start", "second end", "third start", "third end"]);
  });

  it("runs tasks with different keys alongside", async () => {
    const log: string[] = [];
    await Promise.all([runInTurn("court:a", logged(log, "a", 20)), runInTurn("court:b", logged(log, "b", 1))]);
    assert.deepEqual(log, ["a start", "b start", "b end", "a end"]);
  });

  it("a failed task passes its error on and lets the next one run", async () => {
    const log: string[] = [];
    const [failed, next] = await Promise.allSettled([
      runInTurn("court:a", logged(log, "failing", 5, true)),
      runInTurn("court:a", logged(log, "next", 1))
    ]);
    assert.equal(failed.status, "rejected");
    assert.deepEqual(next, { status: "fulfilled", value: "next" });
    assert.deepEqual(log, ["failing start", "failing end", "next start", "next end"]);
  });

  it("stops waiting after maxWaitMs and runs anyway", async () => {
    const log: string[] = [];
    await Promise.all([runInTurn("court:a", logged(log, "slow", 60)), runInTurn("court:a", logged(log, "impatient", 1), 10)]);
    assert.deepEqual(log, ["slow start", "impatient start", "impatient end", "slow end"]);
  });
});

describe("bookingQueueKey", () => {
  it("is one key per court", () => {
    assert.equal(bookingQueueKey("c0003"), bookingQueueKey("c0003"));
    assert.notEqual(bookingQueueKey("c0003"), bookingQueueKey("c0021"));
  });
});

describe("isSerializationFailure", () => {
  it("recognises Prisma's write conflict and the Postgres serialization/deadlock states", () => {
    assert.equal(isSerializationFailure(knownError("P2034")), true);
    assert.equal(isSerializationFailure(knownError("P2010", { code: "40001" })), true);
    assert.equal(isSerializationFailure(knownError("P2010", { code: "40P01" })), true);
  });

  it("leaves every other failure alone", () => {
    assert.equal(isSerializationFailure(knownError("P2002")), false);
    assert.equal(isSerializationFailure(knownError("P2010", { code: "23505" })), false);
    assert.equal(isSerializationFailure(new Error("P2034")), false);
    assert.equal(isSerializationFailure({ code: "P2034" }), false);
  });
});

describe("retrySerializable", () => {
  it("runs the transaction again after a serialization failure and returns its result", async () => {
    let runs = 0;
    const result = await retrySerializable(async () => {
      runs += 1;
      if (runs < 3) throw knownError("P2034");
      return "booked";
    });
    assert.equal(result, "booked");
    assert.equal(runs, 3);
  });

  it("resets outside state before each new run, never before the first", async () => {
    const alerts: string[] = [];
    let runs = 0;
    let resets = 0;
    await retrySerializable(
      async () => {
        runs += 1;
        alerts.push(`alert from run ${runs}`);
        if (runs === 1) throw knownError("P2034");
      },
      { beforeRetry: () => { resets += 1; alerts.splice(0); } }
    );
    assert.equal(resets, 1);
    assert.deepEqual(alerts, ["alert from run 2"]);
  });

  it("does not retry other errors, such as a slot already booked", async () => {
    let runs = 0;
    const taken = new Error("Khung giờ này đã có người đặt.");
    await assert.rejects(
      retrySerializable(async () => {
        runs += 1;
        throw taken;
      }),
      (error) => error === taken
    );
    assert.equal(runs, 1);
  });

  it("gives up after the last attempt and passes the serialization failure on", async () => {
    let runs = 0;
    await assert.rejects(
      retrySerializable(
        async () => {
          runs += 1;
          throw knownError("P2034");
        },
        { attempts: 3 }
      ),
      (error) => isSerializationFailure(error)
    );
    assert.equal(runs, 3);
  });

  it("with a queueKey, a transaction and its retries finish before the next one under that key starts", async () => {
    const log: string[] = [];
    let firstRuns = 0;
    await Promise.all([
      retrySerializable(
        async () => {
          firstRuns += 1;
          log.push(`first run ${firstRuns}`);
          if (firstRuns === 1) throw knownError("P2034");
        },
        { queueKey: bookingQueueKey("c1") }
      ),
      retrySerializable(async () => void log.push("second run 1"), { queueKey: bookingQueueKey("c1") })
    ]);
    assert.deepEqual(log, ["first run 1", "first run 2", "second run 1"]);
  });
});
