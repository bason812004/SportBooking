import { api } from "../../../lib/axios";
import type { WeeklyScheduleSlot } from "../../../types/api";

const SESSION_KEY = "sportbooking:slot-hold-session";
export const SLOT_HOLD_BROADCAST_CHANNEL = "sportbooking:slot-holds";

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

function broadcastHoldChange(courtId: string) {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
  try {
    const ch = new BroadcastChannel(SLOT_HOLD_BROADCAST_CHANNEL);
    ch.postMessage({ courtId, at: Date.now() });
    ch.close();
  } catch {
    // Ignore unsupported environments.
  }
}

// Serializes rapid clicks per court so the latest selection always wins without out-of-order overwrites.
const inFlight = new Set<string>();
const queuedSlots = new Map<string, WeeklyScheduleSlot[]>();

export async function syncSlotHolds(courtId: string, slots: WeeklyScheduleSlot[]) {
  queuedSlots.set(courtId, slots);
  if (inFlight.has(courtId)) return;

  inFlight.add(courtId);
  try {
    while (queuedSlots.has(courtId)) {
      const nextSlots = queuedSlots.get(courtId)!;
      queuedSlots.delete(courtId);
      try {
        await api.put(`/courts/${courtId}/slot-holds`, {
          sessionId: getSlotHoldSessionId(),
          slots: toHoldPayloadSlots(nextSlots)
        });
        broadcastHoldChange(courtId);
      } catch {
        // Soft-hold sync must never block the customer's booking interaction.
      }
    }
  } finally {
    inFlight.delete(courtId);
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
    broadcastHoldChange(courtId);
  } catch {
    // Ignore unload errors.
  }
}
