import { lazy, Suspense } from "react";
import { AppRoutes } from "../routes/AppRoutes";
import { useRealtime } from "../hooks/useRealtime";
import { ErrorBoundary } from "../components/common/ErrorBoundary";
import { useVoucherPopup } from "../hooks/useVoucherPopup";
import { BookingProvider } from "../context/BookingContext";

const ClaimVoucherModal = lazy(() =>
  import("../components/common/ClaimVoucherModal").then((m) => ({ default: m.ClaimVoucherModal }))
);

export function App() {
  useRealtime();
  const { pendingVoucher, modalOpen, onClose, onClaim } = useVoucherPopup();
  return (
    <ErrorBoundary>
      <BookingProvider>
        <AppRoutes />
        {modalOpen && pendingVoucher && (
          <Suspense fallback={null}>
            <ClaimVoucherModal
              voucher={pendingVoucher}
              open={modalOpen}
              onClaim={onClaim}
              onClose={onClose}
            />
          </Suspense>
        )}
      </BookingProvider>
    </ErrorBoundary>
  );
}
