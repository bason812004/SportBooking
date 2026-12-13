import { env } from "../../config/env.js";
import { AppError, NotFoundError, ValidationError } from "../../shared/errors/AppError.js";
import { bookingService } from "../bookings/booking.service.js";
import { chatbotRepository } from "./chatbot.repository.js";
import { buildSystemPrompt } from "./chatbot.knowledge.js";
import { executeTool, toolsForAuthState } from "./chatbot.tools.js";
import { getLlmProvider } from "./providers/llmProviderFactory.js";
import { CHATBOT_QUOTA_EXCEEDED } from "./providers/llmProviderErrors.js";
import type { LlmUsage } from "./providers/llmProvider.types.js";
import type {
  ChatbotUsageEntry,
  ChatHistoryTurn,
  ChatUser,
  PendingBookingSummary,
  SendMessageInput,
  SendMessageResult
} from "./chatbot.types.js";

/**
 * Adds one reply's tokens to today's usage row. Awaited (a write left running after the response can be frozen with
 * the request on Vercel), but a failure is only logged: counting must never cost the customer the answer.
 */
async function recordUsage(entry: ChatbotUsageEntry) {
  if (!entry.llmCalls && !entry.quotaErrors) return;
  try {
    await chatbotRepository.recordUsage(entry);
  } catch (error) {
    console.warn("[Chatbot] Could not record token usage:", error instanceof Error ? error.message : error);
  }
}

export const chatbotService = {
  async sendMessage(user: ChatUser, input: SendMessageInput): Promise<SendMessageResult> {
    const provider = getLlmProvider();
    const isAuthenticated = Boolean(user);

    let conversationId: string | null = null;
    let history: ChatHistoryTurn[] = [];

    if (isAuthenticated) {
      if (input.conversationId) {
        const conversation = await chatbotRepository.findConversationForUser(user!.id, input.conversationId);
        if (!conversation) throw new NotFoundError("Không tìm thấy cuộc hội thoại");
        conversationId = conversation.id;
        history = await chatbotRepository.getConversationMessages(conversationId);
      } else {
        const conversation = await chatbotRepository.createConversation(user!.id, input.message.slice(0, 150));
        conversationId = conversation.id;
      }
    } else {
      history = input.history ?? [];
    }

    const tools = toolsForAuthState(isAuthenticated);
    const system = buildSystemPrompt({ isAuthenticated, currentDate: new Date() });
    const state = provider.createConversation(system, history, input.message);

    if (isAuthenticated && conversationId) {
      await chatbotRepository.appendMessage(conversationId, "user", input.message);
    }

    let pendingBooking: PendingBookingSummary | null = null;
    let loops = 0;
    const usage: ChatbotUsageEntry = {
      provider: env.CHATBOT_LLM_PROVIDER,
      model: env.CHATBOT_LLM_PROVIDER === "anthropic" ? env.ANTHROPIC_MODEL : env.GEMINI_MODEL,
      replies: 0,
      llmCalls: 0,
      inputTokens: 0,
      outputTokens: 0,
      thinkingTokens: 0,
      quotaErrors: 0
    };
    const countTurn = (turnUsage: LlmUsage | undefined) => {
      usage.llmCalls += 1;
      usage.inputTokens += turnUsage?.inputTokens ?? 0;
      usage.outputTokens += turnUsage?.outputTokens ?? 0;
      usage.thinkingTokens += turnUsage?.thinkingTokens ?? 0;
    };

    try {
      while (loops < env.CHATBOT_MAX_TOOL_LOOPS) {
        loops += 1;

        let turn;
        try {
          turn = await provider.nextTurn(state, tools);
        } catch (error) {
          if (error instanceof AppError) throw error;
          console.error("[Chatbot] LLM provider failed:", error instanceof Error ? error.message : error);
          throw new AppError(503, "CHATBOT_UNAVAILABLE", "Trợ lý AI tạm thời bận, vui lòng thử lại sau ít phút.");
        }
        countTurn(turn.usage);

        if (turn.type === "text") {
          if (isAuthenticated && conversationId) {
            await chatbotRepository.appendMessage(conversationId, "assistant", turn.text);
          }
          usage.replies = 1;
          return { conversationId, reply: turn.text, pendingBooking };
        }

        const results = [];
        for (const call of turn.calls) {
          const tool = tools.find((t) => t.name === call.name);
          if (!tool) {
            results.push({ callId: call.id, toolName: call.name, isError: true, content: "Cong cu khong kha dung." });
            continue;
          }

          if (tool.name === "propose_booking" && pendingBooking) {
            results.push({
              callId: call.id,
              toolName: call.name,
              isError: true,
              content: "Da co mot de xuat dat san dang cho nguoi dung xac nhan trong luot nay. Hay doi nguoi dung xac nhan hoac huy de xuat do truoc khi de xuat san tiep theo."
            });
            continue;
          }

          const { isError, result } = await executeTool(tool, call.input, { userId: user?.id });

          if (tool.name === "propose_booking" && !isError) {
            pendingBooking = (result as { summary: PendingBookingSummary }).summary;
          }

          results.push({ callId: call.id, toolName: call.name, isError, content: JSON.stringify(result) });
        }

        state.appendToolResults(results);
      }

      const fallback = "Xin lỗi, yêu cầu này hơi phức tạp. Bạn có thể nói rõ hơn được không?";
      if (isAuthenticated && conversationId) {
        await chatbotRepository.appendMessage(conversationId, "assistant", fallback);
      }
      usage.replies = 1;
      return { conversationId, reply: fallback, pendingBooking };
    } catch (error) {
      if (error instanceof AppError && error.code === CHATBOT_QUOTA_EXCEEDED) usage.quotaErrors = 1;
      throw error;
    } finally {
      await recordUsage(usage);
    }
  },

  async listConversations(userId: string) {
    return chatbotRepository.listConversations(userId);
  },

  async getConversation(userId: string, conversationId: string) {
    const conversation = await chatbotRepository.findConversationForUser(userId, conversationId);
    if (!conversation) throw new NotFoundError("Không tìm thấy cuộc hội thoại");
    const messages = await chatbotRepository.getConversationMessages(conversationId);
    return { conversation, messages };
  },

  async confirmBooking(userId: string, pendingBookingId: string) {
    const pending = await chatbotRepository.findPendingBookingForUser(userId, pendingBookingId);
    if (!pending) throw new NotFoundError("Không tìm thấy đề xuất đặt sân");
    if (pending.status !== "PENDING") throw new ValidationError("Đề xuất đặt sân này không còn hiệu lực");
    if (pending.expiresAt.getTime() < Date.now()) {
      await chatbotRepository.markPendingBookingStatus(pending.id, "EXPIRED");
      throw new ValidationError("Đề xuất đặt sân đã hết hạn, vui lòng yêu cầu lại");
    }

    const claimed =
      typeof chatbotRepository.claimPendingBookingForConfirm === "function"
        ? await chatbotRepository.claimPendingBookingForConfirm(pending.id, userId)
        : true;
    if (!claimed) {
      throw new ValidationError("Đề xuất đặt sân đang được xử lý hoặc không còn hiệu lực");
    }

    const quotePayload = pending.quotePayload as any;

    try {
      // Re-quote to guard against price/availability drift between propose and confirm.
      await bookingService.quote(userId, quotePayload);
      const result = await bookingService.checkout(userId, quotePayload);
      await chatbotRepository.markPendingBookingStatus(pending.id, "CONFIRMED");
      return result;
    } catch (error) {
      if (error instanceof AppError) {
        await chatbotRepository.markPendingBookingStatus(pending.id, "CANCELLED");
      } else if (typeof chatbotRepository.releasePendingBookingClaim === "function") {
        await chatbotRepository.releasePendingBookingClaim(pending.id).catch(() => {});
      }
      throw error;
    }
  }
};
