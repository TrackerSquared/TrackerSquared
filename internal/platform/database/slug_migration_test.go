package database

import (
	"database/sql"
	"path/filepath"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/migrations"
	"github.com/golang-migrate/migrate/v4"
	"github.com/golang-migrate/migrate/v4/database/sqlite"
	"github.com/golang-migrate/migrate/v4/source/iofs"
)

const slugMigration = 19

// migratorAt opens a fresh database and migrates it to exactly version.
func migratorAt(t *testing.T, version uint) (*sql.DB, *migrate.Migrate) {
	t.Helper()
	db, err := sql.Open("sqlite", filepath.Join(t.TempDir(), "app.db")+"?_foreign_keys=ON")
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	src, err := iofs.New(migrations.FS, "sqlite")
	if err != nil {
		t.Fatalf("iofs: %v", err)
	}
	drv, err := sqlite.WithInstance(db, &sqlite.Config{})
	if err != nil {
		t.Fatalf("driver: %v", err)
	}
	m, err := migrate.NewWithInstance("iofs", src, "sqlite", drv)
	if err != nil {
		t.Fatalf("migrate: %v", err)
	}
	if err := m.Migrate(version); err != nil {
		t.Fatalf("migrate to %d: %v", version, err)
	}
	return db, m
}

func slugs(t *testing.T, db *sql.DB) map[string]sql.NullString {
	t.Helper()
	rows, err := db.Query(`SELECT url, slug FROM trackers`)
	if err != nil {
		t.Fatalf("select slugs: %v", err)
	}
	defer rows.Close()
	out := map[string]sql.NullString{}
	for rows.Next() {
		var url string
		var slug sql.NullString
		if err := rows.Scan(&url, &slug); err != nil {
			t.Fatalf("scan: %v", err)
		}
		out[url] = slug
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("rows error: %v", err)
	}
	return out
}

// Migrating from abbr to slug gives each existing tracker its definition slug.
func TestSlugMigrationUp(t *testing.T) {
	db, m := migratorAt(t, slugMigration-1)
	_, err := db.Exec(`INSERT INTO trackers (name, url, abbr) VALUES
		('HD-Torrents', 'https://hd-torrents.org', 'HDT'),
		('Orpheus', 'https://orpheus.network', 'OPS')`)
	if err != nil {
		t.Fatalf("seed: %v", err)
	}

	if err := m.Migrate(slugMigration); err != nil {
		t.Fatalf("migration %d up: %v", slugMigration, err)
	}

	got := slugs(t, db)
	for url, want := range map[string]string{
		"https://hd-torrents.org": "hd-torrents",
		"https://orpheus.network": "orpheus",
	} {
		if got[url].String != want {
			t.Errorf("slug for %s = %q, want %q", url, got[url].String, want)
		}
	}
}
