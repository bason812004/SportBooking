-- Non-destructive performance indexes for frequent public court & review joins.
CREATE INDEX IF NOT EXISTS idx_court_images_court_sort
  ON court_images (court_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_court_amenities_court_id
  ON court_amenities (court_id);

CREATE INDEX IF NOT EXISTS idx_court_services_court_status
  ON court_services (court_id, status);

CREATE INDEX IF NOT EXISTS idx_reviews_court_display_status
  ON reviews (court_id, display_status);
