import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { SESSION_EXPIRED_EVENT } from "../../../lib/axios";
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
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function readUser() {
  const raw = localStorage.getItem(USER_KEY);
  return raw ? (JSON.parse(raw) as User) : null;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(() => readUser());
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [refreshToken, setRefreshToken] = useState<string | null>(() => localStorage.getItem(REFRESH_TOKEN_KEY));
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(() => Boolean(localStorage.getItem(TOKEN_KEY)));

  useEffect(() => {
    if (!token) {
      setIsAuthLoading(false);
      return;
    }
    let active = true;
    authApi.me()
      .then((nextUser) => {
        if (active) {
          localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
          setUser(nextUser);
        }
      })
      .catch(() => {
        if (active) {
          localStorage.removeItem(USER_KEY);
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(REFRESH_TOKEN_KEY);
          setUser(null);
          setToken(null);
          setRefreshToken(null);
        }
      })
      .finally(() => {
        if (active) setIsAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // A request even a token refresh could not rescue ends the session here, e.g. right after an admin locks the account.
  useEffect(() => {
    const endSession = () => {
      const loginPath = readUser()?.role === "PARTNER" ? "/partner/login" : "/login";
      localStorage.removeItem(USER_KEY);
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
      setUser(null);
      setToken(null);
      setRefreshToken(null);
      setIsAuthLoading(false);
      toast.error("Phiên đăng nhập đã kết thúc. Vui lòng đăng nhập lại.", { id: "session-expired" });
      navigate(loginPath);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, endSession);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, endSession);
  }, [navigate]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      refreshToken,
      isAuthenticated: Boolean(user && token),
      isAuthLoading,
      hasRole: (roles) => Boolean(user && roles.includes(user.role)),
      setSession: (nextUser, nextToken, nextRefreshToken) => {
        localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
        localStorage.setItem(TOKEN_KEY, nextToken);
        if (nextRefreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, nextRefreshToken);
        setUser(nextUser);
        setToken(nextToken);
        if (nextRefreshToken) setRefreshToken(nextRefreshToken);
        setIsAuthLoading(false);
      },
      logout: () => {
        const loginPath = user?.role === "PARTNER" ? "/partner/login" : "/login";
        void authApi.logout(localStorage.getItem(REFRESH_TOKEN_KEY));
        localStorage.removeItem(USER_KEY);
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(REFRESH_TOKEN_KEY);
        setUser(null);
        setToken(null);
        setRefreshToken(null);
        setIsAuthLoading(false);
        navigate(loginPath);
      }
    }),
    [isAuthLoading, navigate, refreshToken, token, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
