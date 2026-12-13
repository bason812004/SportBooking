import axios, { type InternalAxiosRequestConfig } from "axios";
import { REFRESH_TOKEN_KEY, TOKEN_KEY, USER_KEY } from "./constants";
import { getPublicGetVersionTag, notifyLiveSyncMutation } from "./liveSync";

export type ApiError = Error & {
  status?: number;
  code?: string;
  fieldErrors?: Record<string, string[]>;
  isNetworkError?: boolean;
};

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080/api",
  timeout: 20_000
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const method = (config.method ?? "get").toLowerCase();
  if (method === "get") {
    const versionTag = getPublicGetVersionTag(config.url);
    if (versionTag !== undefined) {
      config.params = { ...(config.params ?? {}), _v: versionTag };
    }
  }
  return config;
});

/** Fired when a 401 survives a refresh attempt: the session is over (expired, revoked, or the account was locked). */
export const SESSION_EXPIRED_EVENT = "auth:session-expired";
/** Fired whenever axios rotates the access/refresh token so AuthProvider & Socket.IO stay synced. */
export const TOKEN_REFRESHED_EVENT = "auth:token-refreshed";

const PUBLIC_AUTH_PATHS = [
  "/auth/login",
  "/auth/google",
  "/auth/register",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/refresh-token"
];

function isPublicAuthCall(url?: string) {
  if (!url) return false;
  return PUBLIC_AUTH_PATHS.some((path) => url.includes(path));
}

let refreshPromise: Promise<string | null> | null = null;
let lastSessionExpiredAt = 0;

function emitSessionExpiredOnce() {
  const now = Date.now();
  if (now - lastSessionExpiredAt < 1500) return;
  lastSessionExpiredAt = now;
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
}

async function performCoordinatedRefresh(failedAuthHeader?: string): Promise<string | null> {
  const run = async (): Promise<string | null> => {
    // Another tab may already have rotated the token while this tab waited for the lock.
    const latestToken = localStorage.getItem(TOKEN_KEY);
    const failedToken = failedAuthHeader?.startsWith("Bearer ") ? failedAuthHeader.slice(7) : undefined;
    if (latestToken && failedToken && latestToken !== failedToken) {
      return latestToken;
    }

    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
    if (!refreshToken) return null;

    try {
      const response = await api.post("/auth/refresh-token", { refreshToken });
      const session = response.data?.data;
      const accessToken = session?.accessToken ?? session?.token;
      if (!accessToken) return null;

      localStorage.setItem(TOKEN_KEY, accessToken);
      if (session?.refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, session.refreshToken);
      if (session?.user) localStorage.setItem(USER_KEY, JSON.stringify(session.user));

      window.dispatchEvent(
        new CustomEvent(TOKEN_REFRESHED_EVENT, {
          detail: {
            token: accessToken as string,
            refreshToken: (session?.refreshToken as string | undefined) ?? refreshToken,
            user: session?.user ?? null
          }
        })
      );
      return accessToken as string;
    } catch {
      return null;
    }
  };

  if (typeof navigator !== "undefined" && navigator.locks && typeof navigator.locks.request === "function") {
    return navigator.locks.request("sportbooking:auth-refresh", run);
  }
  return run();
}

api.interceptors.response.use(
  (response) => {
    const method = (response.config.method ?? "get").toLowerCase();
    const url = response.config.url ?? "";
    if (method !== "get" && method !== "head" && method !== "options" && !url.includes("/auth/refresh-token")) {
      notifyLiveSyncMutation(url);
    }
    return response;
  },
  async (error) => {
    const original = error.config as (InternalAxiosRequestConfig & { __isRetryRequest?: boolean }) | undefined;
    const status = error.response?.status as number | undefined;
    const hadAuthHeader = Boolean(original?.headers?.Authorization);

    if (status === 401 && original && !isPublicAuthCall(original.url) && !original.__isRetryRequest) {
      const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
      if (refreshToken) {
        const failedHeader = typeof original.headers?.Authorization === "string" ? original.headers.Authorization : undefined;
        refreshPromise ??= performCoordinatedRefresh(failedHeader).finally(() => {
          refreshPromise = null;
        });
        const accessToken = await refreshPromise;
        if (accessToken) {
          original.__isRetryRequest = true;
          original.headers.Authorization = `Bearer ${accessToken}`;
          return api(original);
        }
        emitSessionExpiredOnce();
      } else if (hadAuthHeader) {
        emitSessionExpiredOnce();
      }
    }

    let data = error.response?.data;
    // A file download (responseType "blob") gets its error body as a Blob too: read the JSON message out of it.
    if (typeof Blob !== "undefined" && data instanceof Blob && data.type.includes("json")) {
      try {
        data = JSON.parse(await data.text());
      } catch {
        // Not readable: the generic message below stands.
      }
    }
    const isTimeout = error.code === "ECONNABORTED" || /timeout/i.test(String(error.message ?? ""));
    const isNetworkError = !error.response;
    const message =
      data?.message ??
      data?.error?.message ??
      (isTimeout ? "Yêu cầu quá thời gian chờ. Vui lòng thử lại." : "Không thể kết nối máy chủ");
    const rejected = new Error(message) as ApiError;
    rejected.status = status;
    rejected.code = data?.error?.code ?? data?.code;
    rejected.fieldErrors = data?.errors ?? data?.error?.fieldErrors;
    rejected.isNetworkError = isNetworkError;
    return Promise.reject(rejected);
  }
);
