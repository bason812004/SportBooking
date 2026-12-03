import { useMutation, useQueryClient } from "@tanstack/react-query";
import { chatbotApi, type ConfirmBookingResult } from "../api/chatbotApi";

/** `onConfirmed` is given to the mutation itself, not to `mutate`, so it still runs when the chat was closed before the booking came back. */
export function useConfirmPendingBooking(onConfirmed: (result: ConfirmBookingResult) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pendingBookingId: string) => chatbotApi.confirmBooking(pendingBookingId),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      onConfirmed(result);
    }
  });
}
