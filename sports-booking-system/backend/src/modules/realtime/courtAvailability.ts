import { realtimeEvents } from "./realtime.events.js";
import { realtimeService } from "./realtime.service.js";
import { broadcastSupabaseCourt } from "./supabaseBroadcast.js";

/**
 * A court's free time changed: a booking was made, moved, extended, cancelled or finished early, a QR hold expired,
 * a block was added or lifted, a sub-court was paused. Drops the court's cached weekly schedule (via toCourt),
 * pushes one canonical Socket.IO event, and broadcasts via Supabase Realtime for Vercel Serverless deployments.
 */
export function announceCourtAvailability(courtId: string, kind: "availability" | "slot-hold" = "availability") {
  const payload = { courtId, kind };
  realtimeService.toCourt?.(courtId, realtimeEvents.courtAvailabilityUpdated, payload);
  realtimeService.toPublic?.(realtimeEvents.courtAvailabilityUpdated, payload);
  void broadcastSupabaseCourt(courtId, kind);
}
