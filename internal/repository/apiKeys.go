package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

type APIKeysRepository struct {
	db *sql.DB
}

func NewAPIKeysRepository(db *sql.DB) *APIKeysRepository {
	return &APIKeysRepository{
		db: db,
	}
}

func (r *APIKeysRepository) Create(ctx context.Context, key domain.APIKey) (int64, error) {
	query := `
	INSERT INTO api_keys(name, key_hash, prefix, scope, tracker_slug, device, created_at, last_used_at)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?)
	`

	now := time.Now().UTC()
	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		key.Name,
		key.Hash,
		key.Prefix,
		key.Scopes.String(),
		key.TrackerSlug,
		key.Device,
		now,
		nil,
	)
	if err != nil {
		if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_FOREIGNKEY {
				return 0, fmt.Errorf("%w: %w", domain.ErrTrackerNotFound, err)
			}
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_UNIQUE {
				return 0, fmt.Errorf("%w: %w", domain.ErrConstraintConflict, err)
			}
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
				return 0, fmt.Errorf("%w: %w", domain.ErrConflict, err)
			}
		}
		return 0, fmt.Errorf("failed to save api key %v: %w", key.Prefix, err)
	}

	id, err := result.LastInsertId()
	if err != nil {
		return 0, err
	}

	return id, nil
}

func (r *APIKeysRepository) UpdateUsed(ctx context.Context, hash string) error {
	query := `
	UPDATE api_keys
	SET last_used_at = ?, used_count = used_count + 1
	WHERE key_hash = ?
	`

	now := time.Now().UTC()
	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		now,
		hash,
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

func (r *APIKeysRepository) List(ctx context.Context) ([]domain.APIKey, error) {
	query := `
	SELECT id, name, key_hash, prefix, scope, tracker_slug, device, created_at, last_used_at, used_count
	FROM api_keys
	`

	db := conn(ctx, r.db)
	rows, err := db.QueryContext(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	keys := []domain.APIKey{}
	for rows.Next() {
		key := domain.APIKey{}
		var scopes string
		err := rows.Scan(
			&key.ID,
			&key.Name,
			&key.Hash,
			&key.Prefix,
			&scopes,
			&key.TrackerSlug,
			&key.Device,
			&key.CreatedAt,
			&key.LastUsed,
			&key.UsedCount,
		)
		if err != nil {
			return nil, err
		}
		key.Scopes, err = domain.NewKeyScopes(strings.Split(scopes, ","))
		if err != nil {
			return nil, err
		}
		keys = append(keys, key)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return keys, nil
}

func (r *APIKeysRepository) GetFromHash(ctx context.Context, hash string) (domain.APIKey, error) {
	query := `
	SELECT id, name, key_hash, prefix, scope, tracker_slug, device, created_at, last_used_at, used_count
	FROM api_keys
	WHERE key_hash = ?
	`

	db := conn(ctx, r.db)
	row := db.QueryRowContext(ctx, query, hash)

	key := domain.APIKey{}
	var scopes string
	err := row.Scan(
		&key.ID,
		&key.Name,
		&key.Hash,
		&key.Prefix,
		&scopes,
		&key.TrackerSlug,
		&key.Device,
		&key.CreatedAt,
		&key.LastUsed,
		&key.UsedCount,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return domain.APIKey{}, domain.ErrNotFound
		}
		return domain.APIKey{}, err
	}
	key.Scopes, err = domain.NewKeyScopes(strings.Split(scopes, ","))
	if err != nil {
		return domain.APIKey{}, err
	}

	return key, nil
}

func (r *APIKeysRepository) DeleteKey(ctx context.Context, id int64) error {
	query := `
	DELETE FROM api_keys
	WHERE id = ?
	`

	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query, id)
	if err != nil {
		return err
	}

	c, err := result.RowsAffected()
	if err != nil {
		return err
	}

	if c == 0 {
		return domain.ErrNotFound
	}

	return nil
}
