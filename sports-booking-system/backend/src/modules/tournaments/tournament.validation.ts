import { z } from "zod";

// IDs in this app are custom prefixed varchar (e.g. "c0001"), not real UUIDs.
const id = z.string().trim().min(1).max(40);
const blankToNull = (value: unknown) => (typeof value === "string" ? value.trim() || null : value);
const optionalText = (max: number) => z.preprocess(blankToNull, z.string().max(max, `Tối đa ${max} ký tự`).nullable().optional());

export const tournamentIdParamsSchema = z.object({
  params: z.object({ id })
});

export const tournamentRegistrationSchema = z.object({
  params: z.object({ id }),
  body: z.object({
    teamName: z.string().max(160).optional(),
    contactPhone: z.string().min(6).max(30),
    note: z.string().optional()
  })
});

const entryFeeField = z.number().nonnegative().max(100_000_000);

// The partner writes the content only. The status is the admin's review decision, or follows from the partner's own
// actions (a rejected tournament saved again is resubmitted; "Huỷ giải" cancels it): see tournamentService.
const tournamentBodySchema = z.object({
  courtId: id,
  title: z.string().trim().min(2, "Tên giải có ít nhất 2 ký tự").max(220),
  description: optionalText(5000),
  sportType: z.string().trim().min(2, "Nhập môn thể thao").max(80),
  // Only web links: a stored "javascript:" link would run in whoever opens it. Empty means no cover.
  coverImageUrl: z.preprocess(
    blankToNull,
    z.string().url("Ảnh bìa phải là một đường dẫn").refine((value) => /^https?:\/\//i.test(value), "Chỉ chấp nhận đường dẫn http(s)").nullable().optional()
  ),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  registrationDeadline: z.string().datetime(),
  maxParticipants: z.number().int().positive("Số người tối đa phải lớn hơn 0").max(10000),
  entryFee: entryFeeField.default(0),
  prizeDescription: optionalText(1000)
});

export const tournamentWriteSchema = z.object({
  body: tournamentBodySchema
});

export const tournamentUpdateSchema = z.object({
  params: z.object({ id }),
  body: tournamentBodySchema.extend({ entryFee: entryFeeField }).partial()
});
