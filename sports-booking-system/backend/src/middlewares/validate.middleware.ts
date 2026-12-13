import type { NextFunction, Request, Response } from "express";
import type { ZodObject } from "zod";
import { ZodError } from "zod";
import { ValidationError } from "../shared/errors/AppError.js";

/**
 * Detects whether a schema is wrapped (has body/query/params) or flat.
 * A wrapped schema has keys that match exactly "body", "query", "params".
 */
function isWrappedSchema(schema: ZodObject<any>): boolean {
  const keys = Object.keys(schema.shape);
  return keys.includes("body") || keys.includes("query") || keys.includes("params");
}

export function validate(schema: ZodObject<any>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (isWrappedSchema(schema)) {
        // Wrapped schema: { body, query, params } — parse all three fields
        const parsed = schema.parse({
          body: req.body,
          query: req.query,
          params: req.params
        }) as Record<string, unknown>;

        if ("body" in parsed && parsed.body !== undefined) req.body = parsed.body;
        if ("query" in parsed && parsed.query !== undefined) {
          // Preserve live-sync cache-busting query tag `_v` across Zod query schemas.
          const rawVersionTag = typeof req.query._v === "string" ? req.query._v : undefined;
          req.query = parsed.query as typeof req.query;
          if (rawVersionTag !== undefined && req.query._v === undefined) {
            req.query._v = rawVersionTag;
          }
        }
        if ("params" in parsed && parsed.params !== undefined) {
          req.params = parsed.params as typeof req.params;
        }
      } else {
        // Flat schema — determine which request field(s) the schema keys belong to.
        const keys = Object.keys(schema.shape);
        // Only treat as params when EVERY key is a route param identifier (avoid hijacking body/query schemas).
        const paramsKeys = new Set(["slug", "id", "commentId", "postId", "courtId", "userId", "voucherId", "bookingId"]);
        const allParamsKeys = keys.length > 0 && keys.every((k) => paramsKeys.has(k));

        if (allParamsKeys) {
          const parsed = schema.parse(req.params);
          Object.assign(req.params, parsed as Record<string, string>);
        } else {
          const parsed = schema.parse(req.body);
          req.body = parsed;
        }
      }

      return next();
    } catch (error) {
      if (error instanceof ZodError) {
        const fieldErrors = error.flatten().fieldErrors as Record<string, string[]>;
        return next(new ValidationError("Dữ liệu gửi lên không hợp lệ", fieldErrors));
      }
      return next(error);
    }
  };
}