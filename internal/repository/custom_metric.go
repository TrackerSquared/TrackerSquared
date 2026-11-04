package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"log/slog"
	"time"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

type CustomMetricRepository struct {
	db DBTX
}

func NewCustomMetricRepository(db *sql.DB) *CustomMetricRepository {
	return &CustomMetricRepository{
		db: db,
	}
}

func (r *CustomMetricRepository) GetByKey(ctx context.Context, key string, trackerID int64) (*domain.CustomMetric, error) {
	query := `
		SELECT tracker_id, metric_key, value, type, updated_at
		FROM tracker_custom_metrics
		WHERE metric_key = ? AND tracker_id = ?
	`

	metric := &domain.CustomMetric{}
	db := conn(ctx, r.db)
	err := db.QueryRowContext(ctx, query, key, trackerID).Scan(
		&metric.TrackerID,
		&metric.Key,
		&metric.Value,
		&metric.Type,
		&metric.UpdatedAt,
	)

	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	return metric, nil
}

func (r *CustomMetricRepository) GetByTracker(ctx context.Context, trackerID int64) ([]*domain.CustomMetric, error) {
	query := `
		SELECT tracker_id, metric_key, value, type, updated_at
		FROM tracker_custom_metrics
		WHERE tracker_id = ?
	`

	db := conn(ctx, r.db)
	rows, err := db.QueryContext(ctx, query, trackerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var metrics []*domain.CustomMetric
	for rows.Next() {
		metric := &domain.CustomMetric{}
		err := rows.Scan(
			&metric.TrackerID,
			&metric.Key,
			&metric.Value,
			&metric.Type,
			&metric.UpdatedAt,
		)
		if err != nil {
			return nil, err
		}
		metrics = append(metrics, metric)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return metrics, nil
}

func (r *CustomMetricRepository) Get(ctx context.Context) (map[int64][]*domain.CustomMetric, error) {
	query := `
		SELECT tracker_id, metric_key, value, type, updated_at
		FROM tracker_custom_metrics
	`
	db := conn(ctx, r.db)
	rows, err := db.QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	customTrackerMetrics := make(map[int64][]*domain.CustomMetric)
	for rows.Next() {
		metric := &domain.CustomMetric{}
		err := rows.Scan(
			&metric.TrackerID,
			&metric.Key,
			&metric.Value,
			&metric.Type,
			&metric.UpdatedAt,
		)
		if err != nil {
			return nil, err
		}
		customTrackerMetrics[metric.TrackerID] = append(customTrackerMetrics[metric.TrackerID], metric)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return customTrackerMetrics, nil
}

func (r *CustomMetricRepository) Upsert(ctx context.Context, metric *domain.CustomMetric) (*domain.CustomMetric, error) {
	query := `
	INSERT INTO tracker_custom_metrics(tracker_id, metric_key, value, type, updated_at)
	VALUES (?, ?, ?, ?, ?)
	ON CONFLICT (tracker_id, metric_key) DO UPDATE SET
		value = excluded.value,
		type = excluded.type,
		updated_at = excluded.updated_at;
	`

	now := time.Now().UTC()
	db := conn(ctx, r.db)
	_, err := db.ExecContext(ctx, query,
		metric.TrackerID,
		metric.Key,
		metric.Value,
		metric.Type,
		now.Format(time.DateTime),
	)
	if err != nil {
		if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
				slog.Error("primary key conflict when creating custom metric", "error", domain.ErrConflict, "sqlite_error", err)
				return nil, fmt.Errorf("%w: %w", domain.ErrConflict, err)
			}
		}
		slog.Error("error when creating custom metric", "sqlite_error", err)
		return nil, fmt.Errorf("failed to save item %v: %w", metric, err)
	}

	return metric, nil
}

func (r *CustomMetricRepository) Delete(ctx context.Context, trackerID int64, key string) error {
	query := `DELETE FROM tracker_custom_metrics WHERE metric_key = ? AND tracker_id = ?`
	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query, key, trackerID)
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
