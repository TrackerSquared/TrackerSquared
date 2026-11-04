DROP INDEX IF EXISTS idx_trackers_abbr;

ALTER TABLE trackers
DROP COLUMN abbr;

ALTER TABLE trackers
ADD COLUMN platform TEXT NOT NULL DEFAULT 'custom' CHECK (platform IN ('unit3d', 'gazelle', 'custom'));
