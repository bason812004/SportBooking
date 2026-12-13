import { useQuery } from "@tanstack/react-query";
import { Navigate, Outlet } from "react-router-dom";
import { ErrorState, LoadingState } from "../components/common/States";
import { partnerApi } from "../features/partner/api/partnerApi";

/**
 * A partner is a business with a venue: until the first venue is sent, partner screens lead to "Đăng ký cụm sân đầu
 * tiên" (registering it and the profile page are routed outside this gate). The admin cannot approve the partner
 * before that either (adminRepository.decidePendingPartner).
 */
export function PartnerFirstVenueGate() {
  const courts = useQuery({ queryKey: ["partner-courts"], queryFn: partnerApi.courts });
  if (courts.isPending) return <LoadingState />;
  if (courts.isError) {
    return (
      <ErrorState
        message="Không thể kiểm tra danh sách cụm sân của đối tác. Vui lòng thử lại."
        onRetry={() => void courts.refetch()}
      />
    );
  }
  if (courts.data?.length === 0) return courts.isFetching ? <LoadingState /> : <Navigate to="/partner/courts/create" replace />;
  return <Outlet />;
}
