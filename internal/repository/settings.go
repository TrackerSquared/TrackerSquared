package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/ciphers"
	"log/slog"
	"time"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

type SettingsRepository struct {
	db        *sql.DB
	encryptor *ciphers.Encryptor
}

func NewSettingsRepository(db *sql.DB, secret []byte) (*SettingsRepository, error) {
	encryptor, err := ciphers.NewEncryptor(secret)
	if err != nil {
		return nil, err
	}
	return &SettingsRepository{
		db: db, encryptor: encryptor,
	}, nil
}

func (r *SettingsRepository) decryptField(field *string) error {
	if *field != "" {
		password, err := r.encryptor.Decrypt(*field)
		if err != nil {
			return err
		}
		*field = password
	}
	return nil
}

func (r *SettingsRepository) GetByKey(ctx context.Context, key string) (*domain.Setting, error) {
	query := `
		SELECT key, category, value, is_encrypted
		FROM app_settings
		WHERE key = ?
	`

	setting := &domain.Setting{}
	err := conn(ctx, r.db).QueryRowContext(ctx, query, key).Scan(
		&setting.Key,
		&setting.Category,
		&setting.Value,
		&setting.ShouldEncrypt,
	)

	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrNotFound
		}
		return nil, err
	}

	if setting.ShouldEncrypt {
		err := r.decryptField(&setting.Value)
		if err != nil {
			return nil, err
		}

	}

	return setting, nil
}

func (r *SettingsRepository) GetByCategory(ctx context.Context, category string) ([]*domain.Setting, error) {
	query := `
		SELECT key, category, value, is_encrypted
		FROM app_settings
		WHERE category = ?
	`

	rows, err := conn(ctx, r.db).QueryContext(ctx, query, category)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var settings []*domain.Setting
	for rows.Next() {
		setting := &domain.Setting{}
		err := rows.Scan(
			&setting.Key,
			&setting.Category,
			&setting.Value,
			&setting.ShouldEncrypt,
		)
		if err != nil {
			return nil, err
		}
		if setting.ShouldEncrypt {
			err := r.decryptField(&setting.Value)
			if err != nil {
				return nil, err
			}
		}
		settings = append(settings, setting)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return settings, nil
}

func (r *SettingsRepository) Create(ctx context.Context, setting domain.Setting) (domain.Setting, error) {
	query := `
	INSERT INTO app_settings(key, category, value, is_encrypted, updated_at)
	VALUES (?, ?, ?, ?, ?)
	`
	value := setting.Value
	if setting.ShouldEncrypt {
		valueEnc, err := r.encryptor.Encrypt(setting.Value)
		if err != nil {
			return domain.Setting{}, err
		}
		value = valueEnc
	}

	now := time.Now().UTC()
	_, err := conn(ctx, r.db).ExecContext(ctx, query,
		setting.Key,
		setting.Category,
		value,
		setting.ShouldEncrypt,
		now.UTC().Format(time.DateTime),
	)
	if err != nil {
		if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
				slog.Error("primary key conflict when creating setting", "error", domain.ErrConflict, "sqlite_error", err)
				return domain.Setting{}, fmt.Errorf("%w: %w", domain.ErrConflict, err)
			}
		}
		slog.Error("error when creating setting", "sqlite_error", err)
		return domain.Setting{}, fmt.Errorf("failed to save item %v: %w", setting.Key, err)
	}

	return setting, nil
}

func (r *SettingsRepository) Upsert(ctx context.Context, setting domain.Setting) error {
	query := `
	INSERT INTO app_settings(key, value, category, is_encrypted, updated_at)
	VALUES (?, ?, ?, ?, ?)
	ON CONFLICT (key) DO UPDATE
	SET category = excluded.category, value = excluded.value, is_encrypted = excluded.is_encrypted, updated_at = excluded.updated_at
	`

	if setting.ShouldEncrypt {
		valueEnc, err := r.encryptor.Encrypt(setting.Value)
		if err != nil {
			return err
		}
		setting.Value = valueEnc
	}

	now := time.Now().UTC()
	_, err := conn(ctx, r.db).ExecContext(ctx, query,
		setting.Key,
		setting.Value,
		setting.Category,
		setting.ShouldEncrypt,
		now.UTC().Format(time.DateTime),
	)

	if err != nil {
		slog.Error("failed to execute update on settings", "setting", setting, "error", err)
		return err
	}

	return nil
}

func (r *SettingsRepository) Delete(ctx context.Context, key string) error {
	query := `DELETE FROM app_settings WHERE key = ?`

	result, err := conn(ctx, r.db).ExecContext(ctx, query, key)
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
