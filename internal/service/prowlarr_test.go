package service

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// prowlarrIDs returns the tracker's linked indexer ids, sorted.
func (a *testApp) prowlarrIDs(slug string) []int64 {
	a.t.Helper()
	got, err := a.prowlarr.GetTrackerIndexers(a.ctx, slug)
	if err != nil {
		a.t.Fatalf("GetTrackerIndexers(%s): %v", slug, err)
	}
	return slices.Sorted(slices.Values(got.ProwlarrIDs))
}

func TestProwlarrPutTrackerReplacesLinks(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("one", true)
	if err := a.prowlarr.AddTracker(a.ctx, tr.Slug, []int64{1, 2}); err != nil {
		t.Fatalf("AddTracker: %v", err)
	}

	if err := a.prowlarr.PutTracker(a.ctx, tr.Slug, []int64{3, 4}); err != nil {
		t.Fatalf("PutTracker: %v", err)
	}
	if got := a.prowlarrIDs(tr.Slug); !slices.Equal(got, []int64{3, 4}) {
		t.Errorf("ids = %v, want [3 4]", got)
	}
}

func TestProwlarrPutTrackerWithNoExistingLinks(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("one", true)

	if err := a.prowlarr.PutTracker(a.ctx, tr.Slug, []int64{5}); err != nil {
		t.Fatalf("PutTracker: %v", err)
	}
	if got := a.prowlarrIDs(tr.Slug); !slices.Equal(got, []int64{5}) {
		t.Errorf("ids = %v, want [5]", got)
	}
}

func TestProwlarrPutTrackerEmptyClearsLinks(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("one", true)
	if err := a.prowlarr.AddTracker(a.ctx, tr.Slug, []int64{1, 2}); err != nil {
		t.Fatalf("AddTracker: %v", err)
	}

	if err := a.prowlarr.PutTracker(a.ctx, tr.Slug, []int64{}); err != nil {
		t.Fatalf("PutTracker: %v", err)
	}
	if got := a.prowlarrIDs(tr.Slug); len(got) != 0 {
		t.Errorf("ids = %v, want none", got)
	}
}

// A replace that fails part way must leave the old links in place, not delete them.
func TestProwlarrPutTrackerFailureKeepsOldLinks(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("one", true)
	if err := a.prowlarr.AddTracker(a.ctx, tr.Slug, []int64{1, 2}); err != nil {
		t.Fatalf("AddTracker: %v", err)
	}

	// The repeated id makes the insert fail after the delete has run.
	if err := a.prowlarr.PutTracker(a.ctx, tr.Slug, []int64{3, 3}); err == nil {
		t.Fatal("PutTracker with a repeated id: want an error, got nil")
	}
	if got := a.prowlarrIDs(tr.Slug); !slices.Equal(got, []int64{1, 2}) {
		t.Errorf("after failed PutTracker ids = %v, want [1 2] unchanged", got)
	}
}

// Replacing one tracker's links leaves other trackers' links alone.
func TestProwlarrPutTrackerLeavesOtherTrackers(t *testing.T) {
	a := newTestApp(t)
	one, two := a.seedTracker("one", true), a.seedTracker("two", true)
	if err := a.prowlarr.AddTracker(a.ctx, one.Slug, []int64{1}); err != nil {
		t.Fatalf("AddTracker(one): %v", err)
	}
	if err := a.prowlarr.AddTracker(a.ctx, two.Slug, []int64{1, 7}); err != nil {
		t.Fatalf("AddTracker(two): %v", err)
	}

	if err := a.prowlarr.PutTracker(a.ctx, one.Slug, []int64{9}); err != nil {
		t.Fatalf("PutTracker: %v", err)
	}
	if got := a.prowlarrIDs(two.Slug); !slices.Equal(got, []int64{1, 7}) {
		t.Errorf("tracker two ids = %v, want [1 7]", got)
	}
}

// fakeProwlarr serves body as Prowlarr's GET /api/v1/indexer.
func fakeProwlarr(t *testing.T, body string) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.URL.Path != "/api/v1/indexer" {
			t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		io.WriteString(w, body)
	}))
	t.Cleanup(srv.Close)
	return srv
}

// importCandidates calls GetImportCandidates, turning a panic into a test failure so
// the rest of the package still runs.
func (a *testApp) importCandidates() (got []*domain.ImportCandidate, err error) {
	a.t.Helper()
	defer func() {
		if r := recover(); r != nil {
			a.t.Fatalf("GetImportCandidates panicked: %v", r)
		}
	}()
	return a.prowlarr.GetImportCandidates(a.ctx)
}

// Shaped like Prowlarr's GET /api/v1/indexer: indexerUrls lists every URL the tracker
// answers on, the baseUrl setting is the one the user picked, and an unset setting
// has no value.
const importIndexersJSON = `[
	{
		"id": 3,
		"name": "Alpha",
		"enable": true,
		"definitionName": "alpha",
		"indexerUrls": ["https://alpha.example/"],
		"fields": [
			{"name": "baseUrl", "value": "https://alpha.example/"},
			{"name": "apikey", "value": "alpha-secret"}
		]
	},
	{
		"id": 4,
		"name": "Beta Mirror",
		"enable": false,
		"definitionName": "beta",
		"indexerUrls": ["https://beta-mirror.example/", "https://beta.example/"],
		"fields": [
			{"name": "baseUrl", "value": "https://beta.example/"},
			{"name": "apikey", "value": "beta-secret"}
		]
	},
	{
		"id": 5,
		"name": "Unknown",
		"definitionName": "unknown",
		"indexerUrls": ["https://unknown.example/"],
		"fields": [
			{"name": "baseUrl", "value": "https://unknown.example/"},
			{"name": "apikey"}
		]
	}
]`

func TestProwlarrImportCandidates(t *testing.T) {
	srv := fakeProwlarr(t, importIndexersJSON)
	a := newTestApp(t, withProwlarr(srv.URL, "key"))
	a.addDefinition(&domain.Definition{Slug: "alpha", Name: "Alpha", DefaultURLs: []string{"https://alpha.example"}})
	a.addDefinition(&domain.Definition{Slug: "beta", Name: "Beta", DefaultURLs: []string{"https://beta.example"}})

	got, err := a.importCandidates()
	if err != nil {
		t.Fatalf("GetImportCandidates: %v", err)
	}
	byID := map[int64]*domain.ImportCandidate{}
	for _, c := range got {
		byID[c.ProwlarrID] = c
	}

	t.Run("matched by url", func(t *testing.T) {
		c := byID[3]
		if c == nil {
			t.Fatalf("indexer 3 missing from %+v", got)
		}
		if c.Name != "Alpha" || c.Slug == nil || *c.Slug != "alpha" {
			t.Errorf("candidate = %+v (slug %v), want Alpha matched to alpha", c, c.Slug)
		}
		if !c.Credentials.APIKey {
			t.Errorf("credentials_present = %+v, want api key present", c.Credentials)
		}
		if c.Credentials.Username || c.Credentials.Password || c.Credentials.Cookies {
			t.Errorf("credentials_present = %+v, only the api key was set", c.Credentials)
		}
	})

	t.Run("enabled follows prowlarr", func(t *testing.T) {
		if byID[3] == nil || byID[4] == nil {
			t.Fatalf("indexers 3 and 4 missing from %+v", got)
		}
		if !byID[3].Enabled {
			t.Errorf("indexer 3 enabled = false, want true as in Prowlarr")
		}
		if byID[4].Enabled {
			t.Errorf("indexer 4 enabled = true, want false as in Prowlarr")
		}
	})

	// The URL the user picked in Prowlarr decides the match, not the first one listed.
	t.Run("matched by the chosen url", func(t *testing.T) {
		c := byID[4]
		if c == nil {
			t.Fatalf("indexer 4 missing from %+v", got)
		}
		if c.Slug == nil || *c.Slug != "beta" {
			t.Errorf("slug = %v, want beta", c.Slug)
		}
	})

	t.Run("unmatched is listed without a slug", func(t *testing.T) {
		c := byID[5]
		if c == nil {
			t.Fatalf("indexer 5 missing from %+v", got)
		}
		if c.Slug != nil {
			t.Errorf("slug = %q, want nil", *c.Slug)
		}
		if c.Credentials.APIKey {
			t.Errorf("an unset api key reported as present")
		}
	})

	t.Run("no secrets in the response", func(t *testing.T) {
		out, err := json.Marshal(got)
		if err != nil {
			t.Fatalf("marshal: %v", err)
		}
		if strings.Contains(string(out), "secret") {
			t.Errorf("candidates contain a secret: %s", out)
		}
	})
}

func TestProwlarrImportCandidatesNotConfigured(t *testing.T) {
	a := newTestApp(t)
	if _, err := a.importCandidates(); !errors.Is(err, domain.ErrNotConfigured) {
		t.Errorf("err = %v, want ErrNotConfigured", err)
	}
}

// importIndexerListJSON is Prowlarr's indexer list for the import tests: two indexers
// for one tracker (as with "Aither" and "Aither - FL"), one with no API key, one for
// another tracker and one matching no definition. alphaURL is the fake alpha site,
// so its API key can be tested.
func importIndexerListJSON(alphaURL string) string {
	return fmt.Sprintf(`[
	{
		"id": 10,
		"name": "Alpha",
		"indexerUrls": ["%[1]s/"],
		"fields": [
			{"name": "baseUrl", "value": "%[1]s/"},
			{"name": "apikey", "value": "alpha-secret"}
		]
	},
	{
		"id": 11,
		"name": "Alpha - FL",
		"indexerUrls": ["%[1]s/"],
		"fields": [
			{"name": "baseUrl", "value": "%[1]s/"},
			{"name": "apikey", "value": "alpha-secret"}
		]
	},
	{
		"id": 20,
		"name": "Keyless",
		"indexerUrls": ["https://keyless.example/"],
		"fields": [
			{"name": "baseUrl", "value": "https://keyless.example/"},
			{"name": "apikey"}
		]
	},
	{
		"id": 30,
		"name": "Beta",
		"indexerUrls": ["https://beta.example/"],
		"fields": [
			{"name": "baseUrl", "value": "https://beta.example/"},
			{"name": "apikey", "value": "beta-secret"}
		]
	},
	{
		"id": 40,
		"name": "Nowhere",
		"indexerUrls": ["https://nowhere.example/"],
		"fields": [{"name": "baseUrl", "value": "https://nowhere.example/"}]
	}
]`, alphaURL)
}

// newImportApp is a test app pointed at a fake Prowlarr, with a fake alpha tracker
// site (so a credentials test can pass) and definitions for alpha, keyless and beta.
// No tracker exists yet.
func newImportApp(t *testing.T) *testApp {
	t.Helper()
	return newImportAppWithSite(t, respond(http.StatusOK, fakeStatsBody))
}

// newImportAppWithSite is newImportApp with the fake alpha site answering with site.
func newImportAppWithSite(t *testing.T, site http.HandlerFunc) *testApp {
	t.Helper()
	siteSrv := httptest.NewServer(site)
	t.Cleanup(siteSrv.Close)
	srv := fakeProwlarr(t, importIndexerListJSON(siteSrv.URL))
	a := newTestApp(t, withProwlarr(srv.URL, "key"))
	for _, def := range []*domain.Definition{
		{Slug: "alpha", Name: "Alpha", DefaultURLs: []string{siteSrv.URL}},
		{Slug: "keyless", Name: "Keyless", DefaultURLs: []string{"https://keyless.example"}},
		{Slug: "beta", Name: "Beta", DefaultURLs: []string{"https://beta.example"}},
	} {
		def.Steps = []domain.StepsDef{statsStep()}
		a.addDefinition(def)
	}
	return a
}

// assertNoTracker checks a failed import left nothing behind.
func (a *testApp) assertNoTracker(slug string) {
	a.t.Helper()
	if _, err := a.trackers.GetTracker(a.ctx, slug); !errors.Is(err, domain.ErrNotFound) {
		a.t.Errorf("tracker %s exists after a failed import (err = %v)", slug, err)
	}
	if ids, err := a.prowlarr.GetTrackerIndexers(a.ctx, slug); err == nil && len(ids.ProwlarrIDs) > 0 {
		a.t.Errorf("tracker %s has links %v after a failed import", slug, ids.ProwlarrIDs)
	}
}

func TestProwlarrImportCreatesTracker(t *testing.T) {
	a := newImportApp(t)

	tr, status, err := a.prowlarr.ImportIndexer(a.ctx, "alpha", []int64{10, 11})
	if err != nil {
		t.Fatalf("ImportIndexer: %v", err)
	}
	if status != "saved" {
		t.Errorf("credential status = %q, want saved", status)
	}
	if tr.Name != "Alpha" {
		t.Errorf("name = %q, want the definition's name", tr.Name)
	}
	if tr.Slug != "alpha" {
		t.Errorf("slug = %q, want alpha", tr.Slug)
	}
	stored := a.mustTracker("alpha")
	// Imported inactive: the add-tracker wizard activates it on Finish, and
	// deletes it if the user cancels.
	if stored.URL == "" || stored.IsActive {
		t.Errorf("stored tracker = %+v, want a URL and inactive", stored)
	}
	if got := a.prowlarrIDs("alpha"); !slices.Equal(got, []int64{10, 11}) {
		t.Errorf("linked ids = %v, want [10 11]", got)
	}
	creds, err := a.credRepo.GetByTrackerSlug(a.ctx, "alpha")
	if err != nil {
		t.Fatalf("credentials: %v", err)
	}
	if creds.APIKey != "alpha-secret" {
		t.Errorf("api key = %q, want Prowlarr's", creds.APIKey)
	}
}

// Import is meant to work when Prowlarr has no usable key: the tracker is created
// and linked, and the user adds credentials afterwards.
// A repeated ID is the same indexer: it's linked once, not reported missing.
func TestProwlarrImportRepeatedID(t *testing.T) {
	a := newImportApp(t)

	if _, _, err := a.prowlarr.ImportIndexer(a.ctx, "alpha", []int64{10, 11, 10}); err != nil {
		t.Fatalf("ImportIndexer: %v", err)
	}
	if got := a.prowlarrIDs("alpha"); !slices.Equal(got, []int64{10, 11}) {
		t.Errorf("linked ids = %v, want [10 11]", got)
	}
}

func TestProwlarrImportWithoutAPIKey(t *testing.T) {
	a := newImportApp(t)

	_, status, err := a.prowlarr.ImportIndexer(a.ctx, "keyless", []int64{20})
	if err != nil {
		t.Fatalf("ImportIndexer: %v", err)
	}
	if status != "missing" {
		t.Errorf("credential status = %q, want missing", status)
	}
	a.mustTracker("keyless")
	if got := a.prowlarrIDs("keyless"); !slices.Equal(got, []int64{20}) {
		t.Errorf("linked ids = %v, want [20]", got)
	}
	if _, err := a.credRepo.GetByTrackerSlug(a.ctx, "keyless"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("credentials err = %v, want none saved", err)
	}
}

// A key the tracker refuses doesn't undo the import: the tracker is created and
// linked, nothing is saved, and the status says the key was rejected.
func TestProwlarrImportKeyRejected(t *testing.T) {
	a := newImportAppWithSite(t, respond(http.StatusUnauthorized, `{}`))

	_, status, err := a.prowlarr.ImportIndexer(a.ctx, "alpha", []int64{10})
	if err != nil {
		t.Fatalf("ImportIndexer: %v", err)
	}
	if status != "rejected" {
		t.Errorf("credential status = %q, want rejected", status)
	}
	a.mustTracker("alpha")
	if got := a.prowlarrIDs("alpha"); !slices.Equal(got, []int64{10}) {
		t.Errorf("linked ids = %v, want [10]", got)
	}
	if _, err := a.credRepo.GetByTrackerSlug(a.ctx, "alpha"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("credentials err = %v, want none saved", err)
	}
}

func TestProwlarrImportRejected(t *testing.T) {
	cases := []struct {
		name    string
		slug    string
		ids     []int64
		wantErr error
		// checkSlugs are the trackers that must not exist afterwards.
		checkSlugs []string
	}{
		// The client names the tracker; indexers for another one are an error, not a
		// silent switch to the indexers' tracker.
		{"slug disagrees with indexers", "beta", []int64{10}, domain.ErrBadRequest, []string{"alpha", "beta"}},
		{"indexers for two trackers", "alpha", []int64{10, 30}, domain.ErrBadRequest, []string{"alpha", "beta"}},
		// Every id asked for must exist in Prowlarr; none is linked if one doesn't.
		{"unknown indexer id", "alpha", []int64{10, 999}, domain.ErrNotFound, []string{"alpha"}},
		{"only an unknown indexer id", "alpha", []int64{999}, domain.ErrNotFound, []string{"alpha"}},
		{"no definition for the indexer", "alpha", []int64{40}, domain.ErrBadRequest, []string{"alpha"}},
		// An indexer that matches no definition can't be slipped in with ones that do.
		{"unmatched indexer alongside a matched one", "alpha", []int64{10, 40}, domain.ErrBadRequest, []string{"alpha"}},
		{"unknown slug", "nope", []int64{10}, domain.ErrBadRequest, []string{"alpha", "nope"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a := newImportApp(t)
			_, _, err := a.prowlarr.ImportIndexer(a.ctx, c.slug, c.ids)
			if !errors.Is(err, c.wantErr) {
				t.Errorf("err = %v, want %v", err, c.wantErr)
			}
			for _, s := range c.checkSlugs {
				a.assertNoTracker(s)
			}
		})
	}
}

// Importing a tracker that already exists is a conflict and leaves it as it was.
func TestProwlarrImportExistingTracker(t *testing.T) {
	a := newImportApp(t)
	a.seedTrackerWithURL("alpha", a.mustDefinition("alpha").DefaultURLs[0], true)
	if err := a.prowlarr.AddTracker(a.ctx, "alpha", []int64{5}); err != nil {
		t.Fatalf("AddTracker: %v", err)
	}

	_, _, err := a.prowlarr.ImportIndexer(a.ctx, "alpha", []int64{10})
	if !errors.Is(err, domain.ErrConflict) {
		t.Errorf("err = %v, want ErrConflict", err)
	}
	if got := a.prowlarrIDs("alpha"); !slices.Equal(got, []int64{5}) {
		t.Errorf("linked ids = %v, want the existing [5]", got)
	}
}

func TestProwlarrImportNotConfigured(t *testing.T) {
	a := newTestApp(t)
	if _, _, err := a.prowlarr.ImportIndexer(a.ctx, "alpha", []int64{1}); !errors.Is(err, domain.ErrNotConfigured) {
		t.Errorf("err = %v, want ErrNotConfigured", err)
	}
}

func (a *testApp) mustDefinition(slug string) *domain.Definition {
	a.t.Helper()
	def, ok := a.registry.Find(slug)
	if !ok {
		a.t.Fatalf("no definition %s", slug)
	}
	return def
}
