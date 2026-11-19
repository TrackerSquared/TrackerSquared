package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"log/slog"
	"time"
)

var (
	allUGFields = `
		id,
		tracker_slug,
		from_group,
		to_group,
		event_type,
		timestamp
	`
)

func scanUGRow(row rowScanner, event *domain.GroupEvent) error {
	return row.Scan(
		&event.ID,
		&event.TrackerSlug,
		&event.FromGroup,
		&event.ToGroup,
		&event.EventType,
		&event.Timestamp,
	)
}

type UserGroupRepository struct {
	db DBTX
}

func NewUserGroupRepository(db *sql.DB) *UserGroupRepository {
	return &UserGroupRepository{db: db}
}

func (r *UserGroupRepository) Get(ctx context.Context, id int64) (*domain.GroupEvent, error) {
	query := fmt.Sprintf(`
	SELECT %v
	FROM user_group_events
	WHERE id = ?
	`, allUGFields)

	event := &domain.GroupEvent{}
	db := conn(ctx, r.db)
	err := scanUGRow(db.QueryRowContext(ctx, query, id), event)

	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	return event, nil
}

func (r *UserGroupRepository) GetTrackerLatest(ctx context.Context, trackerSlug string) (*domain.GroupEvent, error) {
	query := fmt.Sprintf(`
	SELECT %v
	FROM user_group_events
	WHERE tracker_slug = ?
	ORDER BY timestamp DESC
	LIMIT 1
	`, allUGFields)

	event := &domain.GroupEvent{}
	db := conn(ctx, r.db)
	err := scanUGRow(db.QueryRowContext(ctx, query, trackerSlug), event)

	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	return event, nil
}

func (r *UserGroupRepository) ListTrackerEvents(ctx context.Context, trackerSlug string) ([]*domain.GroupEvent, error) {
	query := fmt.Sprintf(`
		SELECT %v
		FROM user_group_events
		WHERE tracker_slug = ?
		ORDER BY timestamp DESC
		`, allUGFields)

	db := conn(ctx, r.db)
	rows, err := db.QueryContext(ctx, query, trackerSlug)
	if err != nil {
		slog.Error("failed to query db for group event", "error", err, "trackerSlug", trackerSlug)
		return nil, err
	}
	defer rows.Close()
	events := []*domain.GroupEvent{}
	for rows.Next() {
		event := &domain.GroupEvent{}
		err := scanUGRow(rows, event)
		if err != nil {
			return nil, err
		}
		events = append(events, event)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return events, nil
}

func (r *UserGroupRepository) List(ctx context.Context, from *time.Time, to *time.Time) ([]*domain.GroupEvent, error) {
	query := fmt.Sprintf(`
		SELECT %v
		FROM user_group_events
		WHERE 1=1
		`, allUGFields)

	args := []any{}
	if from != nil && !from.IsZero() {
		query += " AND timestamp >= ?"
		args = append(args, from.UTC().Format(time.DateTime))
	}

	if to != nil && !to.IsZero() {
		query += " AND timestamp <= ?"
		args = append(args, to.UTC().Format(time.DateTime))
	}

	query += " ORDER BY timestamp DESC"

	db := conn(ctx, r.db)
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		slog.Error("failed to query db for group event", "error", err)
		return nil, err
	}
	defer rows.Close()
	events := []*domain.GroupEvent{}
	for rows.Next() {
		event := &domain.GroupEvent{}
		err := scanUGRow(rows, event)
		if err != nil {
			return nil, err
		}
		events = append(events, event)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return events, nil
}

func (r *UserGroupRepository) Create(ctx context.Context, event *domain.GroupEvent) error {
	query := `
	INSERT INTO user_group_events(tracker_slug, from_group, to_group, event_type, timestamp)
	VALUES (?, ?, ?, ?, ?)
	`
	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		event.TrackerSlug,
		event.FromGroup,
		event.ToGroup,
		event.EventType,
		event.Timestamp.UTC().Format(time.DateTime),
	)
	if err != nil {
		return fmt.Errorf("failed to save event for tracker %v: %w", event.TrackerSlug, err)
	}

	id, err := result.LastInsertId()
	if err != nil {
		return err
	}
	event.ID = id

	return nil
}

func (r *UserGroupRepository) Delete(ctx context.Context, id int64) error {
	query := `DELETE FROM user_group_events WHERE id = ?`

	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query, id)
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

func (r *UserGroupRepository) Update(ctx context.Context, event *domain.GroupEvent) error {
	query := `
	UPDATE user_group_events
	SET from_group = ?, to_group = ?, event_type = ?, timestamp = ?
	WHERE id = ?
	`

	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		event.FromGroup,
		event.ToGroup,
		event.EventType,
		event.Timestamp.UTC().Format(time.DateTime),
		event.ID,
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
