import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { useAuth } from "../../auth/hooks/useAuth";
import type { ConfirmBookingResult } from "../api/chatbotApi";
import { useChatbot } from "../hooks/useChatbot";
import { ChatInput } from "./ChatInput";
import { ChatWindow } from "./ChatWindow";
import { PendingBookingCard } from "./PendingBookingCard";
import { QuickSuggestions } from "./QuickSuggestions";

export function ChatWidgetDrawer({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation("chat");
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const { messages, sendMessage, isSending, pendingBooking, clearPendingBooking, error } = useChatbot();

  // Same next page as the booking page after checkout: the QR to pay (the slot is held only while it is open),
  // or the booking itself when nothing is paid online.
  const handleBookingConfirmed = (result: ConfirmBookingResult) => {
    clearPendingBooking();
    onClose();
    if (result.paymentId) {
      navigate(`/payment/${result.paymentId}`, { state: { bookings: result.bookings ?? [], isRecurring: Boolean(result.isRecurring) } });
    } else {
      navigate(`/user/bookings/${result.bookingId}`);
    }
  };

  return (
    <div className="fixed inset-x-3 bottom-[84px] z-50 flex max-h-[min(600px,calc(100dvh-6.5rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:inset-x-auto sm:bottom-40 sm:right-6 sm:w-[380px]">
      <div className="flex items-center justify-between border-b border-slate-200 bg-emerald-600 px-4 py-3 text-white">
        <div>
          <p className="font-black">{t("title")}</p>
          <p className="text-xs text-emerald-100">{t("subtitle")}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="grid h-8 w-8 place-items-center rounded-full transition hover:bg-emerald-700"
          aria-label={t("pendingBooking.cancel")}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {!isAuthenticated && (
        <p className="bg-amber-50 px-4 py-2 text-xs text-amber-800">{t("guestBanner")}</p>
      )}

      <ChatWindow messages={messages} isSending={isSending} />
      {pendingBooking && (
        <PendingBookingCard pendingBooking={pendingBooking} onDismiss={clearPendingBooking} onConfirmed={handleBookingConfirmed} />
      )}
      {error && (
        <p className="px-4 pb-2 text-xs text-rose-600">
          {(error as Error & { code?: string }).code === "CHATBOT_QUOTA_EXCEEDED" ? t("errorQuota") : t("errorGeneric")}
        </p>
      )}
      <QuickSuggestions isAuthenticated={isAuthenticated} onPick={sendMessage} />
      <ChatInput onSend={sendMessage} disabled={isSending} />
    </div>
  );
}
