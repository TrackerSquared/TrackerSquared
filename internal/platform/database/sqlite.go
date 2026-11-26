// Package database opens the application database and keeps its schema up to
// date.
package database

import (
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"path/filepath"

	"github.com/TrackerSquared/TrackerSquared/migrations"

	"github.com/golang-migrate/migrate/v4"
	"github.com/golang-migrate/migrate/v4/database/sqlite"
	"github.com/golang-migrate/migrate/v4/source/iofs"
	_ "modernc.org/sqlite"
)

func runMigrations(db *sql.DB) error {
	sourceDriver, err := iofs.New(migrations.FS, "sqlite")
	if err != nil {
		return fmt.Errorf("failed to create iofs driver: %w", err)
	}

	dbDriver, err := sqlite.WithInstance(db, &sqlite.Config{})
	if err != nil {
		return fmt.Errorf("failed to create db driver: %w", err)
	}

	m, err := migrate.NewWithInstance(
		"iofs", sourceDriver,
		"sqlite", dbDriver,
	)
	if err != nil {
		return fmt.Errorf("migration initilisation failed: %w", err)
	}

	if err := m.Up(); err != nil && !errors.Is(err, migrate.ErrNoChange) {
		return fmt.Errorf("failed to apply migrations: %w", err)
	}
	return nil
}

func NewDatabase(dbPath string) (*sql.DB, error) {
	dsn := filepath.Join(dbPath, "app.db") + "?_journal_mode=WAL&_busy_timeout=5000&_synchronous=NORMAL&_pragma=cache_size(-64000)&_foreign_keys=ON"

	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		slog.Error("failed to open database", "error", err)
		return nil, err
	}

	if err := db.Ping(); err != nil {
		slog.Error("failed to ping database", "error", err)
		return nil, err
	}

	if err := runMigrations(db); err != nil {
		slog.Error("failed to initialise schema", "error", err)
		return nil, err
	}

	return db, nil
}
