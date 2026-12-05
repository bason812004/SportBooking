import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { env } from "../../config/env.js";
import { prisma } from "../../config/db.js";
import { sessionRefusal } from "../auth/accountStatus.js";
import { verifyAccessToken } from "../auth/auth.security.js";
import { invalidateWeeklyScheduleCache } from "../weekly-schedule/weeklySchedule.service.js";
import { canWatchBooking, type SocketUser } from "./realtime.access.js";
import { registerRealtimeServer, registerWeeklyScheduleCacheInvalidator } from "./realtime.service.js";

export function initRealtime(httpServer: HttpServer) {
  const allowedOrigins = new Set([
    env.FRONTEND_URL,
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8081",
    "http://127.0.0.1:8081",
    "http://localhost:19006",
    "http://127.0.0.1:19006"
  ]);

  const io = new Server(httpServer, {
    cors: {
      origin(origin, callback) {
        if (
          !origin ||
          allowedOrigins.has(origin) ||
          process.env.NODE_ENV !== "production" ||
          /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin)
        ) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} is not allowed by Socket.IO CORS`));
      },
      credentials: true
    }
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.auth?.accessToken;
    if (!token || typeof token !== "string") return next(new Error("UNAUTHORIZED"));

    try {
      const payload = verifyAccessToken(token);
      // Same rule as the HTTP auth middleware: a locked account's still-valid token does not connect.
      // Locked accounts and sessions ended by a password change cannot (re)connect either.
      if (await sessionRefusal(payload.sub, (payload as { iat?: number }).iat)) return next(new Error("UNAUTHORIZED"));
      socket.data.user = { id: payload.sub, role: payload.role };
      return next();
    } catch {
      return next(new Error("UNAUTHORIZED"));
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user as SocketUser;
    socket.join(`user:${user.id}`);
    if (user.role === "ADMIN") socket.join("admin");

    socket.on("court:subscribe", (courtId: string) => {
      if (courtId) socket.join(`court:${courtId}`);
    });
    socket.on("court:unsubscribe", (courtId: string) => {
      if (courtId) socket.leave(`court:${courtId}`);
    });
    // Court rooms only carry availability, which every court page shows anyway; booking rooms are checked.
    socket.on("booking:subscribe", async (bookingId: string) => {
      try {
        if (await canWatchBooking(user, bookingId)) socket.join(`booking:${bookingId}`);
        else socket.emit("booking:subscribe-error", { bookingId, reason: "FORBIDDEN" });
      } catch {
        socket.emit("booking:subscribe-error", { bookingId });
      }
    });
    socket.on("booking:unsubscribe", (bookingId: string) => {
      if (bookingId) socket.leave(`booking:${bookingId}`);
    });
    socket.on("team-post:subscribe", async (postId: string) => {
      if (!postId) return;
      try {
        const [member] = await prisma.$queryRaw<Array<{ exists: boolean }>>`
          select exists (
            select 1
            from team_recruitment_posts p
            where p.id = ${postId}
              and (
                p.user_id = ${user.id}
                or exists (
                  select 1 from team_post_members m
                  where m.post_id = p.id
                    and m.user_id = ${user.id}
                    and m.status = 'ACTIVE'
                )
              )
          ) as "exists"
        `;
        if (member?.exists) {
          socket.join(`team-post:${postId}`);
          socket.emit("team-post:subscribe-ok", { postId });
        } else {
          socket.emit("team-post:subscribe-error", { postId, reason: "NOT_MEMBER" });
        }
      } catch {
        socket.emit("team-post:subscribe-error", { postId });
      }
    });
    socket.on("team-post:unsubscribe", (postId: string) => {
      if (postId) socket.leave(`team-post:${postId}`);
    });
    socket.on("team-post:leave", async (postId: string) => {
      if (!postId) return;
      socket.leave(`team-post:${postId}`);
      socket.emit("team-post:unsubscribed", { postId });
    });

    if (user.role === "PARTNER") {
      void prisma.partnerProfile
        .findUnique({ where: { userId: user.id }, select: { id: true } })
        .then((partner) => {
          if (partner) socket.join(`partner:${partner.id}`);
        })
        .catch((err) => {
          console.warn("[Realtime] Failed to join partner room:", err instanceof Error ? err.message : err);
        });
    }
  });

  registerRealtimeServer(io);
  registerWeeklyScheduleCacheInvalidator((courtId, weekStart) => {
    invalidateWeeklyScheduleCache(courtId, weekStart);
  });
  return io;
}
