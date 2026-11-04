package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"log/slog"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

type SourcesRepository struct {
	db *sql.DB
}

func NewSourcesRepository(db *sql.DB) *SourcesRepository {
	return &SourcesRepository{
		db: db,
	}
}

func (r *SourcesRepository) ListByTracker(ctx context.Context, trackerID int64) ([]*domain.Source, error) {
	query := `
	SELECT tracker_id, source, frequency
	FROM tracker_sources 
	WHERE tracker_id = ?
	`
	rows, err := r.db.QueryContext(ctx, query, trackerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	trackerSources := []*domain.Source{}
	for rows.Next() {
		var trackerID int64
		source := domain.Source{Status: domain.SourceNew}
		err := rows.Scan(
			&trackerID,
			&source.Source,
			&source.Frequency,
		)
		if err != nil {
			return nil, err
		}
		trackerSources = append(trackerSources, &source)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return trackerSources, nil
}

func (r *SourcesRepository) List(ctx context.Context) (map[int64][]*domain.Source, error) {
	query := `
	SELECT tracker_id, source, frequency 
	FROM tracker_sources 
	`
	rows, err := r.db.QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	trackerSources := make(map[int64][]*domain.Source)
	for rows.Next() {
		var trackerID int64
		source := domain.Source{Status: domain.SourceNew}
		err := rows.Scan(
			&trackerID,
			&source.Source,
			&source.Frequency,
		)
		if err != nil {
			return nil, err
		}
		trackerSources[trackerID] = append(trackerSources[trackerID], &source)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return trackerSources, nil
}

func (r *SourcesRepository) EnableSource(ctx context.Context, trackerID int64, source domain.DataSource, frequency int64) error {
	query := `
	INSERT INTO tracker_sources(tracker_id, source, frequency)
	VALUES (?, ?, ?)
	`

	_, err := r.db.ExecContext(ctx, query,
		trackerID,
		source,
		frequency,
	)
	if err != nil {
		if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
				slog.Error("primary key conflict when enabling trakcer source", "error", domain.ErrConflict, "sqlite_error", err)
				return fmt.Errorf("%w: %w", domain.ErrConflict, err)
			}
		}
		slog.Error("error when enabling tracker source", "sqlite_error", err)
		return fmt.Errorf("failed to save item %v: %w", source, err)
	}

	return nil
}

func (r *SourcesRepository) Update(ctx context.Context, trackerID int64, source domain.DataSource, frequency int64) error {
	query := `
		UPDATE tracker_sources
		SET frequency = ?
		WHERE tracker_id = ? AND source = ?
	`

	result, err := r.db.ExecContext(ctx, query,
		frequency,
		trackerID,
		source,
	)

	if err != nil {
		slog.Error("failed to update source", "trackerID", trackerID, "source", source, "error", err)
		return err
	}

	if num, err := result.RowsAffected(); err != nil || num == 0 {
		return domain.ErrNotFound
	}

	return nil
}

func (r *SourcesRepository) DisableSource(ctx context.Context, trackerID int64, source domain.DataSource) error {
	query := `DELETE FROM tracker_sources WHERE tracker_id = ? AND source = ?`

	_, err := r.db.ExecContext(ctx, query, trackerID, source)
	if err != nil {
		return err
	}

	return nil
}
