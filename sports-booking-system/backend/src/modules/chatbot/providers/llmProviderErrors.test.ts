import assert from "node:assert/strict";
import { test } from "node:test";
import { AppError } from "../../../shared/errors/AppError.js";
import { CHATBOT_QUOTA_EXCEEDED, isQuotaError, toChatbotProviderError } from "./llmProviderErrors.js";

test("Gemini and Anthropic quota refusals are recognised", () => {
  assert.equal(isQuotaError({ status: 429, message: "You exceeded your current quota" }), true);
  assert.equal(isQuotaError(new Error('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}')), true);
  assert.equal(isQuotaError({ status: 400, message: "Your credit balance is too low to access the Anthropic API." }), true);
});

test("other provider failures are not mistaken for quota", () => {
  assert.equal(isQuotaError({ status: 500, message: "Internal error" }), false);
  assert.equal(isQuotaError({ status: 400, message: "INVALID_ARGUMENT" }), false);
  assert.equal(isQuotaError(null), false);
});

test("a quota refusal becomes a clear 429 for the customer; anything else is passed on unchanged", (t) => {
  t.mock.method(console, "warn", () => {});
  const quota = toChatbotProviderError({ status: 429, message: "RESOURCE_EXHAUSTED" });
  assert.ok(quota instanceof AppError);
  assert.equal(quota.statusCode, 429);
  assert.equal(quota.code, CHATBOT_QUOTA_EXCEEDED);
  assert.equal(quota.message, "Chatbot đã hết lượt dùng, vui lòng thử lại sau");

  const timeout = new Error("timeout");
  assert.equal(toChatbotProviderError(timeout), timeout);
});
