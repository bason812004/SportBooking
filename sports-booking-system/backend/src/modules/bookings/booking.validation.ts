import { z } from "zod";
import { MAX_REPEAT_WEEKS, MIN_REPEAT_WEEKS } from "./booking.recurrence.js";

const fullHourTime = z.string().regex(/^(?:[01]\d|2[0-3]):00$/, "Giờ đặt sân phải là giờ chẵn, ví dụ 06:00");

export const createBookingSchema = z.object({
  body: z.object({
    courtId: z.string().min(1),
    bookingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    startTime: fullHourTime,
    endTime: fullHourTime,
    paymentMethod: z.enum(["CASH", "BANK_TRANSFER", "E_WALLET"]).default("CASH"),
    voucherId: z.string().min(1).optional(),
    voucherCode: z.string().min(2).max(40).optional(),
    note: z.string().max(500).optional(),
    services: z.array(z.object({ serviceId: z.string().min(1), quantity: z.number().int().positive() })).default([])
  })
});

const bookingSlotSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  startTime: fullHourTime,
  endTime: fullHourTime,
  courtSurfaceId: z.string().min(1).optional()
});

const bookingServiceSchema = z.object({
  serviceId: z.string().min(1),
  quantity: z.number().int().positive().max(99)
});

const bookingDaySchema = z.object({
  bookingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slots: z.array(bookingSlotSchema).min(1).max(12)
});

const ymdDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Weekly series: `days` is its first week (at most 7 days), repeated for `repeatWeeks` weeks. */
const repeatFields = {
  repeatWeeks: z.number().int().min(MIN_REPEAT_WEEKS).max(MAX_REPEAT_WEEKS).optional(),
  skipDates: z.array(ymdDate).max(MAX_REPEAT_WEEKS * 7).default([])
};

function repeatWithinOneWeek(body: { days: unknown[]; repeatWeeks?: number }, ctx: z.RefinementCtx) {
  if (body.repeatWeeks && body.days.length > 7) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["days"], message: "Lịch lặp hàng tuần chọn tối đa 7 ngày trong tuần đầu" });
  }
}

export const bookingQuoteSchema = z.object({
  body: z
    .object({
      courtId: z.string().min(1),
      days: z.array(bookingDaySchema).min(1).max(14),
      services: z.array(bookingServiceSchema).default([]),
      voucherId: z.string().min(1).optional(),
      voucherCode: z.string().min(2).max(40).optional(),
      ...repeatFields
    })
    .superRefine(repeatWithinOneWeek)
});

export const bookingCheckoutSchema = z.object({
  body: z
    .object({
      courtId: z.string().min(1),
      days: z.array(bookingDaySchema).min(1).max(14),
      services: z.array(bookingServiceSchema).default([]),
      voucherId: z.string().min(1).optional(),
      voucherCode: z.string().min(2).max(40).optional(),
      paymentType: z.enum(["DEPOSIT", "FULL_PAYMENT", "PAY_AT_COURT"]),
      note: z.string().max(500).optional(),
      ...repeatFields
    })
    .superRefine(repeatWithinOneWeek)
});

export const cancelBookingSchema = z.object({
  params: z.object({ id: z.string().min(1) }),
  body: z.object({ cancelReason: z.string().min(3).optional() })
});

export const addBookingServiceSchema = z.object({
  params: z.object({ id: z.string().min(1) }),
  body: z.object({
    serviceId: z.string().min(1),
    quantity: z.number().int().positive().max(99)
  })
});

export const bookingIdParamsSchema = z.object({
  params: z.object({ id: z.string().trim().min(1).max(64) })
});

export const bookingServiceParamsSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1).max(64),
    serviceId: z.string().trim().min(1).max(64)
  })
});

export const updateBookingServiceSchema = z.object({
  params: z.object({ id: z.string().min(1), serviceId: z.string().min(1) }),
  body: z.object({
    quantity: z.number().int().positive().max(99)
  })
});

