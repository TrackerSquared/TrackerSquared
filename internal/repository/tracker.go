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

func (r *TrackerRepository) GetBySlug(ctx context.Context, slug string) (*domain.Tracker, error) {
	query := `
	SELECT 
	t.slug, t.name, t.url, t.join_date, t.is_active, t.last_sync, t.created_at,
	t.join_method, t.joined_from, t.join_note,
	uge.id, uge.tracker_slug, uge.from_group, uge.to_group, uge.event_type, uge.timestamp
	FROM trackers t
	LEFT JOIN (
		SELECT id, tracker_slug, from_group, to_group, event_type, timestamp,
		ROW_NUMBER() OVER (PARTITION BY tracker_slug ORDER BY timestamp DESC) AS rn
		FROM user_group_events
	) uge ON uge.tracker_slug = t.slug AND uge.rn = 1
	WHERE t.slug = ?
	`
	var joinDate, lastSync sql.NullTime
	tracker := &domain.Tracker{}
	groupEvent := domain.NullableGroupEvent{}
	db := conn(ctx, r.db)
	err := db.QueryRowContext(ctx, query, slug).Scan(
		&tracker.Slug,
		&tracker.Name,
		&tracker.URL,
		&joinDate,
		&tracker.IsActive,
		&lastSync,
		&tracker.CreatedAt,
		&tracker.Join.Method,
		&tracker.Join.From,
		&tracker.Join.Note,
		&groupEvent.ID,
		&groupEvent.TrackerSlug,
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

func (r *TrackerRepository) Create(ctx context.Context, tracker *domain.Tracker) error {
	query := `
	INSERT INTO trackers(slug, name, url, join_date, is_active, last_sync, join_method, joined_from, join_note, created_at, updated_at)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`
	now := time.Now().UTC().Truncate(time.Second)
	tracker.CreatedAt = now
	db := conn(ctx, r.db)
	_, err := db.ExecContext(ctx, query,
		tracker.Slug,
		tracker.Name,
		tracker.URL,
		nullTime(tracker.JoinDate),
		tracker.IsActive,
		nullTime(&tracker.LastSync),
		tracker.Join.Method,
		tracker.Join.From,
		tracker.Join.Note,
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
		return fmt.Errorf("failed to save item %v: %w", tracker.Slug, err)
	}

	return nil
}

func (r *TrackerRepository) Update(ctx context.Context, tracker *domain.Tracker) error {
	query := `
	UPDATE trackers
	SET name = ?, url = ?, join_date = ?, is_active = ?, last_sync = ?, join_method = ?, joined_from = ?, join_note = ?, updated_at = ?
	WHERE slug = ?
	`

	now := time.Now().UTC()
	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		tracker.Name,
		tracker.URL,
		nullTime(tracker.JoinDate),
		tracker.IsActive,
		nullTime(&tracker.LastSync),
		tracker.Join.Method,
		tracker.Join.From,
		tracker.Join.Note,
		now.UTC().Format(time.DateTime),
		tracker.Slug,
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
	t.slug, t.name, t.url, t.join_date, t.is_active, t.last_sync, t.created_at,
	t.join_method, t.joined_from, t.join_note,
	uge.id, uge.tracker_slug, uge.from_group, uge.to_group, uge.event_type, uge.timestamp
	FROM trackers t
	LEFT JOIN (
		SELECT id, tracker_slug, from_group, to_group, event_type, timestamp,
		ROW_NUMBER() OVER (PARTITION BY tracker_slug ORDER BY timestamp DESC) AS rn
		FROM user_group_events
	) uge ON uge.tracker_slug = t.slug AND uge.rn = 1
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
			&tracker.Slug,
			&tracker.Name,
			&tracker.URL,
			&joinDate,
			&tracker.IsActive,
			&lastSync,
			&tracker.CreatedAt,
			&tracker.Join.Method,
			&tracker.Join.From,
			&tracker.Join.Note,
			&groupEvent.ID,
			&groupEvent.TrackerSlug,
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

func (r *TrackerRepository) ListBySlugs(ctx context.Context, slugs []string) ([]*domain.Tracker, error) {
	if len(slugs) == 0 {
		return r.List(ctx)
	}
	args := make([]any, len(slugs))
	for i, slug := range slugs {
		args[i] = slug
	}
	placeholders := strings.TrimSuffix(strings.Repeat("?,", len(slugs)), ",")
	query := fmt.Sprintf(`
	SELECT 
	t.slug, t.name, t.url, t.join_date, t.is_active, t.last_sync, t.created_at,
	t.join_method, t.joined_from, t.join_note,
	uge.id, uge.tracker_slug, uge.from_group, uge.to_group, uge.event_type, uge.timestamp
	FROM trackers t
	LEFT JOIN (
		SELECT id, tracker_slug, from_group, to_group, event_type, timestamp,
		ROW_NUMBER() OVER (PARTITION BY tracker_slug ORDER BY timestamp DESC) AS rn
		FROM user_group_events
	) uge ON uge.tracker_slug = t.slug AND uge.rn = 1
	WHERE t.slug IN (%s)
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
			&tracker.Slug,
			&tracker.Name,
			&tracker.URL,
			&joinDate,
			&tracker.IsActive,
			&lastSync,
			&tracker.CreatedAt,
			&tracker.Join.Method,
			&tracker.Join.From,
			&tracker.Join.Note,
			&groupEvent.ID,
			&groupEvent.TrackerSlug,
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

	if len(slugs) > len(trackers) {
		return nil, domain.ErrNotFound
	}

	return trackers, nil
}

func (r *TrackerRepository) Delete(ctx context.Context, slug string) error {
	query := `DELETE FROM trackers WHERE slug = ?`

	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query, slug)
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

func (r *TrackerRepository) UpdateLastSync(ctx context.Context, slug string, lastSync time.Time) error {
	query := `
	UPDATE trackers
	SET last_sync = ?, updated_at = ?
	WHERE slug = ?
	`

	now := time.Now().UTC()
	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		nullTime(&lastSync),
		now.UTC().Format(time.DateTime),
		slug,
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
