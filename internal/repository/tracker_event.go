package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"time"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

var (
	allTrackerEventFields = `
		id,
		tracker_slug,
		kind,
		state,
		starts_at,
		ends_at,
		ends_at_estimated,
		created_at,
		updated_at
	`
)

func scanTrackerEventRow(row rowScanner, event *domain.TrackerEvent) error {
	return row.Scan(
		&event.ID,
		&event.TrackerSlug,
		&event.Kind,
		&event.State,
		&event.StartsAt,
		&event.EndsAt,
		&event.EndsAtEstimated,
		&event.CreatedAt,
		&event.UpdatedAt,
	)
}

func trackerEventsConstraintError(err error) error {
	if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
		if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_FOREIGNKEY {
			return fmt.Errorf("%w: %w", domain.ErrTrackerNotFound, err)
		}
		if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_UNIQUE {
			return fmt.Errorf("%w: %w", domain.ErrConstraintConflict, err)
		}
	}
	return nil
}

type TrackerEventRepository struct {
	db DBTX
}

func NewTrackerEventRepository(db *sql.DB) *TrackerEventRepository {
	return &TrackerEventRepository{db: db}
}

func (r *TrackerEventRepository) queryOne(ctx context.Context, query string, args ...any) (*domain.TrackerEvent, error) {
	event := &domain.TrackerEvent{}
	db := conn(ctx, r.db)
	err := scanTrackerEventRow(db.QueryRowContext(ctx, query, args...), event)

	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	return event, nil
}

func (r *TrackerEventRepository) queryMany(ctx context.Context, query string, args ...any) ([]*domain.TrackerEvent, error) {
	db := conn(ctx, r.db)
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	events := []*domain.TrackerEvent{}
	for rows.Next() {
		event := &domain.TrackerEvent{}
		err := scanTrackerEventRow(rows, event)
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

func (r *TrackerEventRepository) Get(ctx context.Context, id int64) (*domain.TrackerEvent, error) {
	query := fmt.Sprintf(`
	SELECT %v
	FROM tracker_events
	WHERE id = ?
	`, allTrackerEventFields)

	return r.queryOne(ctx, query, id)
}

func (r *TrackerEventRepository) GetActive(ctx context.Context, trackerSlug string, kind domain.TrackerEventKind) (*domain.TrackerEvent, error) {
	query := fmt.Sprintf(`
	SELECT %v
	FROM tracker_events
	WHERE tracker_slug = ? AND kind = ? AND state = ?
	`, allTrackerEventFields)

	return r.queryOne(ctx, query, trackerSlug, kind, domain.ActiveEventState)
}

func (r *TrackerEventRepository) GetLatestEnded(ctx context.Context, trackerSlug string, kind domain.TrackerEventKind) (*domain.TrackerEvent, error) {
	query := fmt.Sprintf(`
	SELECT %v
	FROM tracker_events
	WHERE tracker_slug = ? AND kind = ? AND state = ?
	ORDER BY ends_at DESC
	LIMIT 1
	`, allTrackerEventFields)

	return r.queryOne(ctx, query, trackerSlug, kind, domain.EndedEventState)
}

func (r *TrackerEventRepository) List(ctx context.Context, from *time.Time, to *time.Time) ([]*domain.TrackerEvent, error) {
	query := fmt.Sprintf(`
		SELECT %v
		FROM tracker_events
		WHERE 1=1
		`, allTrackerEventFields)

	args := []any{}
	if from != nil && !from.IsZero() {
		query += " AND ends_at >= ?"
		args = append(args, from.UTC().Format(time.DateTime))
	}

	if to != nil && !to.IsZero() {
		query += " AND starts_at <= ?"
		args = append(args, to.UTC().Format(time.DateTime))
	}

	query += " ORDER BY starts_at DESC"

	return r.queryMany(ctx, query, args...)
}

func (r *TrackerEventRepository) ListByTracker(ctx context.Context, trackerSlug string, from *time.Time, to *time.Time) ([]*domain.TrackerEvent, error) {
	query := fmt.Sprintf(`
		SELECT %v
		FROM tracker_events
		WHERE tracker_slug = ?
		`, allTrackerEventFields)

	args := []any{trackerSlug}
	if from != nil && !from.IsZero() {
		query += " AND ends_at >= ?"
		args = append(args, from.UTC().Format(time.DateTime))
	}

	if to != nil && !to.IsZero() {
		query += " AND starts_at <= ?"
		args = append(args, to.UTC().Format(time.DateTime))
	}

	query += " ORDER BY starts_at DESC"

	return r.queryMany(ctx, query, args...)
}

func (r *TrackerEventRepository) ListByState(ctx context.Context, state domain.TrackerEventState) ([]*domain.TrackerEvent, error) {
	query := fmt.Sprintf(`
		SELECT %v
		FROM tracker_events
		WHERE state = ?
		ORDER BY ends_at ASC
		`, allTrackerEventFields)

	return r.queryMany(ctx, query, state)
}

func (r *TrackerEventRepository) ListMergeable(ctx context.Context, trackerSlug string, kind domain.TrackerEventKind, from time.Time, to time.Time) ([]*domain.TrackerEvent, error) {
	query := fmt.Sprintf(`
		SELECT %v
		FROM tracker_events
		WHERE tracker_slug = ? AND kind = ? AND state IN (?, ?)
		AND starts_at <= ? AND ends_at >= ?
		ORDER BY starts_at ASC
		`, allTrackerEventFields)

	return r.queryMany(ctx, query,
		trackerSlug,
		kind,
		domain.ScheduledEventState,
		domain.ActiveEventState,
		to.UTC().Format(time.DateTime),
		from.UTC().Format(time.DateTime),
	)
}

func (r *TrackerEventRepository) ListDueToStart(ctx context.Context, now time.Time) ([]*domain.TrackerEvent, error) {
	query := fmt.Sprintf(`
		SELECT %v
		FROM tracker_events
		WHERE state = ? AND starts_at <= ? AND ends_at > ?
		ORDER BY starts_at ASC
		`, allTrackerEventFields)

	n := now.UTC().Format(time.DateTime)
	return r.queryMany(ctx, query, domain.ScheduledEventState, n, n)
}

func (r *TrackerEventRepository) ListDueToEnd(ctx context.Context, now time.Time) ([]*domain.TrackerEvent, error) {
	query := fmt.Sprintf(`
		SELECT %v
		FROM tracker_events
		WHERE state IN (?, ?) AND ends_at <= ?
		ORDER BY ends_at ASC
		`, allTrackerEventFields)

	return r.queryMany(ctx, query,
		domain.ScheduledEventState,
		domain.ActiveEventState,
		now.UTC().Format(time.DateTime),
	)
}

func (r *TrackerEventRepository) Create(ctx context.Context, event *domain.TrackerEvent) error {
	query := `
	INSERT INTO tracker_events(tracker_slug, kind, state, starts_at, ends_at, ends_at_estimated, created_at, updated_at)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?)
	`
	now := time.Now().UTC()
	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		event.TrackerSlug,
		event.Kind,
		event.State,
		event.StartsAt.UTC().Format(time.DateTime),
		event.EndsAt.UTC().Format(time.DateTime),
		event.EndsAtEstimated,
		now.Format(time.DateTime),
		now.Format(time.DateTime),
	)
	if err != nil {
		if cErr := trackerEventsConstraintError(err); cErr != nil {
			return cErr
		}
		return fmt.Errorf("failed to save event for tracker %v: %w", event.TrackerSlug, err)
	}

	id, err := result.LastInsertId()
	if err != nil {
		return err
	}
	event.ID = id
	event.CreatedAt = now
	event.UpdatedAt = now

	return nil
}

func (r *TrackerEventRepository) Update(ctx context.Context, event *domain.TrackerEvent) error {
	query := `
	UPDATE tracker_events
	SET kind = ?, starts_at = ?, ends_at = ?, ends_at_estimated = ?, updated_at = ?
	WHERE id = ?
	`

	now := time.Now().UTC()
	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		event.Kind,
		event.StartsAt.UTC().Format(time.DateTime),
		event.EndsAt.UTC().Format(time.DateTime),
		event.EndsAtEstimated,
		now.Format(time.DateTime),
		event.ID,
	)
	if err != nil {
		if cErr := trackerEventsConstraintError(err); cErr != nil {
			return cErr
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
	event.UpdatedAt = now

	return nil
}

func (r *TrackerEventRepository) UpdateState(ctx context.Context, id int64, from domain.TrackerEventState, to domain.TrackerEventState) (bool, error) {
	query := `
	UPDATE tracker_events
	SET state = ?, updated_at = ?
	WHERE id = ? AND state = ?
	`

	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		to,
		time.Now().UTC().Format(time.DateTime),
		id,
		from,
	)
	if err != nil {
		if cErr := trackerEventsConstraintError(err); cErr != nil {
			return false, cErr
		}
		return false, err
	}

	rowsAffected, err := result.RowsAffected()
	if err != nil {
		return false, err
	}

	return rowsAffected == 1, nil
}

func (r *TrackerEventRepository) Delete(ctx context.Context, id int64) error {
	query := `DELETE FROM tracker_events WHERE id = ?`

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
