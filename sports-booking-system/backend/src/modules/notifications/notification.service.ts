import type { Prisma } from "@prisma/client";
import { prisma } from "../../config/db.js";
import { NotFoundError } from "../../shared/errors/AppError.js";
import { paginationMeta } from "../../shared/utils/response.js";
import { parseLimit, parsePage } from "../../shared/utils/time.js";
import { realtimeEvents } from "../realtime/realtime.events.js";
import { realtimeService } from "../realtime/realtime.service.js";
import { notificationRepository } from "./notification.repository.js";

export const notificationService = {
  async create(input: {
    userId: string;
    title: string;
    content: string;
    type: string;
    metadata?: Prisma.InputJsonValue;
  }) {
    const notification = await notificationRepository.create({
      userId: input.userId,
      title: input.title,
      content: input.content,
      type: input.type,
      metadata: input.metadata
    });
    realtimeService.toUser(input.userId, realtimeEvents.notificationNew, notification);
    return notification;
  },

  async notifyCourtStaff(courtId: string, input: { title: string; content: string; type: string; metadata?: Prisma.InputJsonValue }) {
    const court = await prisma.court.findUnique({
      where: { id: courtId },
      select: {
        partner: { select: { userId: true, user: { select: { status: true } } } },
        recipients: { where: { role: "RECIPIENT", status: "ACTIVE" }, select: { id: true } }
      }
    });
    if (!court) return;
    const partnerActive = !court.partner.user || court.partner.user.status === "ACTIVE";
    const targetUserIds = [
      ...(partnerActive ? [court.partner.userId] : []),
      ...court.recipients.map((recipient) => recipient.id)
    ];
    if (targetUserIds.length === 0) return;
    await Promise.all(targetUserIds.map((userId) => this.create({ userId, ...input })));
  },

  async notifyAdmins(input: { title: string; content: string; type: string; metadata?: Prisma.InputJsonValue }) {
    const admins = await prisma.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
    await Promise.all(admins.map((admin) => this.create({ userId: admin.id, ...input })));
  },

  async list(userId: string, query: { page?: string; limit?: string; unread?: string }) {
    const page = parsePage(query.page);
    const limit = parseLimit(query.limit);
    const [items, total, unreadCount] = await notificationRepository.listByUser(userId, page, limit, query.unread === "true");
    return { items, unreadCount, meta: paginationMeta(page, limit, total) };
  },

  async markRead(userId: string, id: string) {
    const result = await notificationRepository.markRead(id, userId);
    if (!result.count) throw new NotFoundError("Không tìm thấy thông báo");
    return notificationRepository.findById(id);
  },

  async markAllRead(userId: string) {
    const result = await notificationRepository.markAllRead(userId);
    return { updated: result.count };
  }
};
