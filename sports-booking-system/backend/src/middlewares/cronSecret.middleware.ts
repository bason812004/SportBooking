import { createHash, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { AuthError, ForbiddenError } from "../shared/errors/AppError.js";

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

/**
 * Lets a call through only with "Authorization: Bearer <CRON_SECRET>", the header Vercel Cron sends when the project
 * has CRON_SECRET set. Without CRON_SECRET every call is refused. Compared as digests, in constant time.
 */
export function cronSecretMiddleware(req: Request, _res: Response, next: NextFunction) {
  const secret = env.CRON_SECRET;
  if (!secret) return next(new ForbiddenError("Chưa cấu hình CRON_SECRET, không chạy được tác vụ nền qua HTTP"));
  const header = req.headers.authorization ?? "";
  const given = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  if (!given || !timingSafeEqual(digest(given), digest(secret))) return next(new AuthError("Khoá tác vụ nền không đúng"));
  next();
}
