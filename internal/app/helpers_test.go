package app

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/notification"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/tracker"
	"github.com/TrackerSquared/TrackerSquared/internal/repository"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"golang.org/x/crypto/bcrypt"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"regexp"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"testing/fstest"
	"time"
)

// testSecret is a 32-byte key for the encrypted repositories (credentials, settings).
var testSecret = []byte("0123456789abcdef0123456789abcdef")

// fakeShoutrrr stands in for the webhook sender and records everything it was asked to send.
type fakeShoutrrr struct {
	mu   sync.Mutex
	sent []domain.Notification
}

func (f *fakeShoutrrr) Send(n *domain.Notification) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.sent = append(f.sent, *n)
}

func (f *fakeShoutrrr) Sent() []domain.Notification {
	f.mu.Lock()
	defer f.mu.Unlock()
	return slices.Clone(f.sent)
}

const (
	authTestUser = "admin"
	authTestPass = "correct horse battery staple"
)

// testEnv is the app as New wires it, on a fresh database, with only the webhook
// sender faked.
type testEnv struct {
	t   *testing.T
	ctx context.Context
	db  *sql.DB
	// app is the wired app, for what main.go calls on it directly (StopStreams).
	app *App
	// mux is the router as a signed-in user reaches it (see signedIn).
	mux http.Handler
	// server is the router with no credentials added, as main.go serves it.
	server   http.Handler
	auth     *service.AuthService
	registry *tracker.Registry
	shoutrrr *fakeShoutrrr
	// session is a signed-in session cookie for the single user.
	session *http.Cookie
	// notifier is the real webhook sender the settings handler adds and removes webhooks on.
	notifier *notification.Notifier
	// github stands in for the releases API and raw changelogs the update check reads.
	github *fakeGitHub

	// Repositories hold no state of their own, so these share the app's database
	// without being the app's instances.
	trackerRepo      *repository.TrackerRepository
	dataPointRepo    *repository.DataPointRepository
	sourcesRepo      *repository.SourcesRepository
	jobsRepo         *repository.JobsRepository
	settingsRepo     *repository.SettingsRepository
	credRepo         *repository.CredentialRepository
	targetRepo       *repository.TargetRepository
	notificationRepo *repository.NotificationRepository

	trackers *service.TrackerService
}

func newTestEnv(t *testing.T) *testEnv {
	t.Helper()
	return newTestEnvIn(t, t.TempDir())
}

// newTestEnvIn is newTestEnv on the database in dbDir. Opening a second env on
// the same dbDir is the app restarting with what the first one saved.
func newTestEnvIn(t *testing.T, dbDir string) *testEnv {
	t.Helper()
	ctx := context.Background()

	shoutrrr := &fakeShoutrrr{}
	github := newFakeGitHub(t)
	a, err := newApp(ctx, Config{
		AppConfig: config.AppConfig{
			DatabaseDir:          dbDir,
			RegistryDir:          t.TempDir(),
			IconDir:              t.TempDir(),
			SecretKey:            testSecret,
			MinimumSyncFrequency: time.Hour,
			BaseURL:              "http://trackersquared.test",
			AllowInsecureCookies: true,
		},
		// No built-in definitions: each test adds the ones it needs.
		BuiltinDefinitionsDir: t.TempDir(),
		BuiltinIconsDir:       "../../icons",
		UserscriptsDir:        "../../userscripts",
		ReleasesURL:           github.releasesURL(),
		ChangelogBaseURL:      github.changelogBaseURL(),
		BcryptCost:            bcrypt.MinCost,
		// 1ms per-host limit: the production 5s limiter would make every fake-upstream test slow.
		HostRateLimit: time.Millisecond,
		Frontend:      fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("<html></html>")}},
	}, shoutrrr)
	if err != nil {
		t.Fatalf("newApp: %v", err)
	}
	t.Cleanup(func() { a.Close() })

	settingsRepo, err := repository.NewSettingsRepository(a.db, testSecret)
	if err != nil {
		t.Fatalf("NewSettingsRepository: %v", err)
	}
	credRepo, err := repository.NewCredentialRepository(a.db, testSecret)
	if err != nil {
		t.Fatalf("NewCredentialRepository: %v", err)
	}

	session := seedSession(t, a.db)
	return &testEnv{
		t:        t,
		ctx:      ctx,
		db:       a.db,
		app:      a,
		mux:      signedIn(a.Handler(), session),
		server:   a.Handler(),
		session:  session,
		auth:     a.Auth,
		registry: a.registry,
		shoutrrr: shoutrrr,
		notifier: a.notifier,
		github:   github,

		trackerRepo:      repository.NewTrackerRepository(a.db),
		dataPointRepo:    repository.NewDataPointRepository(a.db, repository.NewTransactor(a.db)),
		sourcesRepo:      repository.NewSourcesRepository(a.db),
		jobsRepo:         repository.NewJobsRepository(a.db),
		settingsRepo:     settingsRepo,
		credRepo:         credRepo,
		targetRepo:       repository.NewTargetRepository(a.db),
		notificationRepo: repository.NewNotificationRepository(a.db),

		trackers: a.trackers,
	}
}

// testPasswordHash is authTestPass hashed at bcrypt's lowest cost, so seeding the
// user is fast. Login still checks it for real.
var testPasswordHash = sync.OnceValue(func() string {
	h, err := bcrypt.GenerateFromPassword([]byte(authTestPass), bcrypt.MinCost)
	if err != nil {
		panic(err)
	}
	return string(h)
})

// seedSession makes sure the single user exists and gives them a new session, written
// straight to the database (the service's Login costs a full bcrypt hash per test).
func seedSession(t *testing.T, db *sql.DB) *http.Cookie {
	t.Helper()
	if _, err := db.Exec(`INSERT OR IGNORE INTO users (id, username, password_hash) VALUES (1, ?, ?)`, authTestUser, testPasswordHash()); err != nil {
		t.Fatalf("seed user: %v", err)
	}
	token := rand.Text()
	hash := sha256.Sum256([]byte(token))
	if _, err := db.Exec(`INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, 1, ?, ?)`,
		hex.EncodeToString(hash[:]), time.Now().UTC().Add(24*time.Hour), time.Now().UTC()); err != nil {
		t.Fatalf("seed session: %v", err)
	}
	return &http.Cookie{Name: "session", Value: token}
}

// signedIn sends every request with the session, unless it already carries its own
// credentials.
func signedIn(h http.Handler, session *http.Cookie) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, hasCookie := r.Cookie("session")
		if hasCookie != nil && r.Header.Get("Authorization") == "" && r.URL.Query().Get("api_key") == "" {
			r.AddCookie(session)
		}
		h.ServeHTTP(w, r)
	})
}

// do sends a request to the router as the signed-in user. body may be nil, a string (sent as-is, so
// malformed JSON can be tested) or any value (JSON-encoded).
func (e *testEnv) do(method, path string, body any) *httptest.ResponseRecorder {
	e.t.Helper()
	rec := httptest.NewRecorder()
	e.mux.ServeHTTP(rec, e.newRequest(method, path, body))
	return rec
}

// newRequest builds a request. body may be nil, a string (sent as-is) or any value
// (JSON-encoded).
func (e *testEnv) newRequest(method, path string, body any) *http.Request {
	e.t.Helper()
	var r io.Reader
	switch b := body.(type) {
	case nil:
	case string:
		r = strings.NewReader(b)
	default:
		raw, err := json.Marshal(b)
		if err != nil {
			e.t.Fatalf("marshal body: %v", err)
		}
		r = bytes.NewReader(raw)
	}
	return httptest.NewRequest(method, path, r)
}

// doWithKey sends a request through the auth middleware with a Bearer key, as a
// userscript or other tool would.
func (e *testEnv) doWithKey(key, method, path string, body any) *httptest.ResponseRecorder {
	e.t.Helper()
	req := e.newRequest(method, path, body)
	req.Header.Set("Authorization", "Bearer "+key)
	rec := httptest.NewRecorder()
	e.server.ServeHTTP(rec, req)
	return rec
}

// decodeJSON decodes a recorder body, failing the test with the raw body on error.
func decodeJSON[T any](t *testing.T, rec *httptest.ResponseRecorder) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
		t.Fatalf("decode %T from %q: %v", v, rec.Body.String(), err)
	}
	return v
}

// assertStatus fails with the response body so failures explain themselves.
func assertStatus(t *testing.T, rec *httptest.ResponseRecorder, want int) {
	t.Helper()
	if rec.Code != want {
		t.Errorf("status = %d, want %d; body: %s", rec.Code, want, strings.TrimSpace(rec.Body.String()))
	}
}

// seedTracker creates a tracker with url https://<slug>.example through the tracker service.
func (e *testEnv) seedTracker(slug string, active bool) *domain.Tracker {
	e.t.Helper()
	return e.seedTrackerWithURL(slug, fmt.Sprintf("https://%s.example", strings.ToLower(slug)), active)
}

// seedTrackerWithURL creates a tracker through the tracker service. Every tracker needs a
// definition, so a minimal one (no steps or groups) is added when the slug has none yet.
func (e *testEnv) seedTrackerWithURL(slug, url string, active bool) *domain.Tracker {
	e.t.Helper()
	if _, ok := e.registry.Find(slug); !ok {
		e.addDefinition(&domain.Definition{Slug: slug, Name: "tracker " + slug, DefaultURLs: []string{url}})
	}
	tr := &domain.Tracker{Name: "tracker " + slug, URL: url, Slug: slug, IsActive: active}
	if err := e.trackers.AddTracker(e.ctx, tr); err != nil {
		e.t.Fatalf("seed tracker %s: %v", slug, err)
	}
	return e.mustTracker(tr.Slug)
}

// seedTrackerWithoutDefinition stores a tracker straight in the database with no matching
// definition, as happens when a custom definition is removed after the tracker was added.
func (e *testEnv) seedTrackerWithoutDefinition(slug string, active bool) *domain.Tracker {
	e.t.Helper()
	tr := &domain.Tracker{Name: "tracker " + slug, URL: "https://" + slug + ".example", Slug: slug, IsActive: active}
	if err := e.trackerRepo.Create(e.ctx, tr); err != nil {
		e.t.Fatalf("seed tracker %s: %v", slug, err)
	}
	return e.mustTracker(tr.Slug)
}

func (e *testEnv) mustTracker(slug string) *domain.Tracker {
	e.t.Helper()
	tr, err := e.trackers.GetTracker(e.ctx, slug)
	if err != nil {
		e.t.Fatalf("get tracker %s: %v", slug, err)
	}
	return tr
}

// seedSource enables a source directly in the repository, without creating a sync job.
func (e *testEnv) seedSource(trackerSlug string, source domain.DataSource, frequencySeconds int64) {
	e.t.Helper()
	if err := e.sourcesRepo.EnableSource(e.ctx, trackerSlug, source, frequencySeconds); err != nil {
		e.t.Fatalf("seed source %s for tracker %s: %v", source, trackerSlug, err)
	}
}

func (e *testEnv) seedCreds(creds domain.Credentials) {
	e.t.Helper()
	if err := e.credRepo.Create(e.ctx, &creds); err != nil {
		e.t.Fatalf("seed creds for tracker %s: %v", creds.TrackerSlug, err)
	}
}

func (e *testEnv) seedPoint(dp *domain.DataPoint) {
	e.t.Helper()
	if err := e.dataPointRepo.Create(e.ctx, dp); err != nil {
		e.t.Fatalf("seed point %+v: %v", dp.PK(), err)
	}
}

func (e *testEnv) addDefinition(def *domain.Definition) {
	e.t.Helper()
	if err := e.registry.Add(def); err != nil {
		e.t.Fatalf("add definition %s: %v", def.Slug, err)
	}
}

func (e *testEnv) rowCount(table, where string, args ...any) int {
	e.t.Helper()
	query := "SELECT COUNT(*) FROM " + table
	if where != "" {
		query += " WHERE " + where
	}
	var n int
	if err := e.db.QueryRow(query, args...).Scan(&n); err != nil {
		e.t.Fatalf("count %s: %v", table, err)
	}
	return n
}

// mutableTables are the tables a request can touch; use with snapshotTables to assert
// that a rejected request changed nothing.
var mutableTables = []string{
	"data_points", "trackers", "tracker_sources", "tracker_custom_metrics", "user_group_events",
	"scheduled_jobs", "notifications", "targets", "credentials", "app_settings",
	"automations", "automations_trackers", "tracker_events",
}

// snapshotTables dumps every row of each table as sorted strings.
func (e *testEnv) snapshotTables(tables ...string) map[string][]string {
	e.t.Helper()
	out := make(map[string][]string, len(tables))
	for _, table := range tables {
		rows, err := e.db.Query("SELECT * FROM " + table)
		if err != nil {
			e.t.Fatalf("snapshot %s: %v", table, err)
		}
		cols, err := rows.Columns()
		if err != nil {
			e.t.Fatalf("snapshot %s columns: %v", table, err)
		}
		var lines []string
		for rows.Next() {
			vals := make([]any, len(cols))
			dest := make([]any, len(cols))
			for i := range vals {
				dest[i] = &vals[i]
			}
			if err := rows.Scan(dest...); err != nil {
				e.t.Fatalf("snapshot %s scan: %v", table, err)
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
			e.t.Fatalf("snapshot %s rows: %v", table, err)
		}
		rows.Close()
		slices.Sort(lines)
		out[table] = lines
	}
	return out
}

func (e *testEnv) assertTablesUnchanged(before map[string][]string) {
	e.t.Helper()
	tables := slices.Collect(maps.Keys(before))
	after := e.snapshotTables(tables...)
	for _, table := range tables {
		if !slices.Equal(before[table], after[table]) {
			e.t.Errorf("table %s changed\nbefore: %v\nafter:  %v", table, before[table], after[table])
		}
	}
}

// fakeStatsBody is what fakeSite serves by default; it matches statsStep's paths.
const fakeStatsBody = `{"user":{"uploaded":1000,"downloaded":500,"seedbonus":12.5,"seeding":3}}`

// statsStep is a single-request definition step: GET /api/user with the api key header,
// reading upload/download/bonus/seeding from fakeStatsBody.
func statsStep() domain.StepsDef {
	return domain.StepsDef{
		Name: "stats",
		Request: domain.RequestDef{
			Path:    "/api/user",
			Method:  http.MethodGet,
			Headers: map[string]string{"X-Api-Key": "{{ .APIKey }}"},
		},
		Response: domain.ResponseDef{
			Uploaded:    &domain.FieldExtractor{Path: []string{"user.uploaded"}},
			Downloaded:  &domain.FieldExtractor{Path: []string{"user.downloaded"}},
			BonusPoints: &domain.FieldExtractor{Path: []string{"user.seedbonus"}},
			Seeding:     &domain.FieldExtractor{Path: []string{"user.seeding"}},
		},
	}
}

// fakeSite is a fake tracker website plus the definition and tracker row pointing at it.
type fakeSite struct {
	srv      *httptest.Server
	def      *domain.Definition
	tracker  *domain.Tracker
	requests atomic.Int32
	// lastAPIKey is the X-Api-Key header of the most recent request.
	lastAPIKey atomic.Value
}

// newFakeSite starts a fake tracker serving handler (fakeStatsBody with 200 when nil),
// registers a definition whose default url is the server, and creates an active tracker
// for it. Adjust site.def (e.g. Steps, UserGroups) before the first request if needed.
func (e *testEnv) newFakeSite(slug string, handler http.HandlerFunc) *fakeSite {
	e.t.Helper()
	if handler == nil {
		handler = respond(http.StatusOK, fakeStatsBody)
	}
	site := &fakeSite{}
	site.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		site.requests.Add(1)
		site.lastAPIKey.Store(r.Header.Get("X-Api-Key"))
		handler(w, r)
	}))
	e.t.Cleanup(site.srv.Close)

	site.def = &domain.Definition{
		Slug:        slug,
		Name:        "Fake " + slug,
		DefaultURLs: []string{site.srv.URL},
		Steps:       []domain.StepsDef{statsStep()},
	}
	e.addDefinition(site.def)
	site.tracker = e.seedTrackerWithURL(slug, site.srv.URL, true)
	return site
}

// respond returns a handler that always answers with status and a JSON body.
func respond(status int, body string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		fmt.Fprint(w, body)
	}
}

// embeddedKey is the API key a rendered script sends on ingest.
func embeddedKey(t *testing.T, script string) string {
	t.Helper()
	m := regexp.MustCompile(`"Authorization":\s*"Bearer ([^"]*)"`).FindStringSubmatch(script)
	if m == nil || m[1] == "" {
		t.Fatalf("no API key in the script's Authorization header")
	}
	return m[1]
}

// TestHarness checks the router wiring itself.
func TestHarness(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("abc", true)

	rec := e.do(http.MethodGet, fmt.Sprintf("/api/trackers/%s", tr.Slug), nil)
	assertStatus(t, rec, http.StatusOK)
	if got := decodeJSON[domain.Tracker](t, rec); got.Slug != "abc" {
		t.Errorf("slug = %q, want abc", got.Slug)
	}
	assertStatus(t, e.do(http.MethodGet, "/api/trackers/abc", nil), http.StatusOK)
}

// fakeGitHub serves the latest release as the releases API does, and each tag's
// CHANGELOG.md as raw.githubusercontent.com does. Every request is counted.
type fakeGitHub struct {
	srv      *httptest.Server
	requests atomic.Int64

	mu         sync.Mutex
	tag        string
	changelogs map[string]string
}

func newFakeGitHub(t testing.TB) *fakeGitHub {
	t.Helper()
	g := &fakeGitHub{tag: "v1.0.0", changelogs: map[string]string{"v1.0.0": "# v1.0.0 changelog\n"}}
	g.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		g.requests.Add(1)
		g.mu.Lock()
		defer g.mu.Unlock()
		if r.URL.Path == "/releases/latest" {
			w.Header().Set("ETag", fmt.Sprintf("%q", g.tag))
			if r.Header.Get("If-None-Match") == fmt.Sprintf("%q", g.tag) {
				w.WriteHeader(http.StatusNotModified)
				return
			}
			json.NewEncoder(w).Encode(map[string]string{"tag_name": g.tag})
			return
		}
		tag, ok := strings.CutSuffix(strings.TrimPrefix(r.URL.Path, "/tags/"), "/CHANGELOG.md")
		body, found := g.changelogs[tag]
		if !ok || !found {
			http.NotFound(w, r)
			return
		}
		w.Write([]byte(body))
	}))
	t.Cleanup(g.srv.Close)
	return g
}

func (g *fakeGitHub) releasesURL() string      { return g.srv.URL + "/releases/latest" }
func (g *fakeGitHub) changelogBaseURL() string { return g.srv.URL + "/tags" }
