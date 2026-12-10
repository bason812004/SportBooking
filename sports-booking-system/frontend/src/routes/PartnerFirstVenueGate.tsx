import { useQuery } from "@tanstack/react-query";
import { Navigate, Outlet } from "react-router-dom";
import { LoadingState } from "../components/common/States";
import { partnerApi } from "../features/partner/api/partnerApi";

/**
 * A partner is a business with a venue: until the first venue is sent, partner screens lead to "Đăng ký cụm sân đầu
 * tiên" (registering it and the profile page are routed outside this gate). The admin cannot approve the partner
 * before that either (adminRepository.decidePendingPartner).
 */
export function PartnerFirstVenueGate() {
  const courts = useQuery({ queryKey: ["partner-courts"], queryFn: partnerApi.courts });
  if (courts.isPending) return <LoadingState />;
  // An empty list may be the one cached before a venue was just registered: wait for the refetch before sending
  // the partner back. A failed load lets the page through; it shows its own error.
  if (courts.data?.length === 0) return courts.isFetching ? <LoadingState /> : <Navigate to="/partner/courts/create" replace />;
  return <Outlet />;
}
