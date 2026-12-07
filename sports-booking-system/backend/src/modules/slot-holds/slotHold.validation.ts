import { z } from "zod";

const slotItemSchema = z.object({
  courtSurfaceId: z.string().trim().min(1).max(20).nullable().optional(),
  bookingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày đặt không hợp lệ"),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Giờ bắt đầu không hợp lệ"),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, "Giờ kết thúc không hợp lệ")
});

export const syncSlotHoldsSchema = z.object({
  params: z.object({
    courtId: z.string().trim().min(1).max(20)
  }),
  body: z.object({
    sessionId: z.string().trim().min(8).max(64),
    slots: z.array(slotItemSchema).max(30)
  })
});

export type SyncSlotHoldsBody = z.infer<typeof syncSlotHoldsSchema>["body"];
