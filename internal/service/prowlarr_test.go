package service

import (
	"encoding/json"
	"errors"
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
