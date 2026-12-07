-- Ephemeral live customer slot-selection holds so receptionists see slots customers are actively choosing.
CREATE TABLE IF NOT EXISTS slot_selection_holds (
  id               VARCHAR(36) PRIMARY KEY,
  session_id       VARCHAR(64) NOT NULL,
  user_id          VARCHAR(20) REFERENCES users(id) ON DELETE SET NULL,
  customer_name    VARCHAR(120),
  court_id         VARCHAR(20) NOT NULL REFERENCES courts(id) ON DELETE CASCADE,
  court_surface_id VARCHAR(20) REFERENCES court_surfaces(id) ON DELETE CASCADE,
  booking_date     DATE NOT NULL,
  start_time       TIME NOT NULL,
  end_time         TIME NOT NULL,
  expires_at       TIMESTAMPTZ NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_slot_holds_court_date_expires
  ON slot_selection_holds (court_id, booking_date, expires_at);

CREATE INDEX IF NOT EXISTS idx_slot_holds_session_court
  ON slot_selection_holds (session_id, court_id);
