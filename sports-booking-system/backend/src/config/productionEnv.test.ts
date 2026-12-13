import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { deployedWithoutProductionMode, missingProductionSettings } from "./productionEnv.js";

const ready = {
  NODE_ENV: "production",
  FRONTEND_URL: "https://sportbooking.vercel.app",
  PAYMENT_BANK_ID: "mbbank",
  PAYMENT_BANK_ACCOUNT: "0123456789",
  PAYMENT_BANK_OWNER: "CONG TY SPORT BOOKING",
  PAYMENT_PROVIDER: "PAYOS",
  PAYMENT_API_KEY: "client-id",
  PAYMENT_SECRET_KEY: "api-key",
  PAYMENT_WEBHOOK_SECRET: "checksum-key",
  PAYMENT_RETURN_URL: "https://sportbooking.vercel.app/user/bookings"
};

describe("production settings", () => {
  test("a server with every setting given is ready", () => {
    assert.deepEqual(missingProductionSettings(ready), []);
  });

  test("names the frontend address when it is missing or still localhost", () => {
    assert.deepEqual(missingProductionSettings({ ...ready, FRONTEND_URL: undefined }), ["FRONTEND_URL"]);
    assert.deepEqual(missingProductionSettings({ ...ready, FRONTEND_URL: "http://localhost:5173" }), ["FRONTEND_URL"]);
  });

  test("the bank account partners pay commission to must be given, not the development default", () => {
    assert.deepEqual(
      missingProductionSettings({ ...ready, PAYMENT_BANK_ACCOUNT: "", PAYMENT_BANK_OWNER: undefined }),
      ["PAYMENT_BANK_ACCOUNT", "PAYMENT_BANK_OWNER"]
    );
  });

  test("payOS needs its keys and a return address customers can reach; the local QR does not", () => {
    assert.deepEqual(
      missingProductionSettings({ ...ready, PAYMENT_WEBHOOK_SECRET: undefined, PAYMENT_RETURN_URL: "http://localhost:5173/user/bookings" }),
      ["PAYMENT_WEBHOOK_SECRET", "PAYMENT_RETURN_URL"]
    );
    assert.deepEqual(
      missingProductionSettings({ ...ready, PAYMENT_PROVIDER: "LOCAL_QR", PAYMENT_API_KEY: undefined, PAYMENT_RETURN_URL: undefined }),
      []
    );
  });

  test("refuses the fake payout simulator", () => {
    assert.deepEqual(missingProductionSettings({ ...ready, PAYOUT_PROVIDER: "fake" }), ["PAYOUT_PROVIDER (fake is for development only)"]);
  });

  test("a hosted server must run in production mode; a developer's machine need not", () => {
    assert.equal(deployedWithoutProductionMode({ RENDER: "true" }), true);
    assert.equal(deployedWithoutProductionMode({ RENDER: "true", NODE_ENV: "development" }), true);
    assert.equal(deployedWithoutProductionMode({ VERCEL: "1", NODE_ENV: "development" }), true);
    assert.equal(deployedWithoutProductionMode({ VERCEL: "1", NODE_ENV: "production" }), false);
    assert.equal(deployedWithoutProductionMode({ RAILWAY_ENVIRONMENT: "production", NODE_ENV: "production" }), false);
    assert.equal(deployedWithoutProductionMode({ NODE_ENV: "development" }), false);
  });
});
