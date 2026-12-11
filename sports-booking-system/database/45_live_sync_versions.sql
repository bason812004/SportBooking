-- Lightweight domain version stamps for cross-instance realtime synchronization
-- (enables live Admin -> User / Partner / Public updates on Vercel Serverless without page reload).

CREATE TABLE IF NOT EXISTS live_sync_versions (
  domain VARCHAR(64) PRIMARY KEY,
  version BIGINT NOT NULL DEFAULT 1,
  last_entity_id VARCHAR(100),
  last_action VARCHAR(80),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
