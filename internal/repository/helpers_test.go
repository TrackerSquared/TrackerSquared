package repository

import (
	"context"
	"database/sql"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/database"
	"slices"
	"strings"
	"testing"
	"time"
)

// testSecret is a 32-byte key for the encrypted repositories (credentials, settings).
var testSecret = []byte("0123456789abcdef0123456789abcdef")

// newTestDB returns a fresh, fully migrated database that is closed when the test ends.
func newTestDB(t *testing.T) *sql.DB {
	t.Helper()
	db, err := database.NewDatabase(t.TempDir())
	if err != nil {
		t.Fatalf("NewDatabase: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	return db
}

// seedTracker inserts a tracker with url https://<slug>.example and returns its id.
func seedTracker(t *testing.T, db *sql.DB, slug string, active bool) int64 {
	t.Helper()
	res, err := db.Exec(`INSERT INTO trackers (name, url, slug, is_active) VALUES (?, ?, ?, ?)`,
		"tracker "+slug, fmt.Sprintf("https://%s.example", strings.ToLower(slug)), slug, active)
	if err != nil {
		t.Fatalf("seed tracker %s: %v", slug, err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		t.Fatalf("seed tracker id: %v", err)
	}
	return id
}

// setLastSync writes trackers.last_sync directly, bypassing the repository under test.
func setLastSync(t *testing.T, db *sql.DB, trackerID int64, ts time.Time) {
	t.Helper()
	if _, err := db.Exec(`UPDATE trackers SET last_sync = ? WHERE id = ?`, ts.UTC().Format(time.DateTime), trackerID); err != nil {
		t.Fatalf("set last_sync: %v", err)
	}
}

func seedSource(t *testing.T, db *sql.DB, trackerID int64, source domain.DataSource, frequencySeconds int64) {
	t.Helper()
	if _, err := db.Exec(`INSERT INTO tracker_sources (tracker_id, source, frequency) VALUES (?, ?, ?)`,
		trackerID, source, frequencySeconds); err != nil {
		t.Fatalf("seed source %s for tracker %d: %v", source, trackerID, err)
	}
}

// seedCreds stores credentials through the real repository so they are encrypted like production rows.
func seedCreds(t *testing.T, db *sql.DB, creds domain.Credentials) {
	t.Helper()
	repo, err := NewCredentialRepository(db, testSecret)
	if err != nil {
		t.Fatalf("NewCredentialRepository: %v", err)
	}
	if err := repo.Create(context.Background(), &creds); err != nil {
		t.Fatalf("seed creds for tracker %d: %v", creds.TrackerID, err)
	}
}

func seedTarget(t *testing.T, db *sql.DB, trackerID int64, targetType domain.TargetType, ref string) int64 {
	t.Helper()
	res, err := db.Exec(`INSERT INTO targets (tracker_id, target_type, target_ref) VALUES (?, ?, ?)`,
		trackerID, targetType, ref)
	if err != nil {
		t.Fatalf("seed target: %v", err)
	}
	id, _ := res.LastInsertId()
	return id
}

// rowCount counts rows in table, optionally filtered by a WHERE clause (without the keyword).
func rowCount(t *testing.T, db *sql.DB, table, where string, args ...any) int {
	t.Helper()
	query := "SELECT COUNT(*) FROM " + table
	if where != "" {
		query += " WHERE " + where
	}
	var n int
	if err := db.QueryRow(query, args...).Scan(&n); err != nil {
		t.Fatalf("count %s: %v", table, err)
	}
	return n
}

// snapshotTables dumps every row of each table as sorted strings so tests can assert
// that an operation changed nothing.
func snapshotTables(t *testing.T, db *sql.DB, tables ...string) map[string][]string {
	t.Helper()
	out := make(map[string][]string, len(tables))
	for _, table := range tables {
		rows, err := db.Query("SELECT * FROM " + table)
		if err != nil {
			t.Fatalf("snapshot %s: %v", table, err)
		}
		cols, err := rows.Columns()
		if err != nil {
			t.Fatalf("snapshot %s columns: %v", table, err)
		}
		var lines []string
		for rows.Next() {
			vals := make([]any, len(cols))
			dest := make([]any, len(cols))
			for i := range vals {
				dest[i] = &vals[i]
			}
			if err := rows.Scan(dest...); err != nil {
				t.Fatalf("snapshot %s scan: %v", table, err)
			}
			parts := make([]string, len(vals))
			for i, v := range vals {
				if b, ok := v.([]byte); ok {
					v = string(b)
				}
				parts[i] = fmt.Sprintf("%s=%v", cols[i], v)
			}
			lines = append(lines, strings.Join(parts, "|"))
		}
		if err := rows.Err(); err != nil {
			t.Fatalf("snapshot %s rows: %v", table, err)
		}
		rows.Close()
		slices.Sort(lines)
		out[table] = lines
	}
	return out
}

func assertTablesUnchanged(t *testing.T, db *sql.DB, before map[string][]string) {
	t.Helper()
	tables := make([]string, 0, len(before))
	for table := range before {
		tables = append(tables, table)
	}
	after := snapshotTables(t, db, tables...)
	for _, table := range tables {
		if !slices.Equal(before[table], after[table]) {
			t.Errorf("table %s changed\nbefore: %v\nafter:  %v", table, before[table], after[table])
		}
	}
}

// TestHarness checks the seed and snapshot helpers themselves.
func TestHarness(t *testing.T) {
	db := newTestDB(t)
	id := seedTracker(t, db, "abc", true)
	seedSource(t, db, id, domain.UserscriptSource, 3600)
	seedCreds(t, db, domain.Credentials{TrackerID: id, APIKey: "k"})
	seedTarget(t, db, id, domain.UserGroupTarget, "Member")
	setLastSync(t, db, id, time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC))

	before := snapshotTables(t, db, "trackers", "tracker_sources", "credentials", "targets")
	assertTablesUnchanged(t, db, before)
	for _, table := range []string{"trackers", "tracker_sources", "credentials", "targets"} {
		if n := rowCount(t, db, table, ""); n != 1 {
			t.Errorf("%s rows = %d, want 1", table, n)
		}
	}
}
