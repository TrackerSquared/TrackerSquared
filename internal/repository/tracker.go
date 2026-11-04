package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"strings"
	"time"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

func nullTime(t *time.Time) *string {
	if t == nil || t.IsZero() {
		return nil
	}
	s := t.UTC().Format(time.DateTime)
	return &s
}

type TrackerRepository struct {
	db DBTX
}

func NewTrackerRepository(db *sql.DB) *TrackerRepository {
	return &TrackerRepository{db: db}
}

func (r *TrackerRepository) getTracker(ctx context.Context, query string, args ...any) (*domain.Tracker, error) {
	var joinDate, lastSync sql.NullTime
	tracker := &domain.Tracker{}
	groupEvent := domain.NullableGroupEvent{}
	db := conn(ctx, r.db)
	err := db.QueryRowContext(ctx, query, args...).Scan(
		&tracker.ID,
		&tracker.Name,
		&tracker.URL,
		&tracker.Slug,
		&joinDate,
		&tracker.IsActive,
		&lastSync,
		&groupEvent.ID,
		&groupEvent.TrackerID,
		&groupEvent.FromGroup,
		&groupEvent.ToGroup,
		&groupEvent.EventType,
		&groupEvent.Timestamp,
	)

	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrTrackerNotFound
		}
		return nil, err
	}

	if joinDate.Valid {
		tracker.JoinDate = &joinDate.Time
	}
	if lastSync.Valid {
		tracker.LastSync = lastSync.Time
	}

	tracker.GroupEvent = groupEvent.ToGroupEvent()
	return tracker, nil

}

func (r *TrackerRepository) GetByID(ctx context.Context, id int64) (*domain.Tracker, error) {
	query := `
	SELECT 
	t.id, t.name, t.url, t.slug, t.join_date, t.is_active, t.last_sync,
	uge.id, uge.tracker_id, uge.from_group, uge.to_group, uge.event_type, uge.timestamp
	FROM trackers t
	LEFT JOIN (
		SELECT id, tracker_id, from_group, to_group, event_type, timestamp,
		ROW_NUMBER() OVER (PARTITION BY tracker_id ORDER BY timestamp DESC) AS rn
		FROM user_group_events
	) uge ON uge.tracker_id = t.id AND uge.rn = 1
	WHERE t.id = ?;
	`
	return r.getTracker(ctx, query, id)
}

func (r *TrackerRepository) GetBySlug(ctx context.Context, slug string) (*domain.Tracker, error) {
	query := `
	SELECT 
	t.id, t.name, t.url, t.slug, t.join_date, t.is_active, t.last_sync,
	uge.id, uge.tracker_id, uge.from_group, uge.to_group, uge.event_type, uge.timestamp
	FROM trackers t
	LEFT JOIN (
		SELECT id, tracker_id, from_group, to_group, event_type, timestamp,
		ROW_NUMBER() OVER (PARTITION BY tracker_id ORDER BY timestamp DESC) AS rn
		FROM user_group_events
	) uge ON uge.tracker_id = t.id AND uge.rn = 1
	WHERE t.slug = ?
	`
	return r.getTracker(ctx, query, slug)
}

func (r *TrackerRepository) Create(ctx context.Context, tracker *domain.Tracker) error {
	query := `
	INSERT INTO trackers(name, url, slug, join_date, is_active, last_sync, created_at, updated_at)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?)
	`
	now := time.Now().UTC()
	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		tracker.Name,
		tracker.URL,
		tracker.Slug,
		nullTime(tracker.JoinDate),
		tracker.IsActive,
		nullTime(&tracker.LastSync),
		now.UTC().Format(time.DateTime),
		now.UTC().Format(time.DateTime),
	)
	if err != nil {
		if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_UNIQUE {
				return fmt.Errorf("%w: %w", domain.ErrConstraintConflict, err)
			}
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
				return fmt.Errorf("%w: %w", domain.ErrConflict, err)
			}
		}
		return fmt.Errorf("failed to save item %v: %w", tracker.ID, err)
	}

	id, err := result.LastInsertId()
	if err != nil {
		return err
	}

	tracker.ID = id

	return nil
}

func (r *TrackerRepository) Update(ctx context.Context, tracker *domain.Tracker) error {
	query := `
	UPDATE trackers
	SET name = ?, url = ?, slug = ?, join_date = ?, is_active = ?, last_sync = ?, updated_at = ?
	WHERE id = ?
	`

	now := time.Now().UTC()
	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		tracker.Name,
		tracker.URL,
		tracker.Slug,
		nullTime(tracker.JoinDate),
		tracker.IsActive,
		nullTime(&tracker.LastSync),
		now.UTC().Format(time.DateTime),
		tracker.ID,
	)
	if err != nil {
		if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_UNIQUE {
				return fmt.Errorf("%w: %w", domain.ErrConstraintConflict, err)
			}
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
				return fmt.Errorf("%w: %w", domain.ErrConflict, err)
			}
		}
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

func (r *TrackerRepository) List(ctx context.Context) ([]*domain.Tracker, error) {
	query := `
	SELECT 
	t.id, t.name, t.url, t.slug, t.join_date, t.is_active, t.last_sync,
	uge.id, uge.tracker_id, uge.from_group, uge.to_group, uge.event_type, uge.timestamp
	FROM trackers t
	LEFT JOIN (
		SELECT id, tracker_id, from_group, to_group, event_type, timestamp,
		ROW_NUMBER() OVER (PARTITION BY tracker_id ORDER BY timestamp DESC) AS rn
		FROM user_group_events
	) uge ON uge.tracker_id = t.id AND uge.rn = 1
	`

	db := conn(ctx, r.db)
	rows, err := db.QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	trackers := []*domain.Tracker{}
	for rows.Next() {
		var joinDate, lastSync sql.NullTime
		tracker := &domain.Tracker{}
		groupEvent := domain.NullableGroupEvent{}
		err := rows.Scan(
			&tracker.ID,
			&tracker.Name,
			&tracker.URL,
			&tracker.Slug,
			&joinDate,
			&tracker.IsActive,
			&lastSync,
			&groupEvent.ID,
			&groupEvent.TrackerID,
			&groupEvent.FromGroup,
			&groupEvent.ToGroup,
			&groupEvent.EventType,
			&groupEvent.Timestamp,
		)
		if err != nil {
			return nil, err
		}
		if joinDate.Valid {
			tracker.JoinDate = &joinDate.Time
		}
		if lastSync.Valid {
			tracker.LastSync = lastSync.Time
		}
		tracker.GroupEvent = groupEvent.ToGroupEvent()
		trackers = append(trackers, tracker)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return trackers, nil
}

func (r *TrackerRepository) ListByIDs(ctx context.Context, ids []int64) ([]*domain.Tracker, error) {
	if len(ids) == 0 {
		return r.List(ctx)
	}
	args := make([]any, len(ids))
	for i, id := range ids {
		args[i] = id
	}
	placeholders := strings.TrimSuffix(strings.Repeat("?,", len(ids)), ",")
	query := fmt.Sprintf(`
	SELECT 
	t.id, t.name, t.url, t.slug, t.join_date, t.is_active, t.last_sync,
	uge.id, uge.tracker_id, uge.from_group, uge.to_group, uge.event_type, uge.timestamp
	FROM trackers t
	LEFT JOIN (
		SELECT id, tracker_id, from_group, to_group, event_type, timestamp,
		ROW_NUMBER() OVER (PARTITION BY tracker_id ORDER BY timestamp DESC) AS rn
		FROM user_group_events
	) uge ON uge.tracker_id = t.id AND uge.rn = 1
	WHERE t.id IN (%s)
	`, placeholders)

	db := conn(ctx, r.db)
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var trackers []*domain.Tracker
	for rows.Next() {
		var joinDate, lastSync sql.NullTime
		tracker := &domain.Tracker{}
		groupEvent := domain.NullableGroupEvent{}
		err := rows.Scan(
			&tracker.ID,
			&tracker.Name,
			&tracker.URL,
			&tracker.Slug,
			&joinDate,
			&tracker.IsActive,
			&lastSync,
			&groupEvent.ID,
			&groupEvent.TrackerID,
			&groupEvent.FromGroup,
			&groupEvent.ToGroup,
			&groupEvent.EventType,
			&groupEvent.Timestamp,
		)
		if err != nil {
			return nil, err
		}
		if joinDate.Valid {
			tracker.JoinDate = &joinDate.Time
		}
		if lastSync.Valid {
			tracker.LastSync = lastSync.Time
		}
		tracker.GroupEvent = groupEvent.ToGroupEvent()
		trackers = append(trackers, tracker)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	if len(ids) > len(trackers) {
		return nil, domain.ErrNotFound
	}

	return trackers, nil
}

func (r *TrackerRepository) Delete(ctx context.Context, id int64) error {
	query := `DELETE FROM trackers WHERE id = ?`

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

func (r *TrackerRepository) UpdateLastSync(ctx context.Context, trackerID int64, lastSync time.Time) error {
	query := `
	UPDATE trackers
	SET last_sync = ?, updated_at = ?
	WHERE id = ?
	`

	now := time.Now().UTC()
	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		nullTime(&lastSync),
		now.UTC().Format(time.DateTime),
		trackerID,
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
