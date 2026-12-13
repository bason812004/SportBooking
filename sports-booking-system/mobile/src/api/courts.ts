import { api, cleanParams } from "./client";
import type { ApiResponse, Category, Court, Paginated } from "./types";

export type WeeklyScheduleSlot = {
  date: string;
  startTime: string;
  endTime: string;
  courtSurfaceId?: string | null;
  courtSurfaceName?: string | null;
  status: "AVAILABLE" | "BOOKED" | "BLOCKED" | "MAINTENANCE" | "OUTSIDE_HOURS" | "HELD";
  basePrice: number;
  finalPrice: number;
};

export type WeeklySchedule = {
  weekStart: string;
  weekEnd: string;
  days: Array<{ date: string; weekday: number; slots: WeeklyScheduleSlot[] }>;
};

export type CourtFilters = {
  q?: string;
  keyword?: string;
  sportType?: string;
  city?: string;
  province?: string;
  district?: string;
  categoryId?: string;
  minPrice?: string;
  maxPrice?: string;
  latitude?: number;
  longitude?: number;
  radiusKm?: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  page?: number;
  limit?: number;
};

export type SportTypeOption = { value: string; label: string; categoryId?: string; code?: string };

export const courtApi = {
  async list(filters: CourtFilters = {}) {
    const { data } = await api.get<ApiResponse<Paginated<Court>>>("/courts", { params: cleanParams(filters) });
    return data.data;
  },
  async detail(id: string) {
    const { data } = await api.get<ApiResponse<Court>>(`/courts/${id}`);
    return data.data;
  },
  // Week grid for one surface (sân con). Without surfaceId the backend merges every surface.
  async weeklySchedule(id: string, weekStart: string, surfaceId?: string) {
    const { data } = await api.get<ApiResponse<WeeklySchedule>>(`/courts/${id}/weekly-schedule`, {
      params: cleanParams({ weekStart, surfaceId })
    });
    return data.data;
  },
  async categories() {
    const { data } = await api.get<ApiResponse<Category[]>>("/categories");
    return data.data;
  },
  async sportTypes() {
    const { data } = await api.get<ApiResponse<SportTypeOption[]>>("/sport-types");
    return data.data;
  },
  async reviews(id: string) {
    const { data } = await api.get<ApiResponse<NonNullable<Court["reviews"]>>>(`/courts/${id}/reviews`);
    return data.data;
  },
  async services(courtId: string) {
    const { data } = await api.get<ApiResponse<Array<{
      id: string;
      name: string;
      description?: string | null;
      price: number;
      unit?: string | null;
      status?: string;
      inventory?: { quantity: number } | null;
    }>>>(`/services/courts/${courtId}`);
    return (data.data ?? []).filter((item) => !item.status || item.status === "ACTIVE");
  },
  async syncSlotHolds(
    courtId: string,
    sessionId: string,
    slots: Array<{ date: string; startTime: string; endTime: string; courtSurfaceId?: string | null }>
  ) {
    await api.put(`/courts/${courtId}/slot-holds`, {
      sessionId,
      slots: slots.map((s) => ({
        date: s.date.slice(0, 10),
        startTime: s.startTime.slice(0, 5),
        endTime: s.endTime.slice(0, 5),
        courtSurfaceId: s.courtSurfaceId || null
      }))
    });
  }
};

