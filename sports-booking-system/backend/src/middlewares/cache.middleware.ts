import type { NextFunction, Request, Response } from "express";

/**
 * Sets Edge CDN caching headers on public, anonymous GET endpoints.
 * Skips caching whenever an Authorization header is present so user-specific responses stay private.
 */
export function publicCache(sMaxAgeSeconds: number, staleWhileRevalidateSeconds = sMaxAgeSeconds * 3) {
  const maxAge = Math.min(30, sMaxAgeSeconds);
  const headerValue = `public, max-age=${maxAge}, s-maxage=${sMaxAgeSeconds}, stale-while-revalidate=${staleWhileRevalidateSeconds}`;
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Vary", "Authorization");
    if (req.method === "GET" && !req.headers.authorization) {
      res.setHeader("Cache-Control", headerValue);
    }
    next();
  };
}
