import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";
import { Prisma } from "@prisma/client";
import multer from "multer";
import { ConflictError } from "../shared/errors/AppError.js";
import { errorMiddleware } from "./error.middleware.js";

const request = { method: "GET", baseUrl: "/api/admin", path: "/bookings" } as any;

function reply(error: Error, headersSent = false) {
  const res: any = {
    headersSent,
    status(code: number) { this.statusCode = code; return this; },
    json(body: unknown) { this.body = body; return this; }
  };
  let passedOn: unknown;
  errorMiddleware(error, request, res, (value?: unknown) => { passedOn = value; });
  return { status: res.statusCode, body: res.body, passedOn };
}

const dbError = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError(
    'Invalid `prisma.$queryRawUnsafe()` invocation: duplicate key value violates unique constraint "users_email_key" (email)=(a@b.c)',
    { code, clientVersion: "test", meta }
  );

beforeEach(() => {
  mock.method(console, "error", () => {});
  mock.method(console, "warn", () => {});
});

describe("error replies", () => {
  it("passes a business error through with its code and field errors", () => {
    const { status, body } = reply(new ConflictError("Khách còn nợ 150.000đ", "BOOKING_BALANCE_DUE"));
    assert.equal(status, 409);
    assert.deepEqual(body, {
      success: false,
      message: "Khách còn nợ 150.000đ",
      errors: {},
      error: { code: "BOOKING_BALANCE_DUE", message: "Khách còn nợ 150.000đ", fieldErrors: {} }
    });
  });

  it("never sends the database's own text, table, constraint or values", () => {
    for (const error of [dbError("P2002", { target: ["email"] }), dbError("P2010", { code: "23505" }), dbError("P2010", { code: "42601" })]) {
      const text = JSON.stringify(reply(error).body);
      assert.doesNotMatch(text, /prisma|constraint|users_email_key|a@b\.c|P20\d\d|42601/i);
    }
  });

  it("answers what the user can act on, and a server fault for the rest", () => {
    assert.deepEqual([reply(dbError("P2002")).status, reply(dbError("P2002")).body.error.code], [409, "DUPLICATE"]);
    assert.equal(reply(dbError("P2010", { code: "23505" })).status, 409);
    assert.deepEqual([reply(dbError("P2034")).status, reply(dbError("P2034")).body.error.code], [409, "TRANSACTION_CONFLICT"]);
    assert.equal(reply(dbError("P2025")).status, 404);
    assert.equal(reply(dbError("P2023")).status, 400);
    assert.deepEqual([reply(dbError("P2010", { code: "42601" })).status, reply(dbError("P2010")).body.message], [500, "Hệ thống đang gặp lỗi, vui lòng thử lại sau"]);
    assert.equal(reply(new Error("boom")).status, 500);
  });

  it("answers an unreadable body or an oversized upload as the client's mistake", () => {
    const badJson = Object.assign(new SyntaxError("Unexpected token } in JSON at position 9"), { type: "entity.parse.failed", status: 400, expose: true });
    assert.deepEqual([reply(badJson).status, reply(badJson).body.message], [400, "Dữ liệu gửi lên không đúng định dạng JSON"]);
    assert.equal(reply(new multer.MulterError("LIMIT_FILE_SIZE")).status, 413);
  });

  it("leaves a response that already started to Express", () => {
    const error = new Error("stream broke");
    const { status, passedOn } = reply(error, true);
    assert.equal(status, undefined);
    assert.equal(passedOn, error);
  });
});
