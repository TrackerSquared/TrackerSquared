package database

import (
	"testing"
)

// The DSN asks for foreign keys, WAL and a busy timeout; every connection should actually
// have them, otherwise ON DELETE CASCADE silently does nothing (B1).
func TestNewDatabaseAppliesConnectionSettings(t *testing.T) {
	db, err := NewDatabase(t.TempDir())
	if err != nil {
		t.Fatalf("NewDatabase: %v", err)
	}
	t.Cleanup(func() { db.Close() })

	t.Run("foreign keys enforced", func(t *testing.T) {
		var on int
		if err := db.QueryRow(`PRAGMA foreign_keys`).Scan(&on); err != nil {
			t.Fatalf("PRAGMA foreign_keys: %v", err)
		}
		if on != 1 {
			t.Errorf("B1: foreign_keys = %d, want 1", on)
		}
	})

	t.Run("orphan row rejected", func(t *testing.T) {
		_, err := db.Exec(`INSERT INTO tracker_sources (tracker_slug, source, frequency) VALUES ('missing', 'api', 60)`)
		if err == nil {
			t.Errorf("B1: inserting a source for a tracker that does not exist succeeded")
		}
	})

	t.Run("WAL journal", func(t *testing.T) {
		var mode string
		if err := db.QueryRow(`PRAGMA journal_mode`).Scan(&mode); err != nil {
			t.Fatalf("PRAGMA journal_mode: %v", err)
		}
		if mode != "wal" {
			t.Errorf("B1: journal_mode = %q, want wal", mode)
		}
	})

	t.Run("busy timeout", func(t *testing.T) {
		var ms int
		if err := db.QueryRow(`PRAGMA busy_timeout`).Scan(&ms); err != nil {
			t.Fatalf("PRAGMA busy_timeout: %v", err)
		}
		if ms != 5000 {
			t.Errorf("B1: busy_timeout = %d, want 5000", ms)
		}
	})
}
