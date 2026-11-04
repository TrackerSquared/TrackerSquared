ALTER TABLE data_points DROP COLUMN channel;
ALTER TABLE data_points DROP COLUMN provider;
ALTER TABLE data_points ADD COLUMN source TEXT NOT NULL DEFAULT "api";
