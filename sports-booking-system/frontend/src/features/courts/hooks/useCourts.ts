import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { courtApi, type CourtFilters } from "../api/courtApi";

export function useCourts(filters: CourtFilters, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["courts", filters],
    queryFn: () => courtApi.list(filters),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    enabled: options?.enabled ?? true
  });
}

export function useCourt(id?: string) {
  return useQuery({
    queryKey: ["court", id],
    queryFn: () => courtApi.detail(id!),
    enabled: Boolean(id),
    staleTime: 60_000,
    gcTime: 5 * 60_000
  });
}

export function useCourtAvailability(id?: string, date?: string) {
  return useQuery({
    queryKey: ["court-availability", id, date],
    queryFn: () => courtApi.availability(id!, date!),
    enabled: Boolean(id && date),
    staleTime: 30_000
  });
}

export function useCategories() {
  return useQuery({
    queryKey: ["categories"],
    queryFn: courtApi.categories,
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000
  });
}

export function useSportTypes() {
  return useQuery({
    queryKey: ["sport-types"],
    queryFn: courtApi.sportTypes,
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000
  });
}
