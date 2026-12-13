import { api } from "./client";
import type { ApiResponse, NotificationItem, Paginated } from "./types";

export type NotificationPage = Paginated<NotificationItem> & { unreadCount?: number };

export const notificationApi = {
  async listMine(page = 1) {
    const { data } = await api.get<ApiResponse<NotificationPage>>("/users/me/notifications", { params: { page, limit: 20 } });
    return data.data;
  },
  async markRead(id: string) {
    const { data } = await api.put<ApiResponse<NotificationItem>>(`/users/me/notifications/${id}/read`);
    return data.data;
  },
  async markAllRead() {
    const { data } = await api.put<ApiResponse<{ updated: number }>>("/users/me/notifications/read-all");
    return data.data;
  }
};

