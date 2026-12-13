import { z } from "zod";

const clockTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Giờ không hợp lệ (HH:mm)");
const endClockTime = z.string().regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/, "Giờ kết thúc không hợp lệ");

const slotItemSchema = z
  .object({
    courtSurfaceId: z.string().trim().min(1).max(20).nullable().optional(),
    bookingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày đặt không hợp lệ"),
    startTime: clockTime,
    endTime: endClockTime
  })
  .refine(
    (slot) => {
      const end = slot.endTime === "00:00" ? "24:00" : slot.endTime;
      return end > slot.startTime;
    },
    { message: "Giờ kết thúc phải sau giờ bắt đầu", path: ["endTime"] }
  );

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
