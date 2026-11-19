package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"log/slog"
	"time"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

type NotificationRepository struct {
	db *sql.DB
}

func NewNotificationRepository(db *sql.DB) *NotificationRepository {
	return &NotificationRepository{db: db}
}

func (r *NotificationRepository) GetNotification(ctx context.Context, id int64) (*domain.Notification, error) {
	query := `
		SELECT id, tracker_slug, type, title, message, actions, is_read, created_at, duplication_key
		FROM notifications
		WHERE id = ?
	`
	notification := &domain.Notification{}
	var actions string
	err := conn(ctx, r.db).QueryRowContext(ctx, query, id).Scan(
		&notification.ID,
		&notification.TrackerSlug,
		&notification.Type,
		&notification.Title,
		&notification.Message,
		&actions,
		&notification.IsRead,
		&notification.CreatedAt,
		&notification.DuplicationKey,
	)

	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	err = json.Unmarshal([]byte(actions), &notification.Actions)
	if err != nil {
		return nil, err
	}

	return notification, nil

}

func (r *NotificationRepository) GetAll(ctx context.Context) ([]*domain.Notification, error) {
	query := `
		SELECT id, tracker_slug, type, title, message, actions, is_read, created_at, duplication_key
		FROM notifications
		ORDER BY created_at DESC
	`

	rows, err := conn(ctx, r.db).QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	notifications := []*domain.Notification{}
	for rows.Next() {
		notification := &domain.Notification{}
		var actions string
		err := rows.Scan(
			&notification.ID,
			&notification.TrackerSlug,
			&notification.Type,
			&notification.Title,
			&notification.Message,
			&actions,
			&notification.IsRead,
			&notification.CreatedAt,
			&notification.DuplicationKey,
		)
		if err != nil {
			return nil, err
		}
		err = json.Unmarshal([]byte(actions), &notification.Actions)
		if err != nil {
			return nil, err
		}

		notifications = append(notifications, notification)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return notifications, nil
}

func (r *NotificationRepository) GetUnread(ctx context.Context) ([]*domain.Notification, error) {
	query := `
		SELECT id, tracker_slug, type, title, message, actions, is_read, created_at, duplication_key
		FROM notifications
		WHERE is_read = 0
		ORDER BY created_at DESC
	`

	rows, err := conn(ctx, r.db).QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	notifications := []*domain.Notification{}
	for rows.Next() {
		notification := &domain.Notification{}
		var actions string
		err := rows.Scan(
			&notification.ID,
			&notification.TrackerSlug,
			&notification.Type,
			&notification.Title,
			&notification.Message,
			&actions,
			&notification.IsRead,
			&notification.CreatedAt,
			&notification.DuplicationKey,
		)
		if err != nil {
			return nil, err
		}
		err = json.Unmarshal([]byte(actions), &notification.Actions)
		if err != nil {
			return nil, err
		}

		notifications = append(notifications, notification)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return notifications, nil
}

func (r *NotificationRepository) Create(ctx context.Context, notification *domain.Notification) error {
	query := `
	INSERT INTO notifications(tracker_slug, type, title, message, actions, is_read, created_at, duplication_key)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?)
	`
	now := time.Now().UTC()
	actions, err := json.Marshal(notification.Actions)
	if err != nil {
		return err
	}
	result, err := conn(ctx, r.db).ExecContext(ctx, query,
		notification.TrackerSlug,
		notification.Type,
		notification.Title,
		notification.Message,
		actions,
		notification.IsRead,
		now.Format(time.DateTime),
		notification.DuplicationKey,
	)
	if err != nil {
		if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_UNIQUE {
				slog.Debug("skipping notification, dedup", "duplication_key", notification.DuplicationKey)
				return domain.ErrNotificationDuplication
			}
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
				return fmt.Errorf("%w: %w", domain.ErrConflict, err)
			}
		}
		return fmt.Errorf("failed to save item %v: %w", notification.ID, err)
	}

	id, err := result.LastInsertId()
	if err != nil {
		return err
	}

	notification.ID = id
	notification.CreatedAt = now

	return nil
}

func (r *NotificationRepository) SetIsRead(ctx context.Context, notificationID int64, isRead bool) error {
	query := `
	UPDATE notifications
	SET is_read = ?
	WHERE id = ?
	`
	result, err := conn(ctx, r.db).ExecContext(ctx, query,
		isRead,
		notificationID,
	)
	if err != nil {
		return err
	}

	rowsAffected, err := result.RowsAffected()
	if err != nil {
		return err
	}

	if rowsAffected == 0 {
		return domain.ErrNotFound
	}

	return nil
}

func (r *NotificationRepository) Delete(ctx context.Context, id int64) error {
	query := `DELETE FROM notifications WHERE id = ?`

	result, err := conn(ctx, r.db).ExecContext(ctx, query, id)
	if err != nil {
		return err
	}

	rowsAffected, err := result.RowsAffected()
	if err != nil {
		return err
	}

	if rowsAffected == 0 {
		return domain.ErrNotFound
	}

	return nil
}
