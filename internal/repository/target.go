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

type TargetRepository struct {
	db *sql.DB
}

func NewTargetRepository(db *sql.DB) *TargetRepository {
	return &TargetRepository{db: db}
}

func (r *TargetRepository) GetTarget(ctx context.Context, id int64) (*domain.Target, error) {
	query := `
		SELECT id, tracker_slug, target_type, target_ref, operator, target_value, is_completed, achieved_at, created_at
		FROM targets
		WHERE id = ?
	`
	target := &domain.Target{}
	err := conn(ctx, r.db).QueryRowContext(ctx, query, id).Scan(
		&target.ID,
		&target.TrackerSlug,
		&target.TargetType,
		&target.TargetRef,
		&target.Operator,
		&target.TargetValue,
		&target.IsCompleted,
		&target.AchievedAt,
		&target.CreatedAt,
	)

	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	return target, nil

}

func (r *TargetRepository) List(ctx context.Context) ([]*domain.Target, error) {
	query := `
		SELECT id, tracker_slug, target_type, target_ref, operator, target_value, is_completed, achieved_at, created_at
		FROM targets
	`

	rows, err := conn(ctx, r.db).QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var targets []*domain.Target
	for rows.Next() {
		target := &domain.Target{}
		err := rows.Scan(
			&target.ID,
			&target.TrackerSlug,
			&target.TargetType,
			&target.TargetRef,
			&target.Operator,
			&target.TargetValue,
			&target.IsCompleted,
			&target.AchievedAt,
			&target.CreatedAt,
		)
		if err != nil {
			return nil, err
		}
		targets = append(targets, target)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return targets, nil
}

func (r *TargetRepository) ListByTracker(ctx context.Context, trackerSlug string) ([]*domain.Target, error) {
	query := `
		SELECT id, tracker_slug, target_type, target_ref, operator, target_value, is_completed, achieved_at, created_at
		FROM targets
		WHERE tracker_slug = ?
	`

	rows, err := conn(ctx, r.db).QueryContext(ctx, query, trackerSlug)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var targets []*domain.Target
	for rows.Next() {
		target := &domain.Target{}
		err := rows.Scan(
			&target.ID,
			&target.TrackerSlug,
			&target.TargetType,
			&target.TargetRef,
			&target.Operator,
			&target.TargetValue,
			&target.IsCompleted,
			&target.AchievedAt,
			&target.CreatedAt,
		)
		if err != nil {
			return nil, err
		}
		targets = append(targets, target)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return targets, nil
}

func (r *TargetRepository) Create(ctx context.Context, target *domain.Target) error {
	query := `
	INSERT INTO targets(tracker_slug, target_type, target_ref, operator, target_value, is_completed, achieved_at, created_at)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?)
	`
	now := time.Now().UTC()
	result, err := conn(ctx, r.db).ExecContext(ctx, query,
		target.TrackerSlug,
		target.TargetType,
		target.TargetRef,
		target.Operator,
		target.TargetValue,
		false,
		nil,
		now.Format(time.DateTime),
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
		return fmt.Errorf("failed to save item %v: %w", target.ID, err)
	}

	id, err := result.LastInsertId()
	if err != nil {
		return err
	}

	target.ID = id
	target.IsCompleted = false
	target.AchievedAt = nil
	target.CreatedAt = now

	return nil
}

func (r *TargetRepository) Update(ctx context.Context, target *domain.Target) error {
	query := `
	UPDATE targets
	SET target_type = ?, target_ref = ?, operator = ?, target_value = ?
	WHERE id = ?
	`

	result, err := conn(ctx, r.db).ExecContext(ctx, query,
		target.TargetType,
		target.TargetRef,
		target.Operator,
		target.TargetValue,
		target.ID,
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

func (r *TargetRepository) SetTargetCompletion(ctx context.Context, target *domain.Target, isCompleted bool) error {
	query := `
	UPDATE targets
	SET is_completed = ?, achieved_at = ?
	WHERE id = ?
	`
	if target == nil {
		return domain.ErrBadRequest
	}

	var timeCompleted *string
	if isCompleted {
		now := time.Now().UTC()
		timeCompleted = new(now.Format(time.DateTime))
		target.AchievedAt = &now
	} else {
		target.AchievedAt = nil
	}

	result, err := conn(ctx, r.db).ExecContext(ctx, query,
		isCompleted,
		timeCompleted,
		target.ID,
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

func (r *TargetRepository) Delete(ctx context.Context, id int64) error {
	query := `DELETE FROM targets WHERE id = ?`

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
