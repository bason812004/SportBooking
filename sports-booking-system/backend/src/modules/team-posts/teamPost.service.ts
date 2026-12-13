import { ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors/AppError.js";
import { liveSyncService } from "../live-sync/liveSync.service.js";
import { realtimeEvents } from "../realtime/realtime.events.js";
import { realtimeService } from "../realtime/realtime.service.js";
import { broadcastSupabaseTeamPost } from "../realtime/supabaseBroadcast.js";
import { recordAdminAction } from "../admin/admin.audit.js";
import { notificationService } from "../notifications/notification.service.js";
import { teamPostRepository, type TeamPostInput } from "./teamPost.repository.js";

type BodyInput = Omit<TeamPostInput, "userId">;

function normalizeInput(userId: string, body: BodyInput): TeamPostInput {
  return {
    ...body,
    userId,
    courtId: body.courtId || null,
    playingDate: body.playingDate || null,
    extraServices: body.extraServices || null,
    note: body.note || null,
    zaloGroupLink: body.zaloGroupLink || null,
    zaloQrImage: body.zaloQrImage || null
  };
}

const ALLOWED_REACTIONS = new Set(["like", "love", "laugh", "wow", "sad", "clap", "fire"]);

function ensurePostCreator(post: { createdBy?: { id?: string | null } } | undefined | null, userId: string) {
  if (post?.createdBy?.id && post.createdBy.id === userId) return "OWNER";
  return null;
}

export const teamPostService = {
  list() {
    return teamPostRepository.list();
  },

  listMine(userId: string) {
    return teamPostRepository.listMine(userId);
  },

  listJoined(userId: string) {
    return teamPostRepository.listJoined(userId);
  },

  async detail(id: string) {
    const [post] = await teamPostRepository.findById(id);
    if (!post) throw new NotFoundError("Khong tim thay bai dang tim dong doi");
    return post;
  },

  async create(userId: string, body: BodyInput) {
    const [post] = await teamPostRepository.create(normalizeInput(userId, body));
    if (!post) throw new NotFoundError("Khong the tao bai dang tim dong doi");
    await liveSyncService.bump(["team-posts"], { entityId: post.id, action: "TEAM_POST_CREATED" });
    return post;
  },

  async update(id: string, userId: string, body: BodyInput) {
    const [post] = await teamPostRepository.update(id, normalizeInput(userId, body));
    if (!post) throw new ForbiddenError("Ban chi co the sua bai dang cua minh");
    await liveSyncService.bump(["team-posts"], { entityId: id, action: "TEAM_POST_UPDATED" });
    return post;
  },

  /**
   * The owner deletes their own post. Team posts go live without review, so an admin can also remove
   * any post that breaks the rules; the owner is told and the removal is audited.
   */
  async delete(id: string, user: { id: string; role: string }) {
    if (user.role === "ADMIN") {
      const removed = await teamPostRepository.transaction(async (tx) => {
        const row = await teamPostRepository.deleteAny(id, tx);
        if (row) await recordAdminAction(user.id, "TEAM_POST_REMOVED", "TEAM_POST", id, { title: row.title, ownerId: row.userId }, tx);
        return row;
      });
      if (!removed) throw new NotFoundError("Khong tim thay bai dang tim dong doi");
      if (removed.userId !== user.id) {
        await notificationService
          .create({
            userId: removed.userId,
            title: "Bài tìm đồng đội đã bị gỡ",
            content: `Bài "${removed.title}" đã bị quản trị viên gỡ vì không phù hợp với quy định cộng đồng.`,
            type: "TEAM_POST_REMOVED",
            metadata: { postId: id }
          })
          .catch((error) => console.error("[TeamPostModeration] Owner notification failed:", error));
      }
    } else {
      const count = await teamPostRepository.delete(id, user.id);
      if (!count) throw new ForbiddenError("Ban chi co the xoa bai dang cua minh");
    }
    realtimeService.toTeamPost(id, realtimeEvents.teamPostMemberRemoved, { postId: id, disbanded: true });
    realtimeService.closeTeamPostRoom?.(id);
    void broadcastSupabaseTeamPost(id, "disbanded");
    await liveSyncService.bump(user.role === "ADMIN" ? ["team-posts", "notifications"] : ["team-posts"], { entityId: id, action: "TEAM_POST_DELETED" });
    return { deleted: true };
  },

  async join(id: string, userId: string) {
    const [post] = await teamPostRepository.join(id, userId);
    if (!post) throw new NotFoundError("Bai dang da day hoac khong con mo");
    realtimeService.toTeamPost(id, realtimeEvents.teamPostMemberJoined, post);
    void broadcastSupabaseTeamPost(id, "member-joined");
    await liveSyncService.bump(["team-posts"], { entityId: id, action: "TEAM_POST_JOINED" });
    return post;
  },

  async membership(id: string, userId: string) {
    await this.detail(id);
    return { isMember: await teamPostRepository.isMember(id, userId) };
  },

  async members(id: string, userId: string) {
    const isMember = await teamPostRepository.isMember(id, userId);
    if (!isMember) throw new ForbiddenError("Ban can tham gia nhom de xem danh sach thanh vien");
    return teamPostRepository.listMembers(id);
  },

  async messages(id: string, userId: string) {
    const isMember = await teamPostRepository.isMember(id, userId);
    if (!isMember) throw new ForbiddenError("Ban can tham gia nhom de xem tin nhan");
    return teamPostRepository.listMessages(id);
  },

  async createMessage(
    id: string,
    userId: string,
    payload: {
      content?: string;
      messageType?: string;
      attachmentUrl?: string;
      attachmentName?: string;
      attachmentSize?: number;
      thumbnailUrl?: string;
      mimeType?: string;
    }
  ) {
    const isMember = await teamPostRepository.isMember(id, userId);
    if (!isMember) throw new ForbiddenError("Ban can tham gia nhom de nhan tin");

    const message = await teamPostRepository.createMessage(id, userId, {
      content: payload.content?.trim() || null,
      messageType: payload.messageType ?? "TEXT",
      attachmentUrl: payload.attachmentUrl || null,
      attachmentName: payload.attachmentName || null,
      attachmentSize: payload.attachmentSize ?? null,
      thumbnailUrl: payload.thumbnailUrl || null,
      mimeType: payload.mimeType || null
    });
    if (!message) throw new NotFoundError("Khong the gui tin nhan");
    realtimeService.toTeamPost(id, realtimeEvents.teamPostMessageNew, { ...message, reactions: [] });
    void broadcastSupabaseTeamPost(id, "message");
    await liveSyncService.bump(["team-posts"], { entityId: id, action: "TEAM_POST_MESSAGE" });
    return message;
  },

  async reactToMessage(postId: string, userId: string, messageId: string, reaction: string) {
    if (!ALLOWED_REACTIONS.has(reaction)) throw new ValidationError("Reaction khong hop le");
    const isMember = await teamPostRepository.isMember(postId, userId);
    if (!isMember) throw new ForbiddenError("Ban can tham gia nhom de reaction");
    const belongs = await teamPostRepository.messageBelongsToPost(messageId, postId);
    if (!belongs) throw new NotFoundError("Khong tim thay tin nhan");

    const row = await teamPostRepository.upsertReaction(messageId, userId, reaction);
    realtimeService.toTeamPost(postId, realtimeEvents.teamPostReactionNew, {
      postId,
      messageId,
      userId,
      reaction: row.reaction,
      createdAt: row.createdAt
    });
    void broadcastSupabaseTeamPost(postId, "reaction");
    await liveSyncService.bump(["team-posts"], { entityId: postId, action: "TEAM_POST_REACTION" });
    return row;
  },

  async removeReaction(postId: string, userId: string, messageId: string) {
    const isMember = await teamPostRepository.isMember(postId, userId);
    if (!isMember) throw new ForbiddenError("Ban can tham gia nhom de xoa reaction");
    const belongs = await teamPostRepository.messageBelongsToPost(messageId, postId);
    if (!belongs) throw new NotFoundError("Khong tim thay tin nhan");
    await teamPostRepository.removeReaction(messageId, userId);
    realtimeService.toTeamPost(postId, realtimeEvents.teamPostReactionRemoved, {
      postId,
      messageId,
      userId
    });
    void broadcastSupabaseTeamPost(postId, "reaction-removed");
    await liveSyncService.bump(["team-posts"], { entityId: postId, action: "TEAM_POST_REACTION_REMOVED" });
    return { removed: true };
  },

  async leaveGroup(postId: string, userId: string) {
    const [post] = await teamPostRepository.findById(postId);
    if (!post) throw new NotFoundError("Khong tim thay bai dang");
    const activeMembership = await teamPostRepository.getMember(postId, userId);
    const isOwner = activeMembership?.role === "OWNER" || (!activeMembership && ensurePostCreator(post, userId) === "OWNER");
    if (isOwner) {
      const activeMembers = await teamPostRepository.listMembers(postId);
      const otherMembers = activeMembers.filter((m) => m.userId !== userId);
      if (otherMembers.length === 0) {
        await teamPostRepository.delete(postId, userId);
        realtimeService.toTeamPost(postId, realtimeEvents.teamPostMemberRemoved, { postId, userId, disbanded: true });
        realtimeService.closeTeamPostRoom?.(postId);
        void broadcastSupabaseTeamPost(postId, "disbanded");
        await liveSyncService.bump(["team-posts"], { entityId: postId, action: "TEAM_POST_DISBANDED" });
        return { left: true, deleted: true };
      }
      const nextAdmin = otherMembers[0];
      if (typeof teamPostRepository.transferOwnership === "function") {
        await teamPostRepository.transferOwnership(postId, nextAdmin.userId);
      } else {
        await teamPostRepository.updateMemberRole(postId, nextAdmin.userId, "OWNER");
      }
    }
    await teamPostRepository.leaveGroup(postId, userId);
    realtimeService.leaveTeamPost?.(userId, postId);
    realtimeService.toTeamPost(postId, realtimeEvents.teamPostMemberLeft, { postId, userId });
    void broadcastSupabaseTeamPost(postId, "member-left");
    await liveSyncService.bump(["team-posts"], { entityId: postId, action: "TEAM_POST_MEMBER_LEFT" });
    return { left: true };
  },

  async removeMember(postId: string, requesterId: string, targetUserId: string) {
    const [post] = await teamPostRepository.findById(postId);
    if (!post) throw new NotFoundError("Khong tim thay bai dang");
    const requester = await teamPostRepository.getMember(postId, requesterId);
    const requesterRole = requester?.role ?? (ensurePostCreator(post, requesterId) === "OWNER" ? "OWNER" : undefined);
    if (requesterRole !== "OWNER" && requesterRole !== "ADMIN") {
      throw new ForbiddenError("Chi admin nhom moi co the xoa thanh vien");
    }
    if (requesterId === targetUserId) {
      throw new ValidationError("Hay dung chuc nang roi nhom thay vi tu xoa");
    }
    const target = await teamPostRepository.getMember(postId, targetUserId);
    if (!target) {
      throw new NotFoundError("Thanh vien khong ton tai trong nhom");
    }
    if (target.role === "OWNER" || ensurePostCreator(post, targetUserId) === "OWNER") {
      throw new ForbiddenError("Khong the xoa chu nhom");
    }
    if (requesterRole === "ADMIN" && target.role === "ADMIN") {
      throw new ForbiddenError("Chi chu nhom moi co the xoa quan tri vien khac");
    }
    await teamPostRepository.removeMember(postId, targetUserId);
    realtimeService.toTeamPost(postId, realtimeEvents.teamPostMemberRemoved, {
      postId,
      userId: targetUserId
    });
    realtimeService.leaveTeamPost?.(targetUserId, postId);
    void broadcastSupabaseTeamPost(postId, "member-removed");
    await liveSyncService.bump(["team-posts"], { entityId: postId, action: "TEAM_POST_MEMBER_REMOVED" });
    return { removed: true };
  },

  async transferAdmin(postId: string, requesterId: string, newAdminUserId: string) {
    const [post] = await teamPostRepository.findById(postId);
    if (!post) throw new NotFoundError("Khong tim thay bai dang");
    const requester = await teamPostRepository.getMember(postId, requesterId);
    const requesterRole = requester?.role ?? (ensurePostCreator(post, requesterId) === "OWNER" ? "OWNER" : undefined);
    if (requesterRole !== "OWNER" && requesterRole !== "ADMIN") {
      throw new ForbiddenError("Chi admin moi co the chuyen quyen");
    }
    const target = await teamPostRepository.getMember(postId, newAdminUserId);
    if (!target) throw new NotFoundError("Thanh vien khong ton tai trong nhom");

    await teamPostRepository.updateMemberRole(postId, newAdminUserId, "ADMIN");
    realtimeService.toTeamPost(postId, realtimeEvents.teamPostAdminTransferred, {
      postId,
      newAdminUserId
    });
    void broadcastSupabaseTeamPost(postId, "admin-transferred");
    await liveSyncService.bump(["team-posts"], { entityId: postId, action: "TEAM_POST_ADMIN_TRANSFERRED" });
    return { transferred: true };
  }
};
