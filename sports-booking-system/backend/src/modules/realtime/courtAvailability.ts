import { realtimeEvents } from "./realtime.events.js";
import { realtimeService } from "./realtime.service.js";

/** The form the public court and booking pages listen for; staff and partner screens use realtimeEvents'. */
const PUBLIC_AVAILABILITY_EVENT = "court:availability:updated";

/**
 * A court's free time changed: a booking was made, moved, extended, cancelled or finished early, a QR hold expired,
 * a block was added or lifted, a sub-court was paused. Every open schedule of the court hears it, whether it joined
 * the court's room (staff, partner, the court page) or not (the booking page of a signed-in customer). toCourt also
 * drops the court's cached weekly schedule, so the refetch that follows is fresh.
 */
export function announceCourtAvailability(courtId: string) {
  const payload = { courtId };
  realtimeService.toCourt(courtId, realtimeEvents.courtAvailabilityUpdated, payload);
  realtimeService.toCourt(courtId, PUBLIC_AVAILABILITY_EVENT, payload);
  realtimeService.toPublic(realtimeEvents.courtAvailabilityUpdated, payload);
  realtimeService.toPublic(PUBLIC_AVAILABILITY_EVENT, payload);
}
