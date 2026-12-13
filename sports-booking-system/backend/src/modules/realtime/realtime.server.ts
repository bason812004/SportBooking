import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { env } from "../../config/env.js";
import { prisma } from "../../config/db.js";
import { sessionRefusal } from "../auth/accountStatus.js";
import { verifyAccessToken } from "../auth/auth.security.js";
import { invalidateWeeklyScheduleCache } from "../weekly-schedule/weeklySchedule.service.js";
import { canWatchBooking, canWatchCourtOps, type SocketUser } from "./realtime.access.js";
import { registerRealtimeServer, registerWeeklyScheduleCacheInvalidator } from "./realtime.service.js";

export function initRealtime(httpServer: HttpServer) {
  const configuredFrontendOrigins = env.FRONTEND_URL.split(",")
    .map((item) => item.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  const allowedOrigins = new Set([
    ...configuredFrontendOrigins,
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
        const normalized = origin?.replace(/\/+$/, "");
        if (
          !normalized ||
          allowedOrigins.has(normalized) ||
          (process.env.NODE_ENV !== "production" &&
            /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(normalized))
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

    socket.on("court:subscribe", (courtId: unknown) => {
      if (typeof courtId === "string" && courtId.trim()) socket.join(`court:${courtId.trim()}`);
    });
    socket.on("court:unsubscribe", (courtId: unknown) => {
      if (typeof courtId === "string" && courtId.trim()) socket.leave(`court:${courtId.trim()}`);
    });
    socket.on("court-ops:subscribe", async (courtId: unknown) => {
      try {
        if (typeof courtId === "string" && courtId.trim() && (await canWatchCourtOps(user, courtId.trim()))) {
          socket.join(`court-ops:${courtId.trim()}`);
        } else {
          socket.emit("court-ops:subscribe-error", { courtId, reason: "FORBIDDEN" });
        }
      } catch {
        socket.emit("court-ops:subscribe-error", { courtId });
      }
    });
    socket.on("court-ops:unsubscribe", (courtId: unknown) => {
      if (typeof courtId === "string" && courtId.trim()) socket.leave(`court-ops:${courtId.trim()}`);
    });
    // Court rooms only carry availability, which every court page shows anyway; booking rooms are checked.
    socket.on("booking:subscribe", async (bookingId: unknown) => {
      try {
        if (typeof bookingId === "string" && (await canWatchBooking(user, bookingId))) socket.join(`booking:${bookingId}`);
        else socket.emit("booking:subscribe-error", { bookingId, reason: "FORBIDDEN" });
      } catch {
        socket.emit("booking:subscribe-error", { bookingId });
      }
    });
    socket.on("booking:unsubscribe", (bookingId: unknown) => {
      if (typeof bookingId === "string" && bookingId.trim()) socket.leave(`booking:${bookingId.trim()}`);
    });
    socket.on("team-post:subscribe", async (postId: unknown) => {
      if (typeof postId !== "string" || !postId.trim()) return;
      const safePostId = postId.trim();
      try {
        const [member] = await prisma.$queryRaw<Array<{ exists: boolean }>>`
          select exists (
            select 1
            from team_post_members m
            join team_recruitment_posts p on p.id = m.post_id
            where m.post_id = ${safePostId}
              and m.user_id = ${user.id}
              and m.status = 'ACTIVE'
          ) as "exists"
        `;
        if (member?.exists) {
          socket.join(`team-post:${safePostId}`);
          socket.emit("team-post:subscribe-ok", { postId: safePostId });
        } else {
          socket.emit("team-post:subscribe-error", { postId: safePostId, reason: "NOT_MEMBER" });
        }
      } catch {
        socket.emit("team-post:subscribe-error", { postId: safePostId });
      }
    });
    socket.on("team-post:unsubscribe", (postId: unknown) => {
      if (typeof postId === "string" && postId.trim()) socket.leave(`team-post:${postId.trim()}`);
    });
    socket.on("team-post:leave", async (postId: unknown) => {
      if (typeof postId !== "string" || !postId.trim()) return;
      const safePostId = postId.trim();
      socket.leave(`team-post:${safePostId}`);
      socket.emit("team-post:unsubscribed", { postId: safePostId });
    });

    if (user.role === "PARTNER") {
      void prisma.partnerProfile
        .findUnique({ where: { userId: user.id }, select: { id: true, courts: { select: { id: true } } } })
        .then((partner) => {
          if (partner) {
            socket.join(`partner:${partner.id}`);
            for (const c of partner.courts) {
              socket.join(`court-ops:${c.id}`);
            }
          }
        })
        .catch((err) => {
          console.warn("[Realtime] Failed to join partner room:", err instanceof Error ? err.message : err);
        });
    } else if (user.role === "RECIPIENT") {
      void prisma.user
        .findUnique({ where: { id: user.id }, select: { managedCourtId: true } })
        .then((staff) => {
          if (staff?.managedCourtId) {
            socket.join(`court-ops:${staff.managedCourtId}`);
            socket.join(`court:${staff.managedCourtId}`);
          }
        })
        .catch((err) => {
          console.warn("[Realtime] Failed to join recipient court room:", err instanceof Error ? err.message : err);
        });
    }
  });

  registerRealtimeServer(io);
  registerWeeklyScheduleCacheInvalidator((courtId, weekStart) => {
    invalidateWeeklyScheduleCache(courtId, weekStart);
  });
  return io;
}
