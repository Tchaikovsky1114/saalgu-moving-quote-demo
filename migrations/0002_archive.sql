ALTER TABLE applications ADD COLUMN owner_hash TEXT;
CREATE INDEX IF NOT EXISTS applications_by_owner ON applications(owner_hash,saved_at DESC,id DESC);
