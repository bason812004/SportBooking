import { realtimeEvents } from "../realtime/realtime.events.js";
import { realtimeService } from "../realtime/realtime.service.js";
import { liveSyncRepository } from "./liveSync.repository.js";
import type { LiveSyncDomain, LiveSyncSnapshot } from "./liveSync.types.js";

export const liveSyncService = {
  /**
   * Increments the persisted version stamp for each affected domain and broadcasts a Socket.IO
   * event for long-running servers. Never throws so a sync-table hiccup cannot break business writes.
   */
  async bump(domains: LiveSyncDomain[], meta?: { entityId?: string | null; action?: string | null }) {
    try {
      const updated = await liveSyncRepository.bump(domains, meta);
      const versions: Record<string, number> = {};
      for (const row of updated) versions[row.domain] = row.version;
      realtimeService.toPublic(realtimeEvents.syncUpdated, {
        domains,
        versions,
        entityId: meta?.entityId ?? null,
        action: meta?.action ?? null
      });
    } catch {
      // Non-critical: never block or fail the primary admin/partner write.
    }
  },

  async snapshot(userId?: string): Promise<LiveSyncSnapshot> {
    const [rows, userState] = await Promise.all([
      liveSyncRepository.getAll().catch(() => []),
      userId ? liveSyncRepository.getUserRealtimeState(userId).catch(() => null) : Promise.resolve(null)
    ]);

    const versions: Record<string, number> = {};
    const meta: LiveSyncSnapshot["meta"] = {};
    for (const row of rows) {
      versions[row.domain] = row.version;
      meta[row.domain] = {
        lastEntityId: row.lastEntityId,
        lastAction: row.lastAction,
        updatedAt: row.updatedAt
      };
    }

    return {
      serverTime: new Date().toISOString(),
      versions,
      meta,
      userState
    };
  }
};
