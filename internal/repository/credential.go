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

type CredentialRepository struct {
	db        *sql.DB
	encryptor *ciphers.Encryptor
}

func NewCredentialRepository(db *sql.DB, secret []byte) (*CredentialRepository, error) {
	encryptor, err := ciphers.NewEncryptor(secret)
	if err != nil {
		return nil, err
	}
	return &CredentialRepository{
		db: db, encryptor: encryptor,
	}, nil
}

func (r *CredentialRepository) decryptField(field *string) error {
	if *field != "" {
		password, err := r.encryptor.Decrypt(*field)
		if err != nil {
			return err
		}
		*field = password
	}
	return nil
}

func (r *CredentialRepository) GetByTrackerSlug(ctx context.Context, trackerSlug string) (*domain.Credentials, error) {
	query := `
		SELECT tracker_slug, username, password_enc, api_key_enc, cookies_enc
		FROM credentials
		WHERE tracker_slug = ?
	`

	credentials := &domain.Credentials{}
	err := conn(ctx, r.db).QueryRowContext(ctx, query, trackerSlug).Scan(
		&credentials.TrackerSlug,
		&credentials.Username,
		&credentials.Password,
		&credentials.APIKey,
		&credentials.Cookies,
	)

	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, domain.ErrCredentialsNotFound
		}
		return nil, err
	}

	err = r.decryptField(&credentials.Password)
	if err != nil {
		return nil, err
	}

	err = r.decryptField(&credentials.APIKey)
	if err != nil {
		return nil, err
	}

	err = r.decryptField(&credentials.Cookies)
	if err != nil {
		return nil, err
	}

	return credentials, nil
}

func (r *CredentialRepository) Create(ctx context.Context, credentials *domain.Credentials) error {
	query := `
	INSERT INTO credentials(tracker_slug, username, password_enc, api_key_enc, cookies_enc, created_at, updated_at)
	VALUES (?, ?, ?, ?, ?, ?, ?)
	`
	passwordEnc, err := r.encryptor.Encrypt(credentials.Password)
	if err != nil {
		return err
	}

	apiKeyEnc, err := r.encryptor.Encrypt(credentials.APIKey)
	if err != nil {
		return err
	}

	cookiesEnc, err := r.encryptor.Encrypt(credentials.Cookies)
	if err != nil {
		return err
	}

	now := time.Now().UTC()
	_, err = conn(ctx, r.db).ExecContext(ctx, query,
		credentials.TrackerSlug,
		credentials.Username,
		passwordEnc,
		apiKeyEnc,
		cookiesEnc,
		now.UTC().Format(time.DateTime),
		now.UTC().Format(time.DateTime),
	)
	if err != nil {
		if sqliteErr, ok := errors.AsType[*sqlite.Error](err); ok {
			if sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY {
				slog.Error("primary key conflict when creating credential", "error", domain.ErrConflict, "sqlite_error", err)
				return fmt.Errorf("%w: %w", domain.ErrConflict, err)
			}
		}
		slog.Error("error when creating credential", "sqlite_error", err)
		return fmt.Errorf("failed to save item %v: %w", credentials.TrackerSlug, err)
	}

	return nil
}

func (r *CredentialRepository) Update(ctx context.Context, credentials *domain.Credentials) error {
	query := `
	UPDATE credentials
	SET username = ?, password_enc = ?, api_key_enc = ?, cookies_enc = ?, updated_at = ?
	WHERE tracker_slug = ?
	`
	passwordEnc, err := r.encryptor.Encrypt(credentials.Password)
	if err != nil {
		return err
	}

	apiKeyEnc, err := r.encryptor.Encrypt(credentials.APIKey)
	if err != nil {
		return err
	}

	cookiesEnc, err := r.encryptor.Encrypt(credentials.Cookies)
	if err != nil {
		return err
	}

	now := time.Now().UTC()
	result, err := conn(ctx, r.db).ExecContext(ctx, query,
		credentials.Username,
		passwordEnc,
		apiKeyEnc,
		cookiesEnc,
		now.UTC().Format(time.DateTime),
		credentials.TrackerSlug,
	)
	if err != nil {
		slog.Error("failed to execute update on credentials", "credentials", credentials, "error", err)
		return err
	}

	rowsAffected, err := result.RowsAffected()
	if err != nil {
		return err
	}

	if rowsAffected == 0 {
		slog.Debug("no rows affected when updating credentials", "credentials", credentials)
		return domain.ErrCredentialsNotFound
	}

	return nil
}

func (r *CredentialRepository) Delete(ctx context.Context, trackerSlug string) error {
	query := `DELETE FROM credentials WHERE tracker_slug = ?`

	result, err := conn(ctx, r.db).ExecContext(ctx, query, trackerSlug)
	if err != nil {
		return err
	}

	rowsAffected, err := result.RowsAffected()
	if err != nil {
		return err
	}

	if rowsAffected == 0 {
		return domain.ErrCredentialsNotFound
	}

	return nil
}
