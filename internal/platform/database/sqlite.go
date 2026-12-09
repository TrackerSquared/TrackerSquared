// Package database opens the application database and keeps its schema up to
// date.
package database

import (
	"database/sql"
	"errors"
	"fmt"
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
	dsn := filepath.Join(dbPath, "app.db") + "?_journal_mode=WAL&_busy_timeout=5000&_synchronous=NORMAL&_pragma=cache_size(-64000)&_foreign_keys=ON&_txlock=immediate"

	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open database: %w", err)
	}

	if err := db.Ping(); err != nil {
		return nil, fmt.Errorf("ping database: %w", err)
	}

	if err := runMigrations(db); err != nil {
		return nil, fmt.Errorf("initialise schema: %w", err)
	}

	return db, nil
}
