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

type JobsRepository struct {
	db *sql.DB
}

func NewJobsRepository(db *sql.DB) *JobsRepository {
	return &JobsRepository{
		db: db,
	}
}

func (r *JobsRepository) GetJobs(ctx context.Context) ([]*domain.Job, error) {
	return r.GetJobsByCategory(ctx, "")
}

func (r *JobsRepository) GetJobsByCategory(ctx context.Context, category domain.Category) ([]*domain.Job, error) {
	query := `
		SELECT id, category, payload, last_run, next_run, cooldown_seconds
		FROM scheduled_jobs
	`
	args := []any{}
	if category != "" {
		query += " WHERE category = ?"
		args = append(args, category)
	}

	rows, err := conn(ctx, r.db).QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	jobs := []*domain.Job{}
	for rows.Next() {
		job := &domain.Job{}
		err = rows.Scan(
			&job.ID,
			&job.Category,
			&job.Payload,
			&job.LastRun,
			&job.NextRun,
			&job.CooldownSeconds,
		)
		if err != nil {
			return nil, err
		}
		jobs = append(jobs, job)
	}
	if err = rows.Err(); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	return jobs, nil
}

func (r *JobsRepository) Create(ctx context.Context, job *domain.Job) error {
	query := `
	INSERT OR IGNORE INTO scheduled_jobs(category, payload, last_run, next_run, cooldown_seconds)
	VALUES (?, ?, ?, ?, ?)
	`

	_, err := conn(ctx, r.db).ExecContext(ctx, query,
		job.Category,
		job.Payload,
		job.LastRun.UTC().Format(time.RFC3339),
		job.NextRun.UTC().Format(time.RFC3339),
		job.CooldownSeconds,
	)
	if err != nil {
		if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
				return fmt.Errorf("%w: %w", domain.ErrConflict, err)
			}
		}
		return fmt.Errorf("failed to save item %v: %w", job, err)
	}

	return nil
}

func (r *JobsRepository) Delete(ctx context.Context, id int64) error {
	query := `DELETE FROM scheduled_jobs WHERE id = ?`

	_, err := conn(ctx, r.db).ExecContext(ctx, query, id)
	if err != nil {
		return err
	}

	return nil
}

func (r *JobsRepository) DeleteByCategory(ctx context.Context, category domain.Category) error {
	query := `
		DELETE
		FROM scheduled_jobs
		WHERE category = ?
	`
	_, err := conn(ctx, r.db).ExecContext(ctx, query, category)
	if err != nil {
		return err
	}

	return nil
}

func (r *JobsRepository) UpdateRunTimes(ctx context.Context, id int64, lastRun time.Time, nextRun time.Time) error {
	query := `
	UPDATE scheduled_jobs SET last_run = ?, next_run = ? WHERE id = ?
	`

	_, err := conn(ctx, r.db).ExecContext(ctx, query,
		lastRun.UTC().Format(time.RFC3339),
		nextRun.UTC().Format(time.RFC3339),
		id,
	)
	if err != nil {
		return err
	}
	return nil
}

func (r *JobsRepository) UpdateNextRun(ctx context.Context, id int64, nextRun time.Time) error {
	query := `
	UPDATE scheduled_jobs SET next_run = ? WHERE id = ?
	`

	result, err := conn(ctx, r.db).ExecContext(ctx, query,
		nextRun.UTC().Format(time.RFC3339),
		id,
	)
	if err != nil {
		return err
	}

	rowsAffected, err := result.RowsAffected()
	if err != nil {
		return err
	}

	if rowsAffected == 0 {
		return fmt.Errorf("job not found: %w", domain.ErrNotFound)
	}

	return nil
}

func (r *JobsRepository) Update(ctx context.Context, job *domain.Job) error {
	query := `
	UPDATE scheduled_jobs SET category = ?, payload = ?, last_run = ?, next_run = ?, cooldown_seconds = ? 
	WHERE id = ?
	`

	_, err := conn(ctx, r.db).ExecContext(ctx, query,
		job.Category,
		job.Payload,
		job.LastRun.UTC().Format(time.DateTime),
		job.NextRun.UTC().Format(time.DateTime),
		job.CooldownSeconds,
		job.ID,
	)
	if err != nil {
		return err
	}
	return nil
}
