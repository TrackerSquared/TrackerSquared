package app

// Benchmarks for GetBackfilledDataPoint and the endpoints that use it.
//
// They run against a COPY of a real database, never data/db/app.db itself:
//
//	BENCH_DB_DIR=/path/to/copy/db BENCH_DEFS_DIR=/path/to/copy/definitions \
//	  go test ./internal/app -run '^$' -bench Backfill -benchtime 20x
//
// BENCH_DB_DIR must contain app.db. The benchmarks are skipped when it is unset.

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"testing/fstest"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/database"
	"github.com/TrackerSquared/TrackerSquared/internal/repository"
	"golang.org/x/crypto/bcrypt"
)

type benchEnv struct {
	app      *App
	mux      http.Handler
	repo     *repository.DataPointRepository
	trackers []string
}

func newBenchEnv(b *testing.B) *benchEnv {
	b.Helper()
	dbDir := os.Getenv("BENCH_DB_DIR")
	if dbDir == "" {
		b.Skip("BENCH_DB_DIR not set")
	}
	defsDir := os.Getenv("BENCH_DEFS_DIR")
	if defsDir == "" {
		defsDir = b.TempDir()
	}
	slog.SetDefault(slog.New(slog.NewTextHandler(io.Discard, nil)))

	github := newFakeGitHub(b)
	a, err := newApp(context.Background(), Config{
		AppConfig: config.AppConfig{
			DatabaseDir:          dbDir,
			RegistryDir:          defsDir,
			IconDir:              b.TempDir(),
			SecretKey:            testSecret,
			MinimumSyncFrequency: time.Hour,
			BaseURL:              "http://trackersquared.test",
			AllowInsecureCookies: true,
		},
		BuiltinDefinitionsDir: "../../definitions",
		BuiltinIconsDir:       "../../icons",
		UserscriptsDir:        "../../userscripts",
		ReleasesURL:           github.releasesURL(),
		ChangelogBaseURL:      github.changelogBaseURL(),
		BcryptCost:            bcrypt.MinCost,
		HostRateLimit:         time.Millisecond,
		Frontend:              fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("<html></html>")}},
	}, &fakeShoutrrr{})
	if err != nil {
		b.Fatalf("newApp: %v", err)
	}
	b.Cleanup(func() { a.Close() })

	// seedSession only needs a *testing.T-like Fatalf/Helper.
	session := seedSession(&testing.T{}, a.db)

	rows, err := a.db.Query(`SELECT slug FROM trackers WHERE is_active = 1 ORDER BY slug`)
	if err != nil {
		b.Fatal(err)
	}
	var slugs []string
	for rows.Next() {
		var s string
		rows.Scan(&s)
		slugs = append(slugs, s)
	}
	rows.Close()

	return &benchEnv{
		app:      a,
		mux:      signedIn(a.Handler(), session),
		repo:     repository.NewDataPointRepository(a.db, repository.NewTransactor(a.db)),
		trackers: slugs,
	}
}

func (e *benchEnv) get(b *testing.B, path string) []byte {
	rec := httptest.NewRecorder()
	e.mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	if rec.Code != http.StatusOK {
		b.Fatalf("GET %s: %d %s", path, rec.Code, rec.Body.String())
	}
	return rec.Body.Bytes()
}

// BenchmarkBackfillRepo times one GetBackfilledDataPoint call per tracker, for each
// filter shape the services use.
func BenchmarkBackfillRepo(b *testing.B) {
	e := newBenchEnv(b)
	ctx := context.Background()
	now := time.Now().UTC()
	weekAgo := now.Add(-7 * 24 * time.Hour)
	shapes := map[string]domain.DataPointFilter{
		"latest":        {Order: "DESC"},                         // progression, snapshots
		"range_current": {From: weekAgo, To: now, Order: "DESC"}, // stats current
		"range_prev":    {To: weekAgo, Order: "DESC"},            // stats previous, evaluator
		"all_first":     {Order: "ASC"},                          // stats previous with range=all
	}
	for name, f := range shapes {
		b.Run(name, func(b *testing.B) {
			for b.Loop() {
				for _, slug := range e.trackers {
					if _, err := e.repo.GetBackfilledDataPoint(ctx, slug, f); err != nil && err != domain.ErrNotFound {
						b.Fatal(err)
					}
				}
			}
			b.ReportMetric(float64(b.Elapsed().Microseconds())/float64(b.N)/float64(len(e.trackers))/1000, "ms/call")
		})
	}
}

// BenchmarkBackfillEndpoints times the frontend endpoints that call GetBackfilledDataPoint.
func BenchmarkBackfillEndpoints(b *testing.B) {
	e := newBenchEnv(b)

	// A pathway destination the user is not a member of, for /api/pathways/routes.
	var pts []struct {
		Name     string `json:"name"`
		IsMember bool   `json:"is_member"`
	}
	json.Unmarshal(e.get(b, "/api/pathways/trackers"), &pts)
	dest := ""
	for _, p := range pts {
		if !p.IsMember {
			dest = p.Name
			break
		}
	}

	paths := []string{
		"/api/trackers?include_stats=true&range=1w",
		"/api/trackers?include_stats=true&range=all",
		"/api/trackers/" + e.trackers[0] + "?include_stats=true&range=1w",
		"/api/trackers/" + e.trackers[0] + "/progression",
		"/api/targets",
		"/api/pathways/trackers",
		"/api/pathways/joinable",
	}
	if dest != "" {
		paths = append(paths, "/api/pathways/routes?to="+dest)
	}
	for _, p := range paths {
		b.Run(p, func(b *testing.B) {
			for b.Loop() {
				e.get(b, p)
			}
		})
	}
}

// TestBenchPragmas reports which DSN pragmas actually took effect on the app's connection.
func TestBenchPragmas(t *testing.T) {
	dbDir := os.Getenv("BENCH_DB_DIR")
	if dbDir == "" {
		t.Skip("BENCH_DB_DIR not set")
	}
	db, err := database.NewDatabase(dbDir)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, p := range []string{"journal_mode", "busy_timeout", "synchronous", "cache_size", "foreign_keys"} {
		var v string
		if err := db.QueryRow("PRAGMA " + p).Scan(&v); err != nil {
			t.Fatal(err)
		}
		t.Logf("%s = %s", p, v)
	}
}
