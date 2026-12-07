import { recipientApi } from "../api/recipientApi";

/**
 * Every sub-court's slots for one day in one request (`GET /recipient/court-surfaces/availability`): the counter
 * timeline, the walk-in form and the prices of its picked slots all read this query, so a day costs one request
 * however many sub-courts there are. The key starts like the per-sub-court ones, so invalidating
 * ["recipient-surface-availability"] (after a booking, "Làm mới", a lock) refreshes it too.
 */
export function courtDayAvailabilityQuery(date: string) {
  return {
    queryKey: ["recipient-surface-availability", "court-day", date] as const,
    queryFn: () => recipientApi.courtDayAvailability(date),
    staleTime: 3_000,
    refetchInterval: 5_000,
    refetchIntervalInBackground: false
  };
}
