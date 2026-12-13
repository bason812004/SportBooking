import { AuthError } from "../shared/errors/AppError.js";
import type { NextFunction, Request, Response } from "express";
import type { UserRole } from "@prisma/client";
import { sessionRefusal } from "../modules/auth/accountStatus.js";
import { verifyAccessToken } from "../modules/auth/auth.security.js";

type JwtPayload = {
  sub: string;
  role: UserRole;
  iat?: number;
};

/**
 * Strict auth middleware — requires a valid, non-expired token of an account that is still active.
 * Throws AuthError if missing or invalid, once the account is locked, or when its sessions were revoked after the token was issued.
 */
export async function authMiddleware(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;

  if (!token) {
    return next(new AuthError());
  }

  let payload: JwtPayload;
  try {
    payload = verifyAccessToken(token) as JwtPayload;
  } catch {
    return next(new AuthError("Phiên đăng nhập không hợp lệ hoặc đã hết hạn"));
  }

  try {
    const refusal = await sessionRefusal(payload.sub, payload.iat);
    if (refusal === "LOCKED") return next(new AuthError("Tài khoản đang bị khoá"));
    if (refusal === "REVOKED") return next(new AuthError("Phiên đăng nhập đã hết hiệu lực, vui lòng đăng nhập lại"));
  } catch (error) {
    return next(error);
  }
  req.user = { id: payload.sub, role: payload.role };
  return next();
}

/**
 * Optional auth middleware — attaches user if a valid, active, non-revoked token is present,
 * and silently treats missing, expired, locked, or revoked tokens as anonymous.
 */
export async function optionalAuthMiddleware(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;

  if (!token) {
    return next(); // No token — proceed without user
  }

  try {
    const payload = verifyAccessToken(token) as JwtPayload;
    const refusal = await sessionRefusal(payload.sub, payload.iat);
    if (!refusal) {
      req.user = { id: payload.sub, role: payload.role };
    }
  } catch {
    // Expired, invalid, or unavailable — proceed as anonymous
  }

  return next();
}

/**
 * Live-sync auth middleware — parses a valid JWT without failing the request on LOCKED/REVOKED
 * so GET /api/realtime/sync can still report `{ locked, revoked }` to kick the client out immediately,
 * while hiding notification payloads whenever the session is no longer valid.
 */
export function liveSyncAuthMiddleware(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;

  if (!token) return next();

  try {
    const payload = verifyAccessToken(token) as JwtPayload;
    req.user = { id: payload.sub, role: payload.role };
    (req as Request & { tokenIat?: number }).tokenIat = payload.iat;
  } catch {
    // Expired or invalid token — proceed as anonymous
  }

  return next();
}
