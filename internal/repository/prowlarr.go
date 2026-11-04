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

type ProwlarrRepository struct {
	db         *sql.DB
	transactor domain.Transactor
}

func NewProwlarrRepository(
	db *sql.DB,
	transactor domain.Transactor,
) *ProwlarrRepository {
	return &ProwlarrRepository{
		db:         db,
		transactor: transactor,
	}
}

func (r *ProwlarrRepository) GetByTrackerID(ctx context.Context, trackerID int64) (*domain.TrackerProwlarrIds, error) {
	query := `
		SELECT prowlarr_id
		FROM prowlarr_indexers
		WHERE tracker_id = ?
	`

	rows, err := r.db.QueryContext(ctx, query, trackerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var prowlarrIDs []int64
	for rows.Next() {
		id := new(int64(0))
		err := rows.Scan(&id)
		if err != nil {
			return nil, err
		}
		prowlarrIDs = append(prowlarrIDs, *id)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return &domain.TrackerProwlarrIds{TrackerID: trackerID, ProwlarrIDs: prowlarrIDs}, nil
}

func (r *ProwlarrRepository) Get(ctx context.Context) (map[int64]*domain.TrackerProwlarrIds, error) {
	query := `
		SELECT tracker_id, prowlarr_id
		FROM prowlarr_indexers
	`

	rows, err := r.db.QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	ids := make(map[int64]*domain.TrackerProwlarrIds)
	for rows.Next() {
		trackerID := int64(0)
		prowlarrID := int64(0)
		err = rows.Scan(&trackerID, &prowlarrID)
		if err != nil {
			return nil, err
		}
		slog.Info("tp", "tracker_id", trackerID, "prowlarr_id", prowlarrID)
		trackersIDs, exists := ids[trackerID]
		if !exists {
			ids[trackerID] = &domain.TrackerProwlarrIds{TrackerID: trackerID, ProwlarrIDs: []int64{prowlarrID}}
		} else {
			trackersIDs.ProwlarrIDs = append(trackersIDs.ProwlarrIDs, prowlarrID)
		}
	}
	if err = rows.Err(); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	return ids, nil
}

func (r *ProwlarrRepository) Create(ctx context.Context, prowlarrIDs *domain.TrackerProwlarrIds) error {
	query := `
	INSERT INTO prowlarr_indexers(tracker_id, prowlarr_id)
	VALUES (?, ?)
	`

	err := r.transactor.WithinTx(ctx, func(ctx context.Context) error {
		db := conn(ctx, r.db)
		for _, pID := range prowlarrIDs.ProwlarrIDs {
			_, err := db.ExecContext(ctx, query,
				prowlarrIDs.TrackerID,
				pID,
			)
			if err != nil {
				if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
					if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
						slog.Error("primary key conflict when creating prowlarr id", "error", domain.ErrConflict, "sqlite_error", err)
						return fmt.Errorf("%w: %w", domain.ErrConflict, err)
					}
				}
				slog.Error("error when creating prowlarr id", "sqlite_error", err)
				return fmt.Errorf("failed to save item %v: %w", prowlarrIDs, err)
			}

		}
		return nil
	})

	return err
}

func (r *ProwlarrRepository) Delete(ctx context.Context, trackerID int64) error {
	query := `DELETE FROM prowlarr_indexers WHERE tracker_id = ?`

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
