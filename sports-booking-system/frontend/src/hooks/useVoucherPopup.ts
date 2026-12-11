import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getSocket } from "../lib/socket";
import { subscribeDomainUpdated } from "../lib/liveSync";
import { useAuth } from "../features/auth/hooks/useAuth";
import { voucherApi } from "../features/bookings/api/bookingApi";
import { contentApi } from "../features/content/api/contentApi";
import type { Voucher } from "../types/api";

const DISMISSED_KEY = "sportbooking:dismissed-voucher-popups";
const AUTH_ROUTE_PREFIXES = ["/login", "/register", "/partner/login", "/register-partner", "/forgot-password", "/reset-password"];

function readDismissed() {
  try {
    return new Set<string>(JSON.parse(sessionStorage.getItem(DISMISSED_KEY) ?? "[]"));
  } catch {
    return new Set<string>();
  }
}

function writeDismissed(ids: Set<string>) {
  try {
    sessionStorage.setItem(DISMISSED_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // Ignore storage quota issues
  }
}

function isVoucherAvailable(voucher: Voucher) {
  if (new Date(voucher.endDate).getTime() <= Date.now()) return false;
  if (voucher.usageLimit != null && voucher.usedCount >= voucher.usageLimit) return false;
  return voucher.status === "ACTIVE";
}

export function useVoucherPopup() {
  const { token, isAuthenticated, isAuthLoading, user } = useAuth();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const [pendingVoucher, setPendingVoucher] = useState<Voucher | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => readDismissed());
  const [initialPopupChecked, setInitialPopupChecked] = useState(false);
  const [popupReady, setPopupReady] = useState(false);
  const seenVoucherIdsRef = useRef<Set<string>>(new Set());
  const pendingActivatedIdRef = useRef<string | null>(null);

  const isAuthRoute = AUTH_ROUTE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  // Never show claimable voucher popups until auth verification finishes and user has left login/register routes.
  const canShowPopup = isAuthenticated && !isAuthLoading && user?.role === "USER" && !isAuthRoute;

  const activeVouchers = useQuery({
    queryKey: ["public-vouchers"],
    queryFn: contentApi.vouchers,
    enabled: canShowPopup,
    staleTime: 60_000
  });

  const myVouchers = useQuery({
    queryKey: ["my-vouchers"],
    queryFn: voucherApi.myVouchers,
    enabled: canShowPopup,
    staleTime: 30_000
  });

  const claimedIds = useMemo(() => new Set((myVouchers.data ?? []).map((voucher) => voucher.id)), [myVouchers.data]);

  const claimMutation = useMutation({
    mutationFn: (voucherId: string) => voucherApi.claim(voucherId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-vouchers"] });
      queryClient.invalidateQueries({ queryKey: ["public-vouchers"] });
      queryClient.invalidateQueries({ queryKey: ["active-vouchers"] });
      toast.success("Nhận voucher thành công!");
    },
    onError: (error: Error) => {
      queryClient.invalidateQueries({ queryKey: ["my-vouchers"] });
      toast.error(error.message || "Không thể nhận voucher.");
    }
  });

  useEffect(() => {
    if (!canShowPopup) {
      setPopupReady(false);
      setInitialPopupChecked(false);
      setPendingVoucher(null);
      setModalOpen(false);
      seenVoucherIdsRef.current.clear();
      pendingActivatedIdRef.current = null;
      return;
    }
    // Let post-login route transition complete before allowing any voucher popup to appear.
    const timer = window.setTimeout(() => setPopupReady(true), 450);
    return () => window.clearTimeout(timer);
  }, [canShowPopup, user?.id]);

  const rememberDismissed = useCallback((voucherId: string) => {
    setDismissedIds((current) => {
      const next = new Set(current);
      next.add(voucherId);
      writeDismissed(next);
      return next;
    });
  }, []);

  const showVoucher = useCallback(
    (voucher: Voucher) => {
      if (!canShowPopup || !popupReady) return;
      if (!isVoucherAvailable(voucher)) return;
      if (claimedIds.has(voucher.id)) return;
      if (dismissedIds.has(voucher.id)) return;
      setPendingVoucher(voucher);
      setModalOpen(true);
    },
    [canShowPopup, claimedIds, dismissedIds, popupReady]
  );

  async function handleClaim(voucherId: string) {
    await claimMutation.mutateAsync(voucherId);
  }

  function handleClose() {
    if (pendingVoucher) rememberDismissed(pendingVoucher.id);
    setModalOpen(false);
    setPendingVoucher(null);
  }

  // Initial check once user is fully authenticated, off auth screens, and both voucher lists have succeeded.
  useEffect(() => {
    if (!canShowPopup || !popupReady || modalOpen || pendingVoucher || initialPopupChecked) return;
    if (!activeVouchers.isSuccess || !myVouchers.isSuccess || myVouchers.isFetching) return;

    const list = activeVouchers.data ?? [];
    for (const v of list) seenVoucherIdsRef.current.add(v.id);

    const firstUnclaimed = list.find(
      (voucher) => isVoucherAvailable(voucher) && !claimedIds.has(voucher.id) && !dismissedIds.has(voucher.id)
    );
    setInitialPopupChecked(true);
    if (firstUnclaimed) showVoucher(firstUnclaimed);
  }, [
    activeVouchers.data,
    activeVouchers.isSuccess,
    canShowPopup,
    claimedIds,
    dismissedIds,
    initialPopupChecked,
    modalOpen,
    myVouchers.isFetching,
    myVouchers.isSuccess,
    pendingVoucher,
    popupReady,
    showVoucher
  ]);

  // Live popup when Admin/Partner activates a new voucher while the user is already logged in (works on Vercel too).
  useEffect(() => {
    if (!canShowPopup) return;
    return subscribeDomainUpdated("vouchers", (meta) => {
      if (meta?.lastAction === "VOUCHER_ACTIVATED" && meta.lastEntityId) {
        pendingActivatedIdRef.current = meta.lastEntityId;
      }
    });
  }, [canShowPopup]);

  useEffect(() => {
    if (!canShowPopup || !popupReady || !initialPopupChecked || !activeVouchers.isSuccess || !myVouchers.isSuccess) return;
    const list = activeVouchers.data ?? [];
    const targetId = pendingActivatedIdRef.current;

    const newlyArrived =
      (targetId ? list.find((v) => v.id === targetId && isVoucherAvailable(v)) : undefined) ??
      list.find((v) => !seenVoucherIdsRef.current.has(v.id) && isVoucherAvailable(v));

    for (const v of list) seenVoucherIdsRef.current.add(v.id);

    if (newlyArrived) {
      pendingActivatedIdRef.current = null;
      if (!modalOpen && !pendingVoucher && !claimedIds.has(newlyArrived.id) && !dismissedIds.has(newlyArrived.id)) {
        showVoucher(newlyArrived);
      }
    }
  }, [
    activeVouchers.data,
    activeVouchers.isSuccess,
    canShowPopup,
    claimedIds,
    dismissedIds,
    initialPopupChecked,
    modalOpen,
    myVouchers.isSuccess,
    pendingVoucher,
    popupReady,
    showVoucher
  ]);

  // Socket.IO instant voucher push for local / long-running Node server.
  useEffect(() => {
    if (!canShowPopup || !popupReady || !token) return;

    const socket = getSocket(token);

    function handleVoucherNew(voucher: Voucher) {
      queryClient.invalidateQueries({ queryKey: ["public-vouchers"] });
      queryClient.invalidateQueries({ queryKey: ["active-vouchers"] });
      if (claimedIds.has(voucher.id)) return;
      showVoucher(voucher);
    }

    socket.on("voucher:new", handleVoucherNew);
    return () => {
      socket.off("voucher:new", handleVoucherNew);
    };
  }, [canShowPopup, claimedIds, popupReady, queryClient, showVoucher, token]);

  return {
    pendingVoucher: canShowPopup ? pendingVoucher : null,
    modalOpen: canShowPopup && modalOpen,
    onClose: handleClose,
    onClaim: handleClaim
  };
}
