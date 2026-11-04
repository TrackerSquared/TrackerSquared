CREATE INDEX IF NOT EXISTS idx_data_points_tracker_channel_timestamp ON data_points (tracker_id, channel, timestamp);
CREATE INDEX IF NOT EXISTS idx_data_points_timestamp ON data_points (timestamp);

CREATE INDEX IF NOT EXISTS idx_user_group_events_tracker_timestamp ON user_group_events (tracker_id, timestamp);

CREATE INDEX IF NOT EXISTS idx_notifications_is_read_created_at ON notifications (is_read, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_tracker_id ON notifications (tracker_id);

CREATE INDEX IF NOT EXISTS idx_targets_tracker_id ON targets (tracker_id);

CREATE INDEX IF NOT EXISTS idx_automations_trackers_automation_id ON automations_trackers (automation_id);
