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

type UsersRepository struct {
	db *sql.DB
}

func NewUsersRepository(db *sql.DB) *UsersRepository {
	return &UsersRepository{
		db: db,
	}
}

func (r *UsersRepository) Create(ctx context.Context, username string, passHash string) (int64, error) {
	query := `
	INSERT INTO users(id, username, password_hash, created_at, updated_at)
	VALUES (?, ?, ?, ?, ?)
	`

	now := time.Now().UTC()
	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		1,
		username,
		passHash,
		now,
		now,
	)
	if err != nil {
		if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_UNIQUE {
				return 0, fmt.Errorf("%w: %w", domain.ErrConstraintConflict, err)
			}
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
				return 0, fmt.Errorf("%w: %w", domain.ErrConflict, err)
			}
		}
		return 0, fmt.Errorf("failed to save user %v: %w", username, err)
	}

	id, err := result.LastInsertId()
	if err != nil {
		return 0, err
	}

	return id, nil
}

func (r *UsersRepository) Update(ctx context.Context, id int64, username string, passHash string) error {
	query := `
	UPDATE users
	SET username = ?, password_hash = ?, updated_at = ?
	WHERE id = ?
	`

	now := time.Now().UTC()
	db := conn(ctx, r.db)
	result, err := db.ExecContext(ctx, query,
		username,
		passHash,
		now,
		id,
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

func (r *UsersRepository) Get(ctx context.Context) (domain.User, error) {
	query := `
	SELECT id, username, created_at, updated_at
	FROM users
	`

	db := conn(ctx, r.db)
	rows, err := db.QueryContext(ctx, query)
	if err != nil {
		return domain.User{}, err
	}
	defer rows.Close()

	users := []domain.User{}
	for rows.Next() {
		user := domain.User{}
		err := rows.Scan(
			&user.ID,
			&user.Username,
			&user.CreatedAt,
			&user.UpdatedAt,
		)
		if err != nil {
			return domain.User{}, err
		}
		users = append(users, user)
	}
	if err := rows.Err(); err != nil {
		return domain.User{}, err
	}

	if len(users) == 0 {
		return domain.User{}, fmt.Errorf("no user exists: %w", domain.ErrNotFound)
	}

	if len(users) != 1 {
		return domain.User{}, fmt.Errorf("incorrect user amount: %v", len(users))
	}

	return users[0], nil
}

func (r *UsersRepository) GetPasswordHash(ctx context.Context, username string) (int64, []byte, error) {
	query := `
	SELECT id, password_hash
	FROM users
	WHERE username = ?
	`

	db := conn(ctx, r.db)
	row := db.QueryRowContext(ctx, query, username)

	var passHash string
	var id int64
	err := row.Scan(
		&id,
		&passHash,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return 0, nil, domain.ErrNotFound
		}
		return 0, nil, err
	}

	return id, []byte(passHash), nil
}
