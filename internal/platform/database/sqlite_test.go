package database

import (
	"context"
	"testing"
	"time"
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

// A transaction that reads, then writes, must not fail because some other write committed in
// between, even to an unrelated table. Transactions take turns instead: the other write waits
// for the transaction to finish, then goes through.
func TestNewDatabaseTransactionsTakeTurns(t *testing.T) {
	db, err := NewDatabase(t.TempDir())
	if err != nil {
		t.Fatalf("NewDatabase: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	if _, err := db.Exec(`INSERT INTO trackers (name, url, slug) VALUES ('Alpha', 'https://alpha.example', 'alpha')`); err != nil {
		t.Fatalf("seed tracker: %v", err)
	}

	tx, err := db.BeginTx(context.Background(), nil)
	if err != nil {
		t.Fatalf("BeginTx: %v", err)
	}
	defer tx.Rollback()
	var name string
	if err := tx.QueryRow(`SELECT name FROM trackers WHERE slug = 'alpha'`).Scan(&name); err != nil {
		t.Fatalf("read in tx: %v", err)
	}

	otherDone := make(chan error, 1)
	go func() {
		_, err := db.Exec(`INSERT INTO tracker_sources (tracker_slug, source, frequency) VALUES ('alpha', 'api', 60)`)
		otherDone <- err
	}()
	select {
	case err := <-otherDone:
		t.Fatalf("unrelated write finished (%v) while the transaction was open, want it to wait its turn", err)
	case <-time.After(200 * time.Millisecond):
	}

	if _, err := tx.Exec(`UPDATE trackers SET name = 'Alpha 2' WHERE slug = 'alpha'`); err != nil {
		t.Fatalf("write in tx after another write was attempted = %v, want success", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("Commit: %v", err)
	}
	select {
	case err := <-otherDone:
		if err != nil {
			t.Errorf("unrelated write after the transaction = %v, want success", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("unrelated write never finished")
	}
}
