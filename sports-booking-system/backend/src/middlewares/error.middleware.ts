import { Prisma } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../shared/errors/AppError.js";

export function errorMiddleware(error: Error, _req: Request, res: Response, _next: NextFunction) {
  if (error instanceof AppError) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
      errors: error.fieldErrors ?? {},
      error: {
        code: error.code,
        message: error.message,
        fieldErrors: error.fieldErrors ?? {}
      }
    });
  }

  // Two Serializable transactions (or row locks) collided: nothing was saved, the request can simply be sent again.
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
    const message = "Dữ liệu vừa được thay đổi bởi một thao tác khác, vui lòng thử lại";
    return res.status(409).json({
      success: false,
      message,
      errors: {},
      error: { code: "TRANSACTION_CONFLICT", message, fieldErrors: {} }
    });
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    console.error(`[PrismaError ${error.code}]`, error.message);
    const status = error.code === "P2002" ? 409 : error.code === "P2025" ? 404 : 400;
    const message =
      error.code === "P2002"
        ? "Dữ liệu đã tồn tại, vui lòng kiểm tra lại"
        : error.code === "P2025"
          ? "Không tìm thấy bản ghi yêu cầu"
          : "Yêu cầu dữ liệu không hợp lệ, vui lòng kiểm tra lại";
    return res.status(status).json({
      success: false,
      message,
      errors: {},
      error: {
        code: error.code,
        message,
        fieldErrors: {}
      }
    });
  }

  console.error("[UnhandledError]", error);
  return res.status(500).json({
    success: false,
    message: "He thong dang gap loi, vui long thu lai sau",
    errors: {},
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "He thong dang gap loi, vui long thu lai sau",
      fieldErrors: {}
    }
  });
}
