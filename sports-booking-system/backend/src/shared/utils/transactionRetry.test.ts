import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { isSerializationFailure, retrySerializable } from "./transactionRetry.js";

const knownError = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError("db error", { code, clientVersion: "test", meta });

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
});
