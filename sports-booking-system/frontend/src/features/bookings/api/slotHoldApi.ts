import { api } from "../../../lib/axios";
import type { WeeklyScheduleSlot } from "../../../types/api";

const SESSION_KEY = "sportbooking:slot-hold-session";

export function getSlotHoldSessionId(): string {
  if (typeof window === "undefined") return "ssr-session";
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `tab-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    window.sessionStorage.setItem(SESSION_KEY, generated);
    return generated;
  } catch {
    return `tab-${Date.now()}`;
  }
}

export function toHoldPayloadSlots(slots: WeeklyScheduleSlot[]) {
  return slots
    .filter((slot) => slot.status === "AVAILABLE")
    .map((slot) => ({
      courtSurfaceId: slot.courtSurfaceId || null,
      bookingDate: slot.date.slice(0, 10),
      startTime: slot.startTime.slice(0, 5),
      endTime: slot.endTime.slice(0, 5)
    }));
}

export async function syncSlotHolds(courtId: string, slots: WeeklyScheduleSlot[]) {
  try {
    await api.put(`/courts/${courtId}/slot-holds`, {
      sessionId: getSlotHoldSessionId(),
      slots: toHoldPayloadSlots(slots)
    });
  } catch {
    // Soft-hold sync must never block the customer's booking interaction.
  }
}

export function clearSlotHoldsOnUnload(courtId: string) {
  if (typeof navigator === "undefined" || typeof navigator.sendBeacon !== "function") return;
  const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080/api").replace(/\/+$/, "");
  const payload = JSON.stringify({
    sessionId: getSlotHoldSessionId(),
    slots: []
  });
  try {
    navigator.sendBeacon(
      `${baseUrl}/courts/${courtId}/slot-holds`,
      new Blob([payload], { type: "application/json" })
    );
  } catch {
    // Ignore unload errors.
  }
}
