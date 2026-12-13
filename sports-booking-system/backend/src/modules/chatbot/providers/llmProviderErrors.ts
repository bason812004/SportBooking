import { AppError } from "../../../shared/errors/AppError.js";

export const CHATBOT_QUOTA_EXCEEDED = "CHATBOT_QUOTA_EXCEEDED";

/**
 * The provider refused the call because the key ran out of quota or credit: Gemini answers 429 RESOURCE_EXHAUSTED
 * (per-minute or per-day limit), Anthropic 429 rate_limit_error, or 400 "Your credit balance is too low".
 */
export function isQuotaError(error: unknown): boolean {
  const candidate = error as { status?: unknown; message?: unknown } | null;
  const message = typeof candidate?.message === "string" ? candidate.message : "";
  return candidate?.status === 429 || /RESOURCE_EXHAUSTED|credit balance is too low/i.test(message);
}

/**
 * What a failed model call becomes: a quota refusal turns into a clear 429 for the customer (instead of the generic
 * "Hệ thống đang gặp lỗi" a raw provider error used to give); any other failure is passed on unchanged.
 */
export function toChatbotProviderError(error: unknown): unknown {
  if (!isQuotaError(error)) return error;
  console.warn("[Chatbot] Provider quota exceeded:", error instanceof Error ? error.message.slice(0, 300) : error);
  return new AppError(429, CHATBOT_QUOTA_EXCEEDED, "Chatbot đã hết lượt dùng, vui lòng thử lại sau");
}
