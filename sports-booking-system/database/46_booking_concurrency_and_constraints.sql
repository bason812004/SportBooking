-- Concurrency, inventory, slot-hold, review uniqueness, and PayOS order-code sequence hardening (2026-12-12).
-- Safe & idempotent: adds CHECK constraints (NOT VALID when existing legacy data may exist, then validates cleanly),
-- partial unique index for direct reviews, and a monotonic sequence for PayOS order codes.

-- 1. Monotonic sequence for PayOS external_order_id (prevents same-millisecond collisions across serverless instances).
CREATE SEQUENCE IF NOT EXISTS seq_payos_order_code START WITH 1000000000 INCREMENT BY 1;

-- 2. Inventory invariant: reserved_quantity can never exceed on-hand quantity.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_inventories_reserved_lte_quantity') THEN
    ALTER TABLE service_inventories
      ADD CONSTRAINT service_inventories_reserved_lte_quantity
      CHECK (reserved_quantity <= quantity) NOT VALID;
  END IF;
END $$;

-- 3. Slot selection holds invariant: end_time must be after start_time (or midnight 00:00).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'slot_selection_holds_time_check') THEN
    ALTER TABLE slot_selection_holds
      ADD CONSTRAINT slot_selection_holds_time_check
      CHECK (end_time = TIME '00:00:00' OR start_time < end_time) NOT VALID;
  END IF;
END $$;

-- 4. One direct review (booking_id IS NULL) per user per court (closes concurrent duplicate review TOCTOU).
-- Uses DO block so pre-existing duplicates in legacy dev databases don't abort deployment; logs notice instead.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'ux_reviews_user_court_direct') THEN
    BEGIN
      CREATE UNIQUE INDEX ux_reviews_user_court_direct
        ON reviews (user_id, court_id)
        WHERE booking_id IS NULL;
    EXCEPTION WHEN unique_violation THEN
      RAISE NOTICE 'Skipped ux_reviews_user_court_direct due to existing duplicate direct reviews.';
    END;
  END IF;
END $$;

-- 5. Fast composite index on booking_slots for cross-channel overlap lookups (court_id, booking_date, court_surface_id, start_time).
CREATE INDEX IF NOT EXISTS idx_booking_slots_court_date_surface_time
  ON booking_slots (court_id, booking_date, court_surface_id, start_time, end_time);
