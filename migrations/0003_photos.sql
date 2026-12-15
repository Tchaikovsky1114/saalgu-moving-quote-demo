CREATE TABLE IF NOT EXISTS application_photos (
  application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  photo_id TEXT NOT NULL,
  jpeg BLOB NOT NULL CHECK(length(jpeg) BETWEEN 10 AND 210000),
  PRIMARY KEY (application_id, photo_id)
);
CREATE INDEX IF NOT EXISTS archive_order ON applications(saved_at DESC, id DESC);
