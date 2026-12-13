import { Navigate, Outlet, useLocation } from "react-router-dom";
import type { Role } from "../types/api";
import { useAuth } from "../features/auth/hooks/useAuth";

export function ProtectedRoute({ roles }: { roles?: Role[] }) {
  const { isAuthenticated, isAuthLoading, hasRole } = useAuth();
  const location = useLocation();

  if (isAuthLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-emerald-600 border-t-transparent" />
      </div>
    );
  }
  if (!isAuthenticated) {
    const isPartnerOrRecipientRoute = location.pathname.startsWith("/partner") || location.pathname.startsWith("/recipient");
    return <Navigate to={isPartnerOrRecipientRoute ? "/partner/login" : "/login"} replace />;
  }
  if (roles && !hasRole(roles)) return <Navigate to="/" replace />;
  return <Outlet />;
}
