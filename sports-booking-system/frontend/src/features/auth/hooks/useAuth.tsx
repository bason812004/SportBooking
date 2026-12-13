import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { SESSION_EXPIRED_EVENT, TOKEN_REFRESHED_EVENT, type ApiError } from "../../../lib/axios";
import { REFRESH_TOKEN_KEY, TOKEN_KEY, USER_KEY } from "../../../lib/constants";
import type { Role, User } from "../../../types/api";
import { authApi } from "../api/authApi";

type AuthContextValue = {
  user: User | null;
  token: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isAuthLoading: boolean;
  hasRole: (roles: Role[]) => boolean;
  setSession: (user: User, token: string, refreshToken?: string) => void;
  updateUser: (user: User) => void;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function readUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    localStorage.removeItem(USER_KEY);
    return null;
  }
}

function loginPathForRole(role?: Role | null) {
  return role === "PARTNER" || role === "RECIPIENT" ? "/partner/login" : "/login";
}

export function AuthProvider({ children }: PropsWithChildren) {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(() => readUser());
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [refreshToken, setRefreshToken] = useState<string | null>(() => localStorage.getItem(REFRESH_TOKEN_KEY));
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(() => Boolean(localStorage.getItem(TOKEN_KEY)));

  const clearLocalSession = useCallback(() => {
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    setUser(null);
    setToken(null);
    setRefreshToken(null);
    setIsAuthLoading(false);
  }, []);

  useEffect(() => {
    const initialToken = localStorage.getItem(TOKEN_KEY);
    if (!initialToken) {
      setIsAuthLoading(false);
      return;
    }
    let active = true;
    authApi
      .me()
      .then((nextUser) => {
        if (active) {
          localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
          setUser(nextUser);
        }
      })
      .catch((error: ApiError) => {
        // Preserve session on transient network/5xx errors; only wipe on real auth refusal (401/403).
        if (active && (error?.status === 401 || error?.status === 403)) {
          clearLocalSession();
        }
      })
      .finally(() => {
        if (active) setIsAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [clearLocalSession]);

  // Keep React state in sync when Axios rotates tokens or another tab logs in/out.
  useEffect(() => {
    const handleTokenRefreshed = (event: Event) => {
      const detail = (event as CustomEvent<{ token?: string; refreshToken?: string; user?: User | null }>).detail;
      if (detail?.token) setToken(detail.token);
      if (detail?.refreshToken) setRefreshToken(detail.refreshToken);
      if (detail?.user) setUser(detail.user);
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === TOKEN_KEY) {
        setToken(event.newValue);
        if (!event.newValue) {
          setUser(null);
          setRefreshToken(null);
        }
      } else if (event.key === REFRESH_TOKEN_KEY) {
        setRefreshToken(event.newValue);
      } else if (event.key === USER_KEY) {
        setUser(readUser());
      }
    };

    window.addEventListener(TOKEN_REFRESHED_EVENT, handleTokenRefreshed);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(TOKEN_REFRESHED_EVENT, handleTokenRefreshed);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  // A request even a token refresh could not rescue ends the session here, e.g. right after an admin locks the account.
  useEffect(() => {
    const endSession = () => {
      const loginPath = loginPathForRole(readUser()?.role);
      clearLocalSession();
      toast.error("Phiên đăng nhập đã kết thúc. Vui lòng đăng nhập lại.", { id: "session-expired" });
      navigate(loginPath);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, endSession);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, endSession);
  }, [clearLocalSession, navigate]);

  const setSession = useCallback((nextUser: User, nextToken: string, nextRefreshToken?: string) => {
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    localStorage.setItem(TOKEN_KEY, nextToken);
    if (nextRefreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, nextRefreshToken);
    setUser(nextUser);
    setToken(nextToken);
    if (nextRefreshToken) setRefreshToken(nextRefreshToken);
    setIsAuthLoading(false);
  }, []);

  const updateUser = useCallback((nextUser: User) => {
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    const loginPath = loginPathForRole(user?.role);
    const rt = localStorage.getItem(REFRESH_TOKEN_KEY);
    if (rt) void authApi.logout(rt).catch(() => undefined);
    clearLocalSession();
    navigate(loginPath);
  }, [clearLocalSession, navigate, user?.role]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      refreshToken,
      isAuthenticated: Boolean(user && token),
      isAuthLoading,
      hasRole: (roles) => Boolean(user && roles.includes(user.role)),
      setSession,
      updateUser,
      logout
    }),
    [isAuthLoading, logout, refreshToken, setSession, token, updateUser, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
