import axios from "axios";
import { REFRESH_TOKEN_KEY, TOKEN_KEY, USER_KEY } from "./constants";
import { getPublicGetVersionTag, notifyLiveSyncMutation } from "./liveSync";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080/api"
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

let refreshPromise: Promise<string | null> | null = null;

api.interceptors.response.use(
  (response) => {
    const method = (response.config.method ?? "get").toLowerCase();
    const url = response.config.url ?? "";
    if (method !== "get" && (url.includes("/admin/") || url.includes("/partner/"))) {
      notifyLiveSyncMutation(url);
    }
    return response;
  },
  async (error) => {
    const original = error.config;
    // The refresh call itself must not try to refresh: it would wait on its own refreshPromise forever.
    const isRefreshCall = original?.url?.includes("/auth/refresh-token");
    if (error.response?.status === 401 && original && !isRefreshCall && !(original as { __isRetryRequest?: boolean }).__isRetryRequest) {
      const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
      if (refreshToken) {
        refreshPromise ??= api
          .post("/auth/refresh-token", { refreshToken })
          .then((response) => {
            const session = response.data?.data;
            const accessToken = session?.accessToken ?? session?.token;
            if (!accessToken) return null;
            localStorage.setItem(TOKEN_KEY, accessToken);
            if (session?.refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, session.refreshToken);
            if (session?.user) localStorage.setItem(USER_KEY, JSON.stringify(session.user));
            return accessToken as string;
          })
          .catch(() => null)
          .finally(() => {
            refreshPromise = null;
          });
        const accessToken = await refreshPromise;
        if (accessToken) {
          (original as { __isRetryRequest?: boolean }).__isRetryRequest = true;
          original.headers.Authorization = `Bearer ${accessToken}`;
          return api(original);
        }
        window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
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
    const message = data?.message ?? data?.error?.message ?? "Không thể kết nối máy chủ";
    const rejected = new Error(message) as Error & { code?: string; fieldErrors?: Record<string, string[]> };
    rejected.code = data?.error?.code ?? data?.code;
    // A validation error says only "Dữ liệu gửi lên không hợp lệ"; the reason per field is here.
    rejected.fieldErrors = data?.errors ?? data?.error?.fieldErrors;
    return Promise.reject(rejected);
  }
);
