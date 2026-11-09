package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

type SessionsRepository struct {
	db *sql.DB
}

func NewSessionsRepository(db *sql.DB) *SessionsRepository {
	return &SessionsRepository{
		db: db,
	}
}

func (r *SessionsRepository) Create(ctx context.Context, session domain.Session) error {
	query := `
	INSERT INTO sessions(token_hash, user_id, expires_at, created_at)
	VALUES (?, ?, ?, ?)
	`

	db := conn(ctx, r.db)
	_, err := db.ExecContext(ctx, query,
		session.TokenHash,
		session.UserID,
		session.ExpiresAt,
		session.CreatedAt,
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
		return fmt.Errorf("failed to save session %v: %w", session, err)
	}
	return nil
}

func (r *SessionsRepository) RefreshToken(ctx context.Context, hash string, expiryTime time.Time) error {
	query := `
	UPDATE sessions
	SET expires_at = ?
	WHERE token_hash = ?
	`

	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		expiryTime,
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

func (r *SessionsRepository) Get(ctx context.Context, hash string) (domain.Session, error) {
	query := `
	SELECT token_hash, user_id, expires_at, created_at
	FROM sessions
	WHERE token_hash = ?
	`

	db := conn(ctx, r.db)
	row := db.QueryRowContext(ctx, query, hash)

	session := domain.Session{}
	err := row.Scan(
		&session.TokenHash,
		&session.UserID,
		&session.ExpiresAt,
		&session.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return domain.Session{}, domain.ErrNotFound
		}
		return domain.Session{}, err
	}

	return session, nil
}

func (r *SessionsRepository) Delete(ctx context.Context, hash string) error {
	query := `DELETE FROM sessions WHERE token_hash = ?`

	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query, hash)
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

func (r *SessionsRepository) DeleteForUser(ctx context.Context, userID int64) error {
	query := `DELETE FROM sessions WHERE user_id = ?`

	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query, userID)
	if err != nil {
		return err
	}

	_, err = result.RowsAffected()
	if err != nil {
		return err
	}

	return nil
}

func (r *SessionsRepository) DeleteExpired(ctx context.Context) error {
	query := `DELETE FROM sessions WHERE expires_at < ?`

	db := conn(ctx, r.db)
	_, err := db.ExecContext(ctx, query, time.Now().UTC())
	if err != nil {
		return err
	}

	return nil
}
