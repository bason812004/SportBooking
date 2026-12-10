import assert from "node:assert/strict";
import { mock, test } from "node:test";

const env: { CRON_SECRET?: string } = {};
mock.module("../config/env.js", { namedExports: { env } });
const { cronSecretMiddleware } = await import("./cronSecret.middleware.js");

function call(authorization?: string) {
  let passed: unknown = "not called";
  const req = { headers: authorization === undefined ? {} : { authorization } } as any;
  cronSecretMiddleware(req, {} as any, (error?: unknown) => {
    passed = error;
  });
  return passed as { statusCode?: number } | undefined;
}

test("refuses every call while CRON_SECRET is not set", () => {
  delete env.CRON_SECRET;
  assert.equal(call("Bearer anything-at-all-here")?.statusCode, 403);
});

test("refuses a missing or wrong secret", () => {
  env.CRON_SECRET = "a-long-random-cron-secret";
  assert.equal(call()?.statusCode, 401);
  assert.equal(call("a-long-random-cron-secret")?.statusCode, 401);
  assert.equal(call("Bearer a-long-random-cron-secreT")?.statusCode, 401);
});

test("lets the scheduler through with the right bearer secret", () => {
  env.CRON_SECRET = "a-long-random-cron-secret";
  assert.equal(call("Bearer a-long-random-cron-secret"), undefined);
});
