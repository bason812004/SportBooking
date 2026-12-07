import { api } from "../../../lib/axios";
import type { ApiResponse, Booking, BookingBill, OverdueBooking, Paginated } from "../../../types/api";
import type { AffectedBooking } from "../../partner/api/partnerApi";

export type RecipientDashboard = {
  courtName: string;
  bookingsToday: number;
  pendingBookings: number;
  revenue: number;
  recentBookings: Array<{
    id: string;
    bookingDate: string;
    startTime: string;
    endTime: string;
    totalPrice: number;
    bookingStatus: string;
    user: {
      fullName: string;
      phone: string | null;
    };
  }>;
};

export type RecipientCourtSurface = {
  id: string;
  courtId: string;
  code: string;
  name: string;
  capacity?: string | null;
  surface?: string | null;
  size?: string | null;
  imageUrl?: string | null;
  status: "ACTIVE" | "INACTIVE";
  sortOrder: number;
  depositPercent: number;
};

export type RecipientOperationBooking = {
  id: string;
  bookingCode: string;
  customerName: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  startTime: string;
  endTime: string;
  bookingStatus: string;
  paymentStatus: string;
  totalPrice: number;
  checkedInAt?: string | null;
};

export type RecipientOperationItem = {
  surface: {
    id: string;
    code: string;
    name: string;
    capacity?: string | null;
    surface?: string | null;
    size?: string | null;
    imageUrl?: string | null;
    status: "ACTIVE" | "INACTIVE";
    /** Who paused it: staff can reopen only a sub-court staff paused. */
    pausedByRole?: "PARTNER" | "RECIPIENT" | null;
    depositPercent: number;
  };
  status: "AVAILABLE" | "OCCUPIED" | "ENDING_SOON" | "OVERDUE" | "RESERVED_SOON" | "INACTIVE";
  minutesLeft: number | null;
  currentBooking: RecipientOperationBooking | null;
  latestEndedBooking: RecipientOperationBooking | null;
  nextBooking: RecipientOperationBooking | null;
  canExtend: boolean;
};

export type RecipientOperations = {
  court: { id: string; name: string };
  date: string;
  nowTime: string;
  summary: {
    total: number;
    available: number;
    occupied: number;
    endingSoon: number;
    overdue: number;
    reservedSoon: number;
  };
  items: RecipientOperationItem[];
};

export type RecipientSurfaceAvailabilitySlot = {
  startTime: string;
  endTime: string;
  status: "AVAILABLE" | "BOOKED" | "BLOCKED" | "HOLDING";
  price: number;
  bookingId?: string | null;
  bookingCode?: string | null;
  bookingStatus?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  blockId?: string | null;
  reason?: string | null;
  holdExpiresAt?: string | null;
  /** Who made the block: staff lift only their own, the partner's waits for the partner. */
  blockedBy?: "RECIPIENT" | "PARTNER" | null;
};

export type RecipientSurfaceAvailability = {
  courtSurfaceId: string;
  date: string;
  openingTime: string;
  closingTime: string;
  slotDurationMinutes: number;
  slots: RecipientSurfaceAvailabilitySlot[];
};

/** Every sub-court's grid for one day, in one answer (each entry as `surfaceAvailability` gives it). */
export type RecipientCourtDayAvailability = {
  date: string;
  surfaces: RecipientSurfaceAvailability[];
};

export type RecipientCourtDayHold = {
  courtSurfaceId: string | null;
  startTime: string;
  endTime: string;
  customerName: string | null;
  expiresAt: string;
};

export type RecipientCourtDayHolds = {
  date: string;
  courtId: string;
  holds: RecipientCourtDayHold[];
};

export type RecipientCalendarBooking = {
  id: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  bookingStatus: string;
  paymentStatus: string;
  totalPrice: string;
  courtSurfaceId: string | null;
  courtSurface: { id: string; name: string; code: string } | null;
  user: { fullName: string; phone?: string | null } | null;
};

export type RecipientCalendar = {
  court: { openingTime: string; closingTime: string };
  items: RecipientCalendarBooking[];
};

export type RecipientWalkInBookingPayload = {
  courtSurfaceId: string;
  customerName: string;
  customerPhone: string;
  bookingDate: string;
  startTime: string;
  minutes: number;
  paymentMethod: "CASH" | "BANK_TRANSFER";
  paymentType?: "FULL_PAYMENT" | "DEPOSIT" | "PAY_AT_COURT";
  note?: string;
  services?: Array<{ serviceId: string; quantity: number }>;
  /** Cash only: the amount staff confirmed taking (the quote's collectNow). */
  cashReceived?: number;
};

/** What a walk-in costs and what is collected now (court or deposit; services are paid later at the cashier). */
export type RecipientWalkInQuotePayload = {
  slots: Array<{ courtSurfaceId: string; bookingDate: string; startTime: string; minutes: number }>;
  occurrences?: number;
  paymentMethod: "CASH" | "BANK_TRANSFER";
  paymentType?: "FULL_PAYMENT" | "DEPOSIT" | "PAY_AT_COURT";
  services?: Array<{ serviceId: string; quantity: number }>;
};

export type RecipientWalkInQuote = {
  sessions: number;
  skipped: { courtSurfaceId: string; date: string; reason: string }[];
  courtTotal: number;
  servicesTotal: number;
  collectNow: number;
  depositPercent: number | null;
};

export type RecipientWalkInPayment = {
  id: string;
  provider: string;
  qrCodeUrl?: string | null;
  qrPayload?: string | null;
  paymentReference: string;
  expiresAt: string;
  amount: number;
};

/** The account the walk-in booking was attached to; `matchedExisting` when the phone already had one. */
export type RecipientWalkInCustomer = {
  id: string;
  fullName: string;
  phone: string | null;
  matchedExisting: boolean;
};

export type RecipientWalkInBookingResult = {
  booking: Booking;
  payment: RecipientWalkInPayment | null;
  customer: RecipientWalkInCustomer;
};

export type RecipientWalkInBookingOrderPayload = {
  customerName: string;
  customerPhone: string;
  slots: Array<{ courtSurfaceId: string; bookingDate: string; startTime: string; minutes: number }>;
  paymentMethod: "CASH" | "BANK_TRANSFER";
  paymentType?: "FULL_PAYMENT" | "DEPOSIT" | "PAY_AT_COURT";
  note?: string;
  services?: Array<{ serviceId: string; quantity: number }>;
  cashReceived?: number;
};

export type RecipientWalkInBookingOrderResult = {
  orderId: string;
  bookings: Booking[];
  payment: RecipientWalkInPayment | null;
  customer: RecipientWalkInCustomer;
};

export type RecipientRecurringBookingPayload = {
  customerName: string;
  customerPhone: string;
  slots: Array<{ courtSurfaceId: string; bookingDate: string; startTime: string; minutes: number }>;
  occurrences: number;
  paymentMethod: "CASH" | "BANK_TRANSFER";
  paymentType?: "FULL_PAYMENT" | "DEPOSIT" | "PAY_AT_COURT";
  note?: string;
  services?: Array<{ serviceId: string; quantity: number }>;
  cashReceived?: number;
};

export type RecipientRecurringBookingResult = {
  series: { id: string }[];
  created: Booking[];
  skipped: { courtSurfaceId: string; date: string; reason: string }[];
  payment: RecipientWalkInPayment | null;
  customer: RecipientWalkInCustomer;
};

export type RecipientCustomerMatch = {
  id: string;
  fullName: string;
  phone: string | null;
  bookingsCount: number;
  lastBookingDate: string | null;
};

export type RecipientCustomerHistoryBooking = {
  id: string;
  bookingCode: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  bookingStatus: string;
  totalPrice: number;
  courtSurface: { name: string; code: string } | null;
};

export type RecipientCustomerHistory = {
  customer: { id: string; fullName: string; phone: string | null };
  bookings: RecipientCustomerHistoryBooking[];
};

export type RecipientPaymentStatus = {
  id: string;
  bookingId: string;
  status: "UNPAID" | "PENDING" | "PROCESSING" | "PAID" | "FAILED" | "EXPIRED" | "CANCELLED" | "PARTIALLY_REFUNDED" | "REFUNDED";
  bookingStatus: string;
  amount: number;
  expiresAt: string;
  paidAt?: string | null;
  /** False in production: QR money is confirmed by the payment provider, never by staff. */
  manualConfirmAllowed: boolean;
};

/** What the counter will charge for extra time on a booking, under the court's partner-set policy. */
export type RecipientTimeChargeQuote = {
  policy: { earlyFreeMinutes: number; earlyMaxMinutes: number | null; earlyPricePercent: number; extensionPricePercent: number };
  /** An extension past the sub-court's closing time is not allowed and has no price. */
  extensions: Array<{ minutes: number; allowed: boolean; amount: number | null }>;
  /** Null unless the booking is today, not checked in, and has not started yet. */
  earlyCheckIn: {
    earlyMinutes: number;
    freeMinutes: number;
    chargedMinutes: number;
    maxMinutes: number | null;
    allowed: boolean;
    amount: number;
  } | null;
};

export type RecipientBookingGroup = {
  orderId: string | null;
  bookings: Array<Booking & { bill: BookingBill }>;
};

export const recipientApi = {
  async dashboard() {
    const { data } = await api.get<ApiResponse<RecipientDashboard>>("/recipient/dashboard");
    return data.data;
  },

  async bookings(params: {
    page?: number;
    limit?: number;
    status?: string;
    /** "true": only bookings being played now (the server's clock), whatever the dates. */
    serving?: "true";
    /** Booking code, customer name or phone. */
    search?: string;
    fromDate?: string;
    toDate?: string;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
  }) {
    const { data } = await api.get<ApiResponse<Paginated<RecipientBookingGroup>>>("/recipient/bookings", { params });
    return data.data;
  },

  async confirmBooking(id: string) {
    const { data } = await api.put<ApiResponse<Booking>>(`/recipient/bookings/${id}/confirm`);
    return data.data;
  },

  /** The reason is sent to the customer. */
  async rejectBooking(id: string, reason: string) {
    const { data } = await api.put<ApiResponse<Booking>>(`/recipient/bookings/${id}/reject`, { reason });
    return data.data;
  },

  /** Bookings of the staff member's court that are over but still open, with when the system finishes each. */
  async overdueBookings() {
    const { data } = await api.get<ApiResponse<OverdueBooking[]>>("/recipient/bookings/overdue");
    return data.data;
  },

  async completeBooking(id: string) {
    const { data } = await api.put<ApiResponse<Booking>>(`/recipient/bookings/${id}/complete`);
    return data.data;
  },

  async noShowBooking(id: string) {
    const { data } = await api.put<ApiResponse<Booking>>(`/recipient/bookings/${id}/no-show`);
    return data.data;
  },

  async calendar(params: { fromDate: string; toDate: string }) {
    const { data } = await api.get<ApiResponse<RecipientCalendar>>("/recipient/calendar", { params });
    return data.data;
  },

  async courtSurfaces() {
    const { data } = await api.get<ApiResponse<RecipientCourtSurface[]>>("/recipient/court-surfaces");
    return data.data;
  },

  /** Upcoming bookings on a sub-court, shown before pausing it (their customers are told). */
  async surfaceAffectedBookings(id: string) {
    const { data } = await api.get<ApiResponse<AffectedBooking[]>>(`/recipient/court-surfaces/${id}/affected-bookings`);
    return data.data;
  },
  async updateCourtSurfaceStatus(id: string, status: "ACTIVE" | "INACTIVE") {
    const { data } = await api.put<ApiResponse<RecipientCourtSurface & { notifiedBookings: number }>>(`/recipient/court-surfaces/${id}/status`, { status });
    return data.data;
  },

  async courtDayAvailability(date: string) {
    const { data } = await api.get<ApiResponse<RecipientCourtDayAvailability>>("/recipient/court-surfaces/availability", { params: { date } });
    return data.data;
  },

  async courtDayHolds(date: string) {
    const { data } = await api.get<ApiResponse<RecipientCourtDayHolds>>("/recipient/court-surfaces/holds", { params: { date } });
    return data.data;
  },

  async surfaceAvailability(courtSurfaceId: string, date: string) {
    const { data } = await api.get<ApiResponse<RecipientSurfaceAvailability>>(`/recipient/court-surfaces/${courtSurfaceId}/availability`, { params: { date } });
    return data.data;
  },

  async lockSlot(courtSurfaceId: string, payload: { bookingDate: string; startTime: string; minutes: number; reason?: string }) {
    const { data } = await api.post<ApiResponse<{ id: string }>>(`/recipient/court-surfaces/${courtSurfaceId}/lock`, payload);
    return data.data;
  },

  async unlockSlot(blockId: string) {
    const { data } = await api.post<ApiResponse<{ id: string }>>(`/recipient/availability-blocks/${blockId}/unlock`);
    return data.data;
  },

  async operations(params?: { date?: string; nowTime?: string }) {
    const { data } = await api.get<ApiResponse<RecipientOperations>>("/recipient/operations", { params });
    return data.data;
  },

  async extendBooking(id: string, minutes: number, targetSurfaceId?: string) {
    const { data } = await api.post<ApiResponse<Booking>>(`/recipient/bookings/${id}/extend`, { minutes, targetSurfaceId });
    return data.data;
  },

  async timeChargeQuote(id: string, extendMinutes: number[]) {
    const { data } = await api.get<ApiResponse<RecipientTimeChargeQuote>>(`/recipient/bookings/${id}/time-charge-quote`, {
      params: { extendMinutes: extendMinutes.join(",") }
    });
    return data.data;
  },

  async getExtendOptions(id: string, minutes: number) {
    const { data } = await api.get<ApiResponse<Array<{ id: string; name: string }>>>(`/recipient/bookings/${id}/extend-options`, {
      params: { minutes }
    });
    return data.data;
  },

  async quoteWalkIn(payload: RecipientWalkInQuotePayload) {
    const { data } = await api.post<ApiResponse<RecipientWalkInQuote>>("/recipient/operations/walk-in-quote", payload);
    return data.data;
  },

  async createWalkInBooking(payload: RecipientWalkInBookingPayload) {
    const { data } = await api.post<ApiResponse<RecipientWalkInBookingResult>>("/recipient/operations/walk-in-booking", payload);
    return data.data;
  },

  async createWalkInBookingOrder(payload: RecipientWalkInBookingOrderPayload) {
    const { data } = await api.post<ApiResponse<RecipientWalkInBookingOrderResult>>("/recipient/operations/walk-in-booking-order", payload);
    return data.data;
  },

  async createRecurringWalkInBooking(payload: RecipientRecurringBookingPayload) {
    const { data } = await api.post<ApiResponse<RecipientRecurringBookingResult>>("/recipient/operations/recurring-walk-in-booking", payload);
    return data.data;
  },

  async lookupCustomers(phone: string) {
    const { data } = await api.get<ApiResponse<{ matches: RecipientCustomerMatch[] }>>("/recipient/customers/lookup", { params: { phone } });
    return data.data;
  },

  async customerHistory(customerId: string) {
    const { data } = await api.get<ApiResponse<RecipientCustomerHistory>>(`/recipient/customers/${customerId}/history`);
    return data.data;
  },

  async checkInBooking(id: string) {
    const { data } = await api.post<ApiResponse<Booking & { extraChargeAmount?: number; earlyCheckIn?: RecipientTimeChargeQuote["earlyCheckIn"] }>>(
      `/recipient/bookings/${id}/check-in`
    );
    return data.data;
  },

  async earlyCheckOutBooking(id: string) {
    const { data } = await api.post<ApiResponse<Booking>>(`/recipient/bookings/${id}/early-check-out`);
    return data.data;
  },

  async paymentStatus(paymentId: string) {
    const { data } = await api.get<ApiResponse<RecipientPaymentStatus>>(`/recipient/payments/${paymentId}/status`);
    return data.data;
  },

  async confirmPayment(paymentId: string) {
    const { data } = await api.post<ApiResponse<RecipientPaymentStatus>>(`/recipient/payments/${paymentId}/confirm`);
    return data.data;
  },

  async syncPayment(paymentId: string) {
    const { data } = await api.post<ApiResponse<RecipientPaymentStatus>>(`/recipient/payments/${paymentId}/sync`);
    return data.data;
  }
};
