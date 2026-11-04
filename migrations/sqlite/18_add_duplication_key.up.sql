ALTER TABLE notifications
ADD COLUMN duplication_key TEXT;

CREATE UNIQUE INDEX idx_notifications_duplication_key ON notifications (duplication_key);
