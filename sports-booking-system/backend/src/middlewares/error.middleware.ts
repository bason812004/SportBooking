import { Prisma } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { AppError } from "../shared/errors/AppError.js";

type ErrorReply = { status: number; code: string; message: string; fieldErrors?: Record<string, string[]> };

const SERVER_ERROR: ErrorReply = {
  status: 500,
  code: "INTERNAL_SERVER_ERROR",
  message: "Hệ thống đang gặp lỗi, vui lòng thử lại sau"
};

// Input problems Prisma reports before or while writing: wrong type, missing value, bad UUID...
const INVALID_INPUT_CODES = new Set(["P2006", "P2007", "P2011", "P2019", "P2020", "P2023"]);
const INVALID_INPUT_PG_CODES = new Set(["22P02", "22003", "22007", "22008", "23502", "23514"]);

/** Postgres SQLSTATE of a failed raw query: Prisma wraps it as P2010 and keeps it in meta.code. */
function postgresCode(error: Prisma.PrismaClientKnownRequestError) {
  const code = (error.meta as { code?: unknown } | undefined)?.code;
  return typeof code === "string" ? code : undefined;
}

/**
 * The reply for a database failure the user can act on. Driver text (SQL, table, column, constraint
 * names, values) never leaves the server; a failure not listed here is a server fault (500).
 */
function databaseReply(error: Prisma.PrismaClientKnownRequestError): ErrorReply | null {
  const pg = postgresCode(error);
  // Two Serializable transactions (or row locks) collided: nothing was saved, the request can simply be sent again.
  if (error.code === "P2034" || pg === "40001" || pg === "40P01") {
    return { status: 409, code: "TRANSACTION_CONFLICT", message: "Dữ liệu vừa được thay đổi bởi một thao tác khác, vui lòng thử lại" };
  }
  if (error.code === "P2002" || pg === "23505") {
    return { status: 409, code: "DUPLICATE", message: "Dữ liệu đã tồn tại, vui lòng kiểm tra lại" };
  }
  if (error.code === "P2025") {
    return { status: 404, code: "NOT_FOUND", message: "Không tìm thấy dữ liệu" };
  }
  if (error.code === "P2003" || error.code === "P2014" || pg === "23503") {
    return { status: 409, code: "REFERENCE_CONFLICT", message: "Dữ liệu liên quan không tồn tại hoặc đang được sử dụng ở nơi khác" };
  }
  if (error.code === "P2000" || pg === "22001") {
    return { status: 400, code: "VALIDATION_ERROR", message: "Có trường dữ liệu dài hơn mức cho phép" };
  }
  if (INVALID_INPUT_CODES.has(error.code) || (pg !== undefined && INVALID_INPUT_PG_CODES.has(pg))) {
    return { status: 400, code: "VALIDATION_ERROR", message: "Dữ liệu không hợp lệ" };
  }
  return null;
}

/** Errors raised before a route runs: unreadable JSON body, body or upload over the size limit. */
function requestReply(error: Error): ErrorReply | null {
  if (error instanceof multer.MulterError) {
    return error.code === "LIMIT_FILE_SIZE"
      ? { status: 413, code: "UPLOAD_TOO_LARGE", message: "Tệp tải lên vượt quá dung lượng cho phép" }
      : { status: 400, code: "UPLOAD_ERROR", message: "Tệp tải lên không hợp lệ" };
  }
  const parserError = error as Error & { type?: unknown; status?: unknown; expose?: unknown };
  if (parserError.type === "entity.parse.failed") {
    return { status: 400, code: "VALIDATION_ERROR", message: "Dữ liệu gửi lên không đúng định dạng JSON" };
  }
  if (parserError.type === "entity.too.large") {
    return { status: 413, code: "PAYLOAD_TOO_LARGE", message: "Dữ liệu gửi lên quá lớn" };
  }
  if (parserError.expose === true && typeof parserError.status === "number" && parserError.status >= 400 && parserError.status < 500) {
    return { status: parserError.status, code: "BAD_REQUEST", message: "Yêu cầu không hợp lệ" };
  }
  return null;
}

function routeOf(req: Request) {
  // Path only: query strings can carry search text, phone numbers or tokens.
  return `${req.method} ${req.baseUrl}${req.path}`;
}

export function errorMiddleware(error: Error, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(error);

  let reply: ErrorReply;
  if (error instanceof AppError) {
    reply = { status: error.statusCode, code: error.code, message: error.message, fieldErrors: error.fieldErrors };
    if (reply.status >= 500) console.error(`[error] ${routeOf(req)}`, error);
  } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const known = databaseReply(error);
    reply = known ?? SERVER_ERROR;
    if (known) console.warn(`[db] ${routeOf(req)} -> ${error.code}${postgresCode(error) ? `/${postgresCode(error)}` : ""}`);
    else console.error(`[error] ${routeOf(req)}`, error);
  } else {
    const known = requestReply(error);
    reply = known ?? SERVER_ERROR;
    if (!known) console.error(`[error] ${routeOf(req)}`, error);
  }

  const fieldErrors = reply.fieldErrors ?? {};
  return res.status(reply.status).json({
    success: false,
    message: reply.message,
    errors: fieldErrors,
    error: { code: reply.code, message: reply.message, fieldErrors }
  });
}
