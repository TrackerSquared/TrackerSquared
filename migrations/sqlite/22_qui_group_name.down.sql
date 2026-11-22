DELETE FROM qui_trackers;

ALTER TABLE qui_trackers
ADD COLUMN tracker_urls TEXT NOT NULL;

ALTER TABLE qui_trackers
DROP COLUMN group_name TEXT NOT NULL;
