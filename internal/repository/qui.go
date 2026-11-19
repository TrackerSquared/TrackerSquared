package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"log/slog"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

type QuiRepository struct {
	db *sql.DB
}

func NewQuiRepository(db *sql.DB) *QuiRepository {
	return &QuiRepository{
		db: db,
	}
}

func (r *QuiRepository) GetByTrackerID(ctx context.Context, trackerID int64) (*domain.QuiTracker, error) {
	query := `
		SELECT tracker_id, tracker_urls, sync_metrics
		FROM qui_trackers
		WHERE tracker_id = ?
	`

	var urlsRaw, syncMetricsRaw string

	var quiTracker domain.QuiTracker
	err := r.db.QueryRowContext(ctx, query, trackerID).Scan(
		&quiTracker.TrackerSlug,
		&urlsRaw,
		&syncMetricsRaw,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, domain.ErrNotFound
	} else if err != nil {
		return nil, err
	}

	err = json.Unmarshal([]byte(urlsRaw), &quiTracker.TrackerUrls)
	if err != nil {
		return nil, err
	}
	err = json.Unmarshal([]byte(syncMetricsRaw), &quiTracker.SyncMetrics)
	if err != nil {
		return nil, err
	}

	return &quiTracker, nil
}

func (r *QuiRepository) Create(ctx context.Context, quiTracker domain.QuiTracker) error {
	query := `
	INSERT INTO qui_trackers(tracker_id, tracker_urls, sync_metrics)
	VALUES (?, ?, ?)
	`

	urls, err := json.Marshal(quiTracker.TrackerUrls)
	if err != nil {
		return err
	}
	metrics, err := json.Marshal(quiTracker.SyncMetrics)
	if err != nil {
		return err
	}

	_, err = r.db.ExecContext(ctx, query,
		quiTracker.TrackerSlug,
		urls,
		metrics,
	)
	if err != nil {
		if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
				slog.Error("primary key conflict when creating qui tracker", "error", domain.ErrConflict, "sqlite_error", err)
				return fmt.Errorf("%w: %w", domain.ErrConflict, err)
			}
		}
		slog.Error("error when creating qui tracker", "sqlite_error", err)
		return fmt.Errorf("failed to save item %v: %w", quiTracker, err)
	}

	return nil
}

func (r *QuiRepository) Update(ctx context.Context, quiTracker domain.QuiTracker) error {
	query := `
		UPDATE qui_trackers
		SET tracker_urls = ?, sync_metrics = ?
		WHERE tracker_id = ?
	`

	urls, err := json.Marshal(quiTracker.TrackerUrls)
	if err != nil {
		return err
	}
	metrics, err := json.Marshal(quiTracker.SyncMetrics)
	if err != nil {
		return err
	}

	result, err := r.db.ExecContext(ctx, query,
		urls,
		metrics,
		quiTracker.TrackerSlug,
	)

	if err != nil {
		slog.Error("failed to execute update on qui tracker", "qui tracker", quiTracker, "error", err)
		return err
	}

	rowsAffected, err := result.RowsAffected()
	if err != nil {
		return err
	}

	if rowsAffected == 0 {
		slog.Debug("no rows affected when updating qui tracker", "qui tracker", quiTracker)
		return domain.ErrNotFound
	}

	return nil
}

func (r *QuiRepository) Delete(ctx context.Context, trackerID int64) error {
	query := `DELETE FROM qui_trackers WHERE tracker_id = ?`

	result, err := r.db.ExecContext(ctx, query, trackerID)
	if err != nil {
		return err
	}
	rowsChanged, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if rowsChanged == 0 {
		return domain.ErrNotFound
	}

	return nil
}
