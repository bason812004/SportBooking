import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import {
  isMobileSupabaseRealtimeConnected,
  onMobileSupabaseRealtimeStatus,
  setMobileDomainVersions,
  setMobileRealtimePaused,
  subscribeMobileSupabaseTopic,
  type MobileLiveSyncDomain,
  type MobileLiveSyncSnapshot
} from "../api/liveSync";
import { queryKeys } from "../api/queryKeys";
import type { ApiResponse } from "../api/types";
import { useAuthStore } from "../store/auth";

const FALLBACK_POLL_MS = 5_000;
const PUSH_SAFETY_POLL_MS = 30_000;

const DOMAIN_QUERY_KEYS: Record<MobileLiveSyncDomain, ReadonlyArray<readonly unknown[]>> = {
  vouchers: [queryKeys.vouchers, queryKeys.myVouchers, ["booking-quote"]],
  courts: [["courts"], ["court"], ["court-availability"], ["booking-quote"]],
  categories: [queryKeys.categories, queryKeys.sportTypes, ["courts"]],
  blogs: [["blogs"], ["blog"], ["blog-comments"], queryKeys.myBlogs],
  tournaments: [queryKeys.tournaments, ["tournament"]],
  reviews: [["court"], ["courts"]],
  bookings: [queryKeys.bookings, ["booking"], ["payment"], ["payment-status"], ["court-availability"], ["booking-quote"]],
  "slot-holds": [["court-availability"]],
  services: [["court-services"], ["court"]],
  inventory: [["court-services"]],
  "team-posts": [["team-posts"], ["team-post"], queryKeys.myTeamPosts, queryKeys.joinedTeamPosts, ["team-post-messages"], ["team-post-members"]],
  notifications: [queryKeys.notifications],
  reports: [],
  partners: [["courts"], ["court"]],
  finance: [],
  users: [queryKeys.profile]
};

function invalidateDomain(queryClient: QueryClient, domain: MobileLiveSyncDomain) {
  const keys = DOMAIN_QUERY_KEYS[domain];
  for (const queryKey of keys) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

export function useMobileLiveSync() {
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((state) => state.accessToken);
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const logout = useAuthStore((state) => state.logout);

  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  useEffect(() => {
    let active = true;
    let inFlight = false;
    let initialized = false;
    let lastVersions: Record<string, number> = {};
    let lastNotifId: string | null = null;
    let lastUnreadCount: number | null = null;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let appState: AppStateStatus = AppState.currentState;

    const applyVersions = (nextVersions: Record<string, number>) => {
      setMobileDomainVersions(nextVersions);
      for (const [domain, version] of Object.entries(nextVersions)) {
        const prev = lastVersions[domain] ?? 0;
        if (version > prev && domain in DOMAIN_QUERY_KEYS) {
          invalidateDomain(queryClient, domain as MobileLiveSyncDomain);
        }
      }
      lastVersions = { ...lastVersions, ...nextVersions };
    };

    const pollSync = async () => {
      if (!active || inFlight || appState !== "active") return;
      inFlight = true;
      try {
        const { data } = await api.get<ApiResponse<MobileLiveSyncSnapshot>>("/realtime/sync");
        if (!active || !data?.data) return;
        const snapshot = data.data;
        const nextVersions = snapshot.versions ?? {};
        setMobileDomainVersions(nextVersions);

        if (!initialized) {
          lastVersions = { ...nextVersions };
          lastNotifId = snapshot.userState?.latestNotification?.id ?? null;
          lastUnreadCount = snapshot.userState?.unreadCount ?? null;
          initialized = true;
          if ((snapshot.userState?.locked || snapshot.userState?.revoked) && userIdRef.current) {
            void logout();
          }
          return;
        }

        applyVersions(nextVersions);

        if (snapshot.userState && userIdRef.current) {
          if (snapshot.userState.locked || snapshot.userState.revoked) {
            void logout();
            return;
          }
          const latestId = snapshot.userState.latestNotification?.id ?? null;
          const nextUnread = snapshot.userState.unreadCount;
          if ((latestId && latestId !== lastNotifId) || (lastUnreadCount !== null && nextUnread !== lastUnreadCount)) {
            lastNotifId = latestId;
            lastUnreadCount = nextUnread;
            void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
          }
        }
      } catch {
        // Silent retry on next cycle
      } finally {
        inFlight = false;
      }
    };

    const scheduleNext = () => {
      if (!active) return;
      if (pollTimer) clearTimeout(pollTimer);
      if (appState !== "active") return;
      const delay = isMobileSupabaseRealtimeConnected() ? PUSH_SAFETY_POLL_MS : FALLBACK_POLL_MS;
      pollTimer = setTimeout(() => {
        void pollSync().finally(scheduleNext);
      }, delay);
    };

    setMobileRealtimePaused(appState !== "active");
    if (appState === "active") {
      void pollSync().finally(scheduleNext);
    }

    const unsubBroadcast = subscribeMobileSupabaseTopic("sportbooking:live-sync", (event, payload) => {
      if (event !== "sync:updated") return;
      const incomingVersions = payload.versions as Record<string, number> | undefined;
      const incomingDomains = (payload.domains as string[] | undefined) ?? [];
      if (incomingVersions && Object.keys(incomingVersions).length > 0) {
        applyVersions(incomingVersions);
      } else {
        for (const domain of incomingDomains) {
          if (domain in DOMAIN_QUERY_KEYS) {
            invalidateDomain(queryClient, domain as MobileLiveSyncDomain);
          }
        }
      }
      if (userIdRef.current && (incomingDomains.includes("notifications") || incomingDomains.includes("users"))) {
        void pollSync();
      }
    });

    let connectedOnce = false;
    const unsubStatus = onMobileSupabaseRealtimeStatus((connected) => {
      if (connected && connectedOnce) void pollSync();
      if (connected) connectedOnce = true;
      scheduleNext();
    });

    const appStateSub = AppState.addEventListener("change", (nextState) => {
      const wasActive = appState === "active";
      appState = nextState;
      const isActive = nextState === "active";
      setMobileRealtimePaused(!isActive);
      if (isActive && !wasActive) {
        void pollSync().finally(scheduleNext);
      } else if (!isActive && pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
    });

    return () => {
      active = false;
      if (pollTimer) clearTimeout(pollTimer);
      unsubBroadcast();
      unsubStatus();
      appStateSub.remove();
    };
  }, [accessToken, logout, queryClient]);
}
