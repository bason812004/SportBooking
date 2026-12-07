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
    staleTime: 5_000,
    refetchInterval: 10_000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true
  };
}

/** Ultra-lightweight poll (single indexed DB query) so customer slot selections appear within ~1.5s. */
export function courtDayHoldsQuery(date: string) {
  return {
    queryKey: ["recipient-surface-holds", "court-day", date] as const,
    queryFn: () => recipientApi.courtDayHolds(date),
    staleTime: 0,
    refetchInterval: 1_500,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true
  };
}
