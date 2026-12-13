import { QueryClient, QueryClientProvider, focusManager, onlineManager } from "@tanstack/react-query";
import NetInfo from "@react-native-community/netinfo";
import { PropsWithChildren, useEffect, useMemo } from "react";
import { ActivityIndicator, AppState, Platform, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useMobileLiveSync } from "../hooks/useMobileLiveSync";
import { useAuthStore } from "../store/auth";
import { colors } from "../theme/tokens";

onlineManager.setEventListener((setOnline) => {
  return NetInfo.addEventListener((state) => {
    // In local development, isConnected is sufficient (isInternetReachable can be false on local Wi-Fi without WAN)
    setOnline(Boolean(state.isConnected));
  });
});

focusManager.setEventListener((handleFocus) => {
  const subscription = AppState.addEventListener("change", (status) => {
    if (Platform.OS !== "web") {
      handleFocus(status === "active");
    }
  });
  return () => subscription.remove();
});

function MobileRealtimeBridge() {
  useMobileLiveSync();
  return null;
}

export function AppProviders({ children }: PropsWithChildren) {
  const bootstrapped = useAuthStore((state) => state.bootstrapped);
  const bootstrap = useAuthStore((state) => state.bootstrap);

  const queryClient = useMemo(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: (failureCount, error: any) => {
              if (failureCount >= 1) return false;
              const status = error?.status;
              if (status === 400 || status === 401 || status === 403 || status === 404 || status === 409) {
                return false;
              }
              const msg = String(error?.message ?? "");
              if (
                msg.includes("Timeout") ||
                msg.includes("thời gian chờ") ||
                msg.includes("401") ||
                msg.includes("403") ||
                msg.includes("404")
              ) {
                return false;
              }
              return true;
            },
            staleTime: 60 * 1000, // Keep data fresh for 1 minute before re-fetching
            gcTime: 10 * 60 * 1000, // Keep in memory for 10 minutes
            refetchOnWindowFocus: true,
            refetchOnReconnect: true
          },
          mutations: { retry: false }
        }
      }),
    []
  );

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  if (!bootstrapped) {
    return (
      <SafeAreaProvider>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.canvas }}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <MobileRealtimeBridge />
        {children}
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
