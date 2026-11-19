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

func (r *SourcesRepository) ListByTracker(ctx context.Context, trackerSlug string) ([]*domain.Source, error) {
	query := `
	SELECT tracker_slug, source, frequency
	FROM tracker_sources 
	WHERE tracker_slug = ?
	`
	rows, err := conn(ctx, r.db).QueryContext(ctx, query, trackerSlug)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	trackerSources := []*domain.Source{}
	for rows.Next() {
		var trackerSlug string
		source := domain.Source{Status: domain.SourceNew}
		err := rows.Scan(
			&trackerSlug,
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

func (r *SourcesRepository) List(ctx context.Context) (map[string][]*domain.Source, error) {
	query := `
	SELECT tracker_slug, source, frequency 
	FROM tracker_sources 
	`
	rows, err := conn(ctx, r.db).QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	trackerSources := make(map[string][]*domain.Source)
	for rows.Next() {
		var trackerSlug string
		source := domain.Source{Status: domain.SourceNew}
		err := rows.Scan(
			&trackerSlug,
			&source.Source,
			&source.Frequency,
		)
		if err != nil {
			return nil, err
		}
		trackerSources[trackerSlug] = append(trackerSources[trackerSlug], &source)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return trackerSources, nil
}

func (r *SourcesRepository) EnableSource(ctx context.Context, trackerSlug string, source domain.DataSource, frequency int64) error {
	query := `
	INSERT INTO tracker_sources(tracker_slug, source, frequency)
	VALUES (?, ?, ?)
	`

	_, err := conn(ctx, r.db).ExecContext(ctx, query,
		trackerSlug,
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

func (r *SourcesRepository) Update(ctx context.Context, trackerSlug string, source domain.DataSource, frequency int64) error {
	query := `
		UPDATE tracker_sources
		SET frequency = ?
		WHERE tracker_slug = ? AND source = ?
	`

	result, err := conn(ctx, r.db).ExecContext(ctx, query,
		frequency,
		trackerSlug,
		source,
	)

	if err != nil {
		slog.Error("failed to update source", "trackerSlug", trackerSlug, "source", source, "error", err)
		return err
	}

	if num, err := result.RowsAffected(); err != nil || num == 0 {
		return domain.ErrNotFound
	}

	return nil
}

func (r *SourcesRepository) DisableSource(ctx context.Context, trackerSlug string, source domain.DataSource) error {
	query := `DELETE FROM tracker_sources WHERE tracker_slug = ? AND source = ?`

	_, err := conn(ctx, r.db).ExecContext(ctx, query, trackerSlug, source)
	if err != nil {
		return err
	}

	return nil
}
