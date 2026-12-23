package service

import (
	"context"
	"database/sql"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/database"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/prowlarr"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/qui"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/tracker"
	"github.com/TrackerSquared/TrackerSquared/internal/repository"
	"maps"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// testSecret is a 32-byte key for the encrypted repositories (credentials, settings).
var testSecret = []byte("0123456789abcdef0123456789abcdef")

var baseTime = time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)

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

// recordingDispatcher records dispatched actions instead of executing them. Payloads are
// copied at dispatch time so later mutation of the caller's map is not hidden.
type recordingDispatcher struct {
	mu      sync.Mutex
	actions []domain.Action
	err     error
}

func (d *recordingDispatcher) Dispatch(ctx context.Context, action *domain.Action) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	a := *action
	a.Payload = maps.Clone(action.Payload)
	d.actions = append(d.actions, a)
	return d.err
}

func (d *recordingDispatcher) Actions() []domain.Action {
	d.mu.Lock()
	defer d.mu.Unlock()
	return slices.Clone(d.actions)
}

type appConfig struct {
	minSyncFrequency time.Duration
	quiURL, quiKey   string
	prowlarrURL      string
	prowlarrKey      string
	recordActions    bool
}

type appOption func(*appConfig)

// withMinSyncFrequency sets the MINIMUM_SYNC_FREQUENCY equivalent (default 1h, as in production).
func withMinSyncFrequency(d time.Duration) appOption {
	return func(c *appConfig) { c.minSyncFrequency = d }
}

// withQui points the qui client at a (fake) qui server.
func withQui(url, apiKey string) appOption {
	return func(c *appConfig) { c.quiURL, c.quiKey = url, apiKey }
}

// withProwlarr points the Prowlarr client at a (fake) Prowlarr server.
func withProwlarr(url, apiKey string) appOption {
	return func(c *appConfig) { c.prowlarrURL, c.prowlarrKey = url, apiKey }
}

// withRecordingDispatcher makes the evaluator and automation service dispatch into
// app.dispatched instead of the real executors.
func withRecordingDispatcher() appOption {
	return func(c *appConfig) { c.recordActions = true }
}

// testApp is the service graph from cmd/trackersquared/main.go on a fresh database,
// with fakes only at the edges (webhooks, optionally action dispatch).
type testApp struct {
	t          *testing.T
	ctx        context.Context
	db         *sql.DB
	transactor *repository.Transactor
	registry   *tracker.Registry
	shoutrrr   *fakeShoutrrr
	// dispatched is non-nil only with withRecordingDispatcher.
	dispatched *recordingDispatcher

	trackerRepo      *repository.TrackerRepository
	dataPointRepo    *repository.DataPointRepository
	sourcesRepo      *repository.SourcesRepository
	jobsRepo         *repository.JobsRepository
	settingsRepo     *repository.SettingsRepository
	credRepo         *repository.CredentialRepository
	targetRepo       *repository.TargetRepository
	groupsRepo       *repository.UserGroupRepository
	customRepo       *repository.CustomMetricRepository
	automationRepo   *repository.AutomationsRepository
	quiRepo          *repository.QuiRepository
	prowlarrRepo     *repository.ProwlarrRepository
	notificationRepo *repository.NotificationRepository
	trackerEventRepo *repository.TrackerEventRepository

	events        *EventBroker[domain.Event]
	settings      *SettingService
	jobs          *JobsService
	qui           *QuiService
	notif         *NotificationService
	custom        *CustomMetricService
	trackers      *TrackerService
	sources       *SourcesService
	groups        *GroupService
	trackerEvents *TrackerEventService
	factory       *ClientFactory
	creds         *CredentialService
	progression   *ProgressionService
	definitions   *DefinitionsService
	actions       *TrackerActionService
	prowlarr      *ProwlarrService
	dispatcher    *ActionDispatcher
	automations   *AutomationService
	evaluator     *EvaluatorService
	dataPoints    *DataPointService
	targets       *TargetService
	ingestion     *IngestionService
	sync          *SyncService
	system        *SystemService
	scheduler     *SchedulerService
}

func newTestApp(t *testing.T, opts ...appOption) *testApp {
	t.Helper()
	cfg := appConfig{minSyncFrequency: time.Hour}
	for _, o := range opts {
		o(&cfg)
	}

	db, err := database.NewDatabase(t.TempDir())
	if err != nil {
		t.Fatalf("NewDatabase: %v", err)
	}
	t.Cleanup(func() { db.Close() })

	registry, err := tracker.NewRegistry(t.TempDir(), t.TempDir())
	if err != nil {
		t.Fatalf("NewRegistry: %v", err)
	}
	settingsRepo, err := repository.NewSettingsRepository(db, testSecret)
	if err != nil {
		t.Fatalf("NewSettingsRepository: %v", err)
	}
	credRepo, err := repository.NewCredentialRepository(db, testSecret)
	if err != nil {
		t.Fatalf("NewCredentialRepository: %v", err)
	}

	transactor := repository.NewTransactor(db)
	a := &testApp{
		t:          t,
		ctx:        context.Background(),
		db:         db,
		transactor: transactor,
		registry:   registry,
		shoutrrr:   &fakeShoutrrr{},

		trackerRepo:      repository.NewTrackerRepository(db),
		dataPointRepo:    repository.NewDataPointRepository(db, transactor),
		sourcesRepo:      repository.NewSourcesRepository(db),
		jobsRepo:         repository.NewJobsRepository(db),
		settingsRepo:     settingsRepo,
		credRepo:         credRepo,
		targetRepo:       repository.NewTargetRepository(db),
		groupsRepo:       repository.NewUserGroupRepository(db),
		customRepo:       repository.NewCustomMetricRepository(db),
		automationRepo:   repository.NewAutomationsRepository(db, transactor),
		quiRepo:          repository.NewQuiRepository(db),
		prowlarrRepo:     repository.NewProwlarrRepository(db, transactor),
		notificationRepo: repository.NewNotificationRepository(db),
		trackerEventRepo: repository.NewTrackerEventRepository(db),
	}

	a.events = NewEventBroker[domain.Event]()
	a.settings = NewSettingService(a.settingsRepo)
	a.jobs = NewJobsService(a.jobsRepo, cfg.minSyncFrequency)
	a.qui = NewQuiService(a.quiRepo, qui.NewQui(cfg.quiURL, cfg.quiKey))
	a.notif = NewNotificationService(a.notificationRepo, a.shoutrrr, a.events)
	a.custom = NewCustomMetricService(a.customRepo)
	a.trackers = NewTrackerService(a.trackerRepo, a.credRepo, registry, a.jobs, a.sourcesRepo, a.automationRepo, transactor)
	a.sources = NewSourcesService(a.sourcesRepo, a.dataPointRepo, a.settings, a.jobs, a.trackers, cfg.minSyncFrequency)
	a.groups = NewGroupService(a.groupsRepo)
	// 1ms per-host limit: the production 5s limiter would make every fake-upstream test slow.
	a.factory = NewClientFactory(registry, time.Millisecond, a.qui)
	a.creds = NewCredentialService(a.credRepo, a.trackers, a.factory)
	a.progression = NewProgressionService(a.trackers, a.dataPointRepo, a.custom)
	a.definitions = NewDefinitionService(registry, a.trackers, a.credRepo, a.factory)
	a.actions = NewTrackerActionService(a.trackers, a.credRepo, a.factory, registry)
	a.prowlarr = NewProwlarrService(a.prowlarrRepo, prowlarr.NewProwlarr(cfg.prowlarrURL, cfg.prowlarrKey), a.trackers, a.creds, registry, transactor)
	a.dispatcher = NewActionDispatcher(a.prowlarr, a.actions, a.notif)

	var dispatch domain.ActionDispatcher = a.dispatcher
	if cfg.recordActions {
		a.dispatched = &recordingDispatcher{}
		dispatch = a.dispatched
	}
	a.automations = NewAutomationService(a.automationRepo, dispatch, a.jobs, transactor)
	a.dispatcher.Register(a.automations)
	a.evaluator = NewEvaluatorService(a.automations, dispatch, a.dataPointRepo, a.trackerEventRepo, a.trackers)
	a.trackerEvents = NewTrackerEventService(a.trackerEventRepo, a.trackers, transactor, a.events, a.evaluator)
	a.dispatcher.Register(a.trackerEvents)
	a.targets = NewTargetService(a.targetRepo, a.progression, a.trackers, a.notif)
	a.dataPoints = NewDataPointService(a.dataPointRepo, a.trackers, a.evaluator, a.custom, a.settings, a.sources, a.transactor, a.targets)
	a.ingestion = NewIngestionService(a.trackers, a.dataPoints, a.evaluator, a.groups, a.trackerEvents, a.custom, a.targets, a.notif, a.sourcesRepo, a.sources, a.transactor, a.events)
	a.sync = NewSyncService(a.trackers, a.dataPoints, a.factory, a.ingestion, a.sourcesRepo, a.creds)
	// Update checks off: no test should reach GitHub. Tests that need them build their own.
	a.system = NewSystemService(false, "", "", time.Second, time.Hour)
	a.scheduler = NewSchedulerService(a.jobs, a.sync, a.evaluator, a.targets, a.automations, a.system, a.trackerEvents)
	return a
}

// seedTracker creates a tracker with url https://<slug>.example through the tracker service.
func (a *testApp) seedTracker(slug string, active bool) *domain.Tracker {
	a.t.Helper()
	return a.seedTrackerWithURL(slug, fmt.Sprintf("https://%s.example", strings.ToLower(slug)), active)
}

// seedTrackerWithURL creates a tracker through the tracker service. Every tracker needs a
// definition, so a minimal one (no steps or groups) is added when the slug has none yet.
func (a *testApp) seedTrackerWithURL(slug, url string, active bool) *domain.Tracker {
	a.t.Helper()
	if _, ok := a.registry.Find(slug); !ok {
		a.addDefinition(&domain.Definition{Slug: slug, Name: "tracker " + slug, DefaultURLs: []string{url}})
	}
	tr := &domain.Tracker{Name: "tracker " + slug, URL: url, Slug: slug, IsActive: active}
	if err := a.trackers.AddTracker(a.ctx, tr); err != nil {
		a.t.Fatalf("seed tracker %s: %v", slug, err)
	}
	return a.mustTracker(tr.Slug)
}

// seedTrackerWithoutDefinition stores a tracker straight in the database with no matching
// definition, as happens when a custom definition is removed after the tracker was added.
func (a *testApp) seedTrackerWithoutDefinition(slug string, active bool) *domain.Tracker {
	a.t.Helper()
	tr := &domain.Tracker{Name: "tracker " + slug, URL: "https://" + slug + ".example", Slug: slug, IsActive: active}
	if err := a.trackerRepo.Create(a.ctx, tr); err != nil {
		a.t.Fatalf("seed tracker %s: %v", slug, err)
	}
	return a.mustTracker(tr.Slug)
}

// mustTracker re-reads a tracker (with its definition attached) from the database.
func (a *testApp) mustTracker(slug string) *domain.Tracker {
	a.t.Helper()
	tr, err := a.trackers.GetTracker(a.ctx, slug)
	if err != nil {
		a.t.Fatalf("get tracker %s: %v", slug, err)
	}
	return tr
}

func (a *testApp) lastSync(trackerSlug string) time.Time {
	a.t.Helper()
	return a.mustTracker(trackerSlug).LastSync
}

// seedSource enables a source directly in the repository, without creating a sync job.
func (a *testApp) seedSource(trackerSlug string, source domain.DataSource, frequencySeconds int64) {
	a.t.Helper()
	if err := a.sourcesRepo.EnableSource(a.ctx, trackerSlug, source, frequencySeconds); err != nil {
		a.t.Fatalf("seed source %s for tracker %s: %v", source, trackerSlug, err)
	}
}

func (a *testApp) seedCreds(creds domain.Credentials) {
	a.t.Helper()
	if err := a.credRepo.Create(a.ctx, &creds); err != nil {
		a.t.Fatalf("seed creds for tracker %s: %v", creds.TrackerSlug, err)
	}
}

func (a *testApp) seedPoint(dp *domain.DataPoint) {
	a.t.Helper()
	if err := a.dataPointRepo.Create(a.ctx, dp); err != nil {
		a.t.Fatalf("seed point %+v: %v", dp.PK(), err)
	}
}

func (a *testApp) addDefinition(def *domain.Definition) {
	a.t.Helper()
	if err := a.registry.Add(def); err != nil {
		a.t.Fatalf("add definition %s: %v", def.Slug, err)
	}
}

// jobsFor returns every scheduled job whose payload names this tracker.
func (a *testApp) jobsFor(trackerSlug string) []*domain.Job {
	a.t.Helper()
	jobs, err := a.jobsRepo.GetJobs(a.ctx)
	if err != nil {
		a.t.Fatalf("get jobs: %v", err)
	}
	var out []*domain.Job
	for _, j := range jobs {
		if j.Payload["tracker_slug"] == trackerSlug {
			out = append(out, j)
		}
	}
	return out
}

func (a *testApp) rowCount(table, where string, args ...any) int {
	a.t.Helper()
	query := "SELECT COUNT(*) FROM " + table
	if where != "" {
		query += " WHERE " + where
	}
	var n int
	if err := a.db.QueryRow(query, args...).Scan(&n); err != nil {
		a.t.Fatalf("count %s: %v", table, err)
	}
	return n
}

// mutableTables are the tables an ingest or sync can touch; use with snapshotTables
// to assert that a rejected request changed nothing.
var mutableTables = []string{
	"data_points", "trackers", "tracker_custom_metrics", "user_group_events",
	"scheduled_jobs", "notifications", "targets", "automations_trackers",
}

// snapshotTables dumps every row of each table as sorted strings.
func (a *testApp) snapshotTables(tables ...string) map[string][]string {
	a.t.Helper()
	out := make(map[string][]string, len(tables))
	for _, table := range tables {
		rows, err := a.db.Query("SELECT * FROM " + table)
		if err != nil {
			a.t.Fatalf("snapshot %s: %v", table, err)
		}
		cols, err := rows.Columns()
		if err != nil {
			a.t.Fatalf("snapshot %s columns: %v", table, err)
		}
		var lines []string
		for rows.Next() {
			vals := make([]any, len(cols))
			dest := make([]any, len(cols))
			for i := range vals {
				dest[i] = &vals[i]
			}
			if err := rows.Scan(dest...); err != nil {
				a.t.Fatalf("snapshot %s scan: %v", table, err)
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
			a.t.Fatalf("snapshot %s rows: %v", table, err)
		}
		rows.Close()
		slices.Sort(lines)
		out[table] = lines
	}
	return out
}

func (a *testApp) assertTablesUnchanged(before map[string][]string) {
	a.t.Helper()
	tables := slices.Collect(maps.Keys(before))
	after := a.snapshotTables(tables...)
	for _, table := range tables {
		if !slices.Equal(before[table], after[table]) {
			a.t.Errorf("table %s changed\nbefore: %v\nafter:  %v", table, before[table], after[table])
		}
	}
}

// waitFor polls cond until it is true or the timeout passes; for work the scheduler
// starts in goroutines it gives us no handle on.
func waitFor(t *testing.T, timeout time.Duration, cond func() bool) bool {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if cond() {
			return true
		}
		time.Sleep(10 * time.Millisecond)
	}
	return cond()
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
func (a *testApp) newFakeSite(slug string, handler http.HandlerFunc) *fakeSite {
	a.t.Helper()
	if handler == nil {
		handler = respond(http.StatusOK, fakeStatsBody)
	}
	site := &fakeSite{}
	site.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		site.requests.Add(1)
		site.lastAPIKey.Store(r.Header.Get("X-Api-Key"))
		handler(w, r)
	}))
	a.t.Cleanup(site.srv.Close)

	site.def = &domain.Definition{
		Slug:        slug,
		Name:        "Fake " + slug,
		DefaultURLs: []string{site.srv.URL},
		Steps:       []domain.StepsDef{statsStep()},
	}
	a.addDefinition(site.def)
	site.tracker = a.seedTrackerWithURL(slug, site.srv.URL, true)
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

// TestHarness checks the wiring itself: a fake site, credentials and an enabled api
// source are enough for a manual sync to store a point.
func TestHarness(t *testing.T) {
	a := newTestApp(t)
	site := a.newFakeSite("fake", nil)
	a.seedCreds(domain.Credentials{TrackerSlug: site.tracker.Slug, APIKey: "secret-key"})
	a.seedSource(site.tracker.Slug, domain.APISource, 3600)

	if err := a.sync.SyncTrackerStats(a.ctx, site.tracker.Slug, domain.APISource); err != nil {
		t.Fatalf("sync: %v", err)
	}
	if got := site.requests.Load(); got != 1 {
		t.Errorf("upstream requests = %d, want 1", got)
	}
	if got := site.lastAPIKey.Load(); got != "secret-key" {
		t.Errorf("X-Api-Key = %v, want secret-key", got)
	}
	if n := a.rowCount("data_points", "tracker_slug = ? AND source = ? AND upload = 1000", site.tracker.Slug, domain.APISource); n != 1 {
		t.Errorf("stored api points with upload 1000 = %d, want 1", n)
	}
}
