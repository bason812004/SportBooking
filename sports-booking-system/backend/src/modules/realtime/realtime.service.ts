import type { Server } from "socket.io";

let io: Server | null = null;

// Type-only import keeps the realtime module free of hard references to the
// weekly-schedule module so it can stay embeddable in any entry point. The
// actual invalidation function is injected at startup (see below).
type CacheInvalidator = (courtId?: string, weekStart?: string) => void;
let weeklyScheduleInvalidator: CacheInvalidator | null = null;

export function registerWeeklyScheduleCacheInvalidator(fn: CacheInvalidator) {
  weeklyScheduleInvalidator = fn;
}

export function registerRealtimeServer(server: Server) {
  io = server;
}

function emit(room: string, event: string, payload: unknown) {
  io?.to(room).emit(event, payload);
}

export const realtimeService = {
  toUser(userId: string, event: string, payload: unknown) {
    emit(`user:${userId}`, event, payload);
  },
  toUsers(userIds: string[], event: string, payload: unknown) {
    if (!userIds.length) return;
    io?.to(userIds.map((id) => `user:${id}`)).emit(event, payload);
  },
  toPartner(partnerId: string, event: string, payload: unknown) {
    emit(`partner:${partnerId}`, event, payload);
  },
  toAdmin(event: string, payload: unknown) {
    emit("admin", event, payload);
  },
  toCourt(courtId: string, event: string, payload: unknown) {
    emit(`court:${courtId}`, event, payload);
    if (event === "court:availability-updated") {
      // Drop any cached weekly schedule for this court — every other client
      // that re-mounts the calendar will fetch fresh data on next request.
      weeklyScheduleInvalidator?.(courtId);
    }
  },
  /** Authorized court operations room (partner owner, assigned recipient, admin only — never public pages). */
  toCourtOps(courtId: string, event: string, payload: unknown) {
    emit(`court-ops:${courtId}`, event, payload);
    emit("admin", event, payload);
  },
  toBooking(bookingId: string, event: string, payload: unknown) {
    emit(`booking:${bookingId}`, event, payload);
  },
  toTeamPost(postId: string, event: string, payload: unknown) {
    emit(`team-post:${postId}`, event, payload);
  },
  toPublic(event: string, payload: unknown) {
    io?.emit(event, payload);
  },
  /** Drops a user's live connections, e.g. once an admin locks the account; reconnecting is refused then. */
  disconnectUser(userId: string) {
    io?.in(`user:${userId}`).disconnectSockets(true);
  },
  /** Removes a user's sockets from a specific team-post room immediately on kick/leave. */
  leaveTeamPost(userId: string, postId: string) {
    io?.in(`user:${userId}`).socketsLeave(`team-post:${postId}`);
  },
  /** Clears every socket from a deleted/disbanded team-post room. */
  closeTeamPostRoom(postId: string) {
    io?.in(`team-post:${postId}`).socketsLeave(`team-post:${postId}`);
  }
};
