import { prisma } from "../../config/db.js";
import type { LiveSyncDomain, LiveSyncUserState, LiveSyncVersionRow } from "./liveSync.types.js";

let tableEnsured = false;

function hasRawQuerySupport() {
  return typeof (prisma as { $queryRaw?: unknown }).$queryRaw === "function" &&
    typeof (prisma as { $executeRaw?: unknown }).$executeRaw === "function";
}

function isMissingTableError(error: unknown) {
  const err = error as { code?: string; meta?: { code?: string }; message?: string };
  return err?.code === "42P01" || err?.meta?.code === "42P01" || /relation "live_sync_versions" does not exist/i.test(err?.message ?? "");
}

export const liveSyncRepository = {
  async ensureTable() {
    if (tableEnsured || !hasRawQuerySupport()) return;
    try {
      await prisma.$executeRaw`
        CREATE TABLE IF NOT EXISTS live_sync_versions (
          domain VARCHAR(64) PRIMARY KEY,
          version BIGINT NOT NULL DEFAULT 1,
          last_entity_id VARCHAR(100),
          last_action VARCHAR(80),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `;
      tableEnsured = true;
    } catch {
      // If mocked or lacking DDL privileges on an already-migrated DB, reads/writes will still work.
    }
  },

  async bump(
    domains: LiveSyncDomain[],
    meta?: { entityId?: string | null; action?: string | null }
  ): Promise<LiveSyncVersionRow[]> {
    const unique = Array.from(new Set(domains));
    if (!unique.length || !hasRawQuerySupport()) return [];

    const entityId = meta?.entityId ?? null;
    const action = meta?.action ?? null;
    const results: LiveSyncVersionRow[] = [];

    const runUpsert = (domain: LiveSyncDomain) =>
      prisma.$queryRaw<
        Array<{ domain: string; version: string | bigint | number; last_entity_id: string | null; last_action: string | null; updated_at: Date }>
      >`
        INSERT INTO live_sync_versions (domain, version, last_entity_id, last_action, updated_at)
        VALUES (${domain}, 1, ${entityId}, ${action}, now())
        ON CONFLICT (domain) DO UPDATE
        SET version = live_sync_versions.version + 1,
            last_entity_id = EXCLUDED.last_entity_id,
            last_action = EXCLUDED.last_action,
            updated_at = now()
        RETURNING domain, version::text AS version, last_entity_id, last_action, updated_at
      `;

    for (const domain of unique) {
      let rows;
      try {
        rows = await runUpsert(domain);
      } catch (error) {
        if (!isMissingTableError(error)) throw error;
        await this.ensureTable();
        rows = await runUpsert(domain);
      }
      if (rows?.[0]) {
        results.push({
          domain: rows[0].domain,
          version: Number(rows[0].version),
          lastEntityId: rows[0].last_entity_id,
          lastAction: rows[0].last_action,
          updatedAt: rows[0].updated_at instanceof Date ? rows[0].updated_at.toISOString() : String(rows[0].updated_at)
        });
      }
    }
    return results;
  },

  async getAll(): Promise<LiveSyncVersionRow[]> {
    if (!hasRawQuerySupport()) return [];
    const runSelect = () =>
      prisma.$queryRaw<
        Array<{ domain: string; version: string | bigint | number; last_entity_id: string | null; last_action: string | null; updated_at: Date }>
      >`
        SELECT domain, version::text AS version, last_entity_id, last_action, updated_at
        FROM live_sync_versions
      `;
    let rows;
    try {
      rows = await runSelect();
    } catch (error) {
      if (!isMissingTableError(error)) throw error;
      await this.ensureTable();
      rows = await runSelect();
    }
    return (rows ?? []).map((row) => ({
      domain: row.domain,
      version: Number(row.version),
      lastEntityId: row.last_entity_id,
      lastAction: row.last_action,
      updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at)
    }));
  },

  async getUserRealtimeState(userId: string, tokenIat?: number): Promise<LiveSyncUserState | null> {
    if (!hasRawQuerySupport()) return null;
    const userRows = await prisma.$queryRaw<Array<{ status: string; sessions_revoked_at: Date | null }>>`
      SELECT status::text AS status, sessions_revoked_at FROM users WHERE id = ${userId} LIMIT 1
    `;
    const userRow = userRows[0];
    if (!userRow) return null;

    const locked = userRow.status !== "ACTIVE";
    const revokedAtMs = userRow.sessions_revoked_at ? new Date(userRow.sessions_revoked_at).getTime() : null;
    const tokenIssuedMs = typeof tokenIat === "number" ? tokenIat * 1000 : null;
    const revoked = Boolean(revokedAtMs && (tokenIssuedMs === null || tokenIssuedMs < revokedAtMs));

    // Never expose unread counts or notification contents to locked or revoked tokens.
    if (locked || revoked) {
      return {
        locked,
        revoked,
        unreadCount: 0,
        latestNotification: null
      };
    }

    const [unreadRows, latestRows] = await Promise.all([
      prisma.$queryRaw<Array<{ count: number | bigint | string }>>`
        SELECT count(*)::int AS count FROM notifications WHERE user_id = ${userId} AND is_read = false
      `,
      prisma.$queryRaw<
        Array<{
          id: string;
          title: string;
          content: string;
          type: string;
          metadata_json: Record<string, unknown> | null;
          is_read: boolean;
          created_at: Date;
        }>
      >`
        SELECT id, title, content, type, metadata_json, is_read, created_at
        FROM notifications
        WHERE user_id = ${userId}
        ORDER BY created_at DESC
        LIMIT 1
      `
    ]);

    const latest = latestRows[0];
    return {
      locked: false,
      revoked: false,
      unreadCount: Number(unreadRows[0]?.count ?? 0),
      latestNotification: latest
        ? {
            id: latest.id,
            title: latest.title,
            content: latest.content,
            type: latest.type,
            metadata: latest.metadata_json ?? null,
            isRead: Boolean(latest.is_read),
            createdAt: latest.created_at instanceof Date ? latest.created_at.toISOString() : String(latest.created_at)
          }
        : null
    };
  }
};
