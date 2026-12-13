import { prisma } from "../../config/db.js";
import type { ChatbotUsageEntry, ChatHistoryTurn, ChatRole } from "./chatbot.types.js";

const MAX_HISTORY_MESSAGES = 40;

export const chatbotRepository = {
  /** Adds one reply's token use to today's row (Vietnam date) in chatbot_usage_daily (database/46). */
  async recordUsage(entry: ChatbotUsageEntry) {
    await prisma.$executeRaw`
      INSERT INTO chatbot_usage_daily
        (usage_date, provider, model, replies, llm_calls, input_tokens, output_tokens, thinking_tokens, quota_errors)
      VALUES (
        (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, ${entry.provider}, ${entry.model}, ${entry.replies}, ${entry.llmCalls},
        ${entry.inputTokens}, ${entry.outputTokens}, ${entry.thinkingTokens}, ${entry.quotaErrors}
      )
      ON CONFLICT (usage_date, provider, model) DO UPDATE SET
        replies = chatbot_usage_daily.replies + EXCLUDED.replies,
        llm_calls = chatbot_usage_daily.llm_calls + EXCLUDED.llm_calls,
        input_tokens = chatbot_usage_daily.input_tokens + EXCLUDED.input_tokens,
        output_tokens = chatbot_usage_daily.output_tokens + EXCLUDED.output_tokens,
        thinking_tokens = chatbot_usage_daily.thinking_tokens + EXCLUDED.thinking_tokens,
        quota_errors = chatbot_usage_daily.quota_errors + EXCLUDED.quota_errors,
        updated_at = now()
    `;
  },

  async createConversation(userId: string, title?: string) {
    return prisma.chatConversation.create({ data: { userId, title } });
  },

  async findConversationForUser(userId: string, conversationId: string) {
    return prisma.chatConversation.findFirst({ where: { id: conversationId, userId } });
  },

  async listConversations(userId: string) {
    return prisma.chatConversation.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      take: 50
    });
  },

  async getConversationMessages(conversationId: string): Promise<ChatHistoryTurn[]> {
    const rows = await prisma.chatMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: "asc" },
      take: MAX_HISTORY_MESSAGES
    });
    return rows
      .filter((row) => row.role === "user" || row.role === "assistant")
      .map((row) => ({ role: row.role as ChatRole, content: row.content }));
  },

  async appendMessage(conversationId: string, role: ChatRole, content: string, toolCallsJson?: unknown) {
    await prisma.$transaction([
      prisma.chatMessage.create({
        data: { conversationId, role, content, toolCallsJson: toolCallsJson as never }
      }),
      prisma.chatConversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } })
    ]);
  },

  async createPendingBooking(params: {
    userId: string;
    quotePayload: unknown;
    quoteSummary: unknown;
    expiresAt: Date;
  }) {
    return prisma.pendingBooking.create({
      data: {
        userId: params.userId,
        quotePayload: params.quotePayload as never,
        quoteSummary: params.quoteSummary as never,
        status: "PENDING",
        expiresAt: params.expiresAt
      }
    });
  },

  async findPendingBookingForUser(userId: string, pendingBookingId: string) {
    return prisma.pendingBooking.findFirst({ where: { id: pendingBookingId, userId } });
  },

  async claimPendingBookingForConfirm(id: string, userId: string): Promise<boolean> {
    const result = await prisma.pendingBooking.updateMany({
      where: { id, userId, status: "PENDING" },
      data: { status: "CONFIRMING" }
    });
    return result.count === 1;
  },

  async releasePendingBookingClaim(id: string) {
    await prisma.pendingBooking.updateMany({
      where: { id, status: "CONFIRMING" },
      data: { status: "PENDING" }
    });
  },

  async markPendingBookingStatus(id: string, status: "PENDING" | "CONFIRMING" | "CONFIRMED" | "EXPIRED" | "CANCELLED") {
    await prisma.pendingBooking.update({ where: { id }, data: { status } });
  }
};
