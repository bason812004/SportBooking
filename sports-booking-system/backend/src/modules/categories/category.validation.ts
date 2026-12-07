import { z } from "zod";

export const categoryWriteSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, "Tên danh mục cần ít nhất 2 ký tự").max(100, "Tên danh mục tối đa 100 ký tự"),
    slug: z.string().min(2).optional(),
    description: z.string().trim().max(500, "Mô tả tối đa 500 ký tự").optional(),
    status: z.enum(["ACTIVE", "INACTIVE"]).optional()
  })
});
