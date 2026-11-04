DROP INDEX IF EXISTS idx_automations_trackers_automation_id;

DROP INDEX IF EXISTS idx_targets_tracker_id;

DROP INDEX IF EXISTS idx_notifications_tracker_id;
DROP INDEX IF EXISTS idx_notifications_is_read_created_at;

DROP INDEX IF EXISTS idx_user_group_events_tracker_timestamp;

DROP INDEX IF EXISTS idx_data_points_timestamp;
DROP INDEX IF EXISTS idx_data_points_tracker_channel_timestamp;
