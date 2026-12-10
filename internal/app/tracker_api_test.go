package app

import (
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"net/http"
	"strings"
	"testing"
	"time"
)

func trackerBody(name, url, slug string) map[string]any {
	return map[string]any{"name": name, "url": url, "slug": slug, "is_active": true}
}

func TestCreateAndLookUpTracker(t *testing.T) {
	e := newTestEnv(t)
	e.addDefinition(&domain.Definition{Slug: "trk", Name: "Tracker", DefaultURLs: []string{"https://trk.example"}})
	rec := e.do(http.MethodPost, "/api/trackers", trackerBody("Tracker", "https://trk.example", "trk"))
	assertStatus(t, rec, http.StatusCreated)
	created := decodeJSON[domain.Tracker](t, rec)
	if created.Name != "Tracker" || created.URL != "https://trk.example" || created.Slug != "trk" || !created.IsActive {
		t.Fatalf("created = %+v", created)
	}

	rec = e.do(http.MethodGet, "/api/trackers/trk", nil)
	assertStatus(t, rec, http.StatusOK)
	if got := decodeJSON[domain.Tracker](t, rec); got.Slug != created.Slug {
		t.Errorf("GET /api/trackers/trk = tracker %s, want %s", got.Slug, created.Slug)
	}
	// Slugs are lowercase and compared exactly, so another casing is a different, unknown tracker.
	assertStatus(t, e.do(http.MethodGet, "/api/trackers/TRK", nil), http.StatusNotFound)
	rec = e.do(http.MethodGet, "/api/trackers", nil)
	assertStatus(t, rec, http.StatusOK)
	if list := decodeJSON[[]domain.Tracker](t, rec); len(list) != 1 || list[0].Slug != created.Slug {
		t.Errorf("list = %+v, want just the new tracker", list)
	}
	for _, key := range []string{"999", "NOPE"} {
		if rec := e.do(http.MethodGet, "/api/trackers/"+key, nil); rec.Code != http.StatusNotFound {
			t.Errorf("GET /api/trackers/%s = %d, want 404", key, rec.Code)
		}
	}
}

func TestListTrackersEmptyIsArray(t *testing.T) {
	e := newTestEnv(t)
	rec := e.do(http.MethodGet, "/api/trackers", nil)
	assertStatus(t, rec, http.StatusOK)
	if body := strings.TrimSpace(rec.Body.String()); body != "[]" {
		t.Errorf("B45: body = %s, want []", body)
	}
}

func TestCreateTrackerRejected(t *testing.T) {
	cases := []struct {
		name string
		body any
		want int
		// wantIn is a word the error message must contain, so the user knows what clashed
		wantIn string
		bug    string
		todo   string
	}{
		{"blank name", trackerBody("", "https://fresh.example", "fresh"), http.StatusBadRequest, "", "", ""},
		{"blank url", trackerBody("New", "", "fresh"), http.StatusBadRequest, "", "", ""},
		{"blank slug", trackerBody("New", "https://new.example", ""), http.StatusBadRequest, "", "", ""},
		// the slug is used in URLs (/trackers/<slug>, ingest, userscripts), so it must be URL-safe
		{"slug with space", trackerBody("New", "https://new.example", "new tracker"), http.StatusBadRequest, "slug", "", ""},
		{"slug with slash", trackerBody("New", "https://new.example", "new/tracker"), http.StatusBadRequest, "slug", "", ""},
		{"slug with query", trackerBody("New", "https://new.example", "new?x=1"), http.StatusBadRequest, "slug", "", ""},
		{"slug with dots", trackerBody("New", "https://new.example", ".."), http.StatusBadRequest, "slug", "", ""},
		// tracker slugs are definition slugs, so they follow the same lowercase-only rule
		{"uppercase slug", trackerBody("New", "https://fresh.example", "FRESH"), http.StatusBadRequest, "slug", "", ""},
		// /trackers/new is the add-tracker page, so no tracker can be called that
		{"reserved slug", trackerBody("New", "https://fresh.example", "new"), http.StatusBadRequest, "slug", "", ""},
		// every tracker is an instance of a definition; naming one that doesn't exist is a bad request
		{"no matching definition", trackerBody("Nodef", "https://nodef.example", "nodef"), http.StatusBadRequest, "definition", "", ""},
		{"unknown field", map[string]any{"name": "New", "url": "https://fresh.example", "slug": "fresh", "colour": "red"}, http.StatusBadRequest, "", "", ""},
		{"old abbr field", map[string]any{"name": "New", "url": "https://fresh.example", "abbr": "fresh", "is_active": true}, http.StatusBadRequest, "", "", ""},
		{"malformed json", `{"name":`, http.StatusBadRequest, "", "", ""},
		{"duplicate url", trackerBody("New", "https://one.example", "fresh"), http.StatusConflict, "url", "", ""},
		{"duplicate slug", trackerBody("New", "https://new.example", "one"), http.StatusConflict, "slug", "B54: ", ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if c.todo != "" {
				t.Skip(c.todo)
			}
			e := newTestEnv(t)
			e.seedTracker("one", true)
			e.addDefinition(&domain.Definition{Slug: "fresh", Name: "Fresh", DefaultURLs: []string{"https://fresh.example"}})
			before := e.snapshotTables("trackers")
			rec := e.do(http.MethodPost, "/api/trackers", c.body)
			if rec.Code != c.want {
				t.Errorf("%sstatus = %d, want %d", c.bug, rec.Code, c.want)
			}
			if c.wantIn != "" && !strings.Contains(strings.ToLower(rec.Body.String()), c.wantIn) {
				t.Errorf("%smessage %q doesn't mention the %s", c.bug, strings.TrimSpace(rec.Body.String()), c.wantIn)
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// B55: lookups are slug-only, so a numeric slug (which used to be read as an id, and
// would here have found the first tracker) finds its own tracker.
func TestNumericSlugIsUsable(t *testing.T) {
	e := newTestEnv(t)
	first := e.seedTracker("first", true)
	const slug = "1"
	e.addDefinition(&domain.Definition{Slug: slug, Name: "Numbers", DefaultURLs: []string{"https://numbers.example"}})
	rec := e.do(http.MethodPost, "/api/trackers", trackerBody("Numbers", "https://numbers.example", slug))
	assertStatus(t, rec, http.StatusCreated)

	rec = e.do(http.MethodGet, "/api/trackers/"+slug, nil)
	assertStatus(t, rec, http.StatusOK)
	if got := decodeJSON[domain.Tracker](t, rec); got.Slug != slug {
		t.Errorf("B55: GET /api/trackers/%s = tracker %q, want %q (not %q)", slug, got.Slug, slug, first.Slug)
	}
}

func TestPatchTracker(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	url := fmt.Sprintf("/api/trackers/%s", tr.Slug)
	rec := e.do(http.MethodPatch, url, map[string]any{"name": "Renamed"})
	if rec.Code < 200 || rec.Code > 299 {
		t.Fatalf("PATCH status = %d", rec.Code)
	}
	got := e.mustTracker(tr.Slug)
	if got.Name != "Renamed" || got.URL != tr.URL || got.Slug != tr.Slug || got.IsActive != tr.IsActive {
		t.Errorf("after PATCH = %+v, want only the name changed", got)
	}
}

func TestPatchTrackerRejected(t *testing.T) {
	cases := []struct {
		name   string
		body   any
		want   int
		wantIn string
		bug    string
		todo   string
	}{
		{"blank name", map[string]any{"name": ""}, http.StatusBadRequest, "", "", ""},
		{"blank url", map[string]any{"url": ""}, http.StatusBadRequest, "", "", ""},
		{"unknown field", map[string]any{"colour": "red"}, http.StatusBadRequest, "", "", ""},
		{"url of another tracker", map[string]any{"url": "https://two.example"}, http.StatusConflict, "url", "B54: ", ""},
		// the slug is the tracker's public handle (URLs, userscripts), so it can't be changed
		{"slug is fixed", map[string]any{"slug": "renamed"}, http.StatusBadRequest, "", "", ""},
		{"slug of another tracker", map[string]any{"slug": "two"}, http.StatusBadRequest, "", "", ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if c.todo != "" {
				t.Skip(c.todo)
			}
			e := newTestEnv(t)
			tr := e.seedTracker("one", true)
			e.seedTracker("two", true)
			before := e.snapshotTables("trackers")
			rec := e.do(http.MethodPatch, fmt.Sprintf("/api/trackers/%s", tr.Slug), c.body)
			if rec.Code != c.want {
				t.Errorf("%sstatus = %d, want %d", c.bug, rec.Code, c.want)
			}
			if c.wantIn != "" && !strings.Contains(strings.ToLower(rec.Body.String()), c.wantIn) {
				t.Errorf("%smessage %q doesn't mention the %s", c.bug, strings.TrimSpace(rec.Body.String()), c.wantIn)
			}
			e.assertTablesUnchanged(before)
		})
	}
	t.Run("unknown tracker", func(t *testing.T) {
		e := newTestEnv(t)
		if rec := e.do(http.MethodPatch, "/api/trackers/999", map[string]any{"name": "x"}); rec.Code != http.StatusNotFound {
			t.Errorf("status = %d, want 404", rec.Code)
		}
	})
}

func TestTrackerResponseHasCreatedAt(t *testing.T) {
	e := newTestEnv(t)
	e.addDefinition(&domain.Definition{Slug: "trk", Name: "Tracker", DefaultURLs: []string{"https://trk.example"}})
	before := time.Now().Add(-time.Second)
	rec := e.do(http.MethodPost, "/api/trackers", trackerBody("Tracker", "https://trk.example", "trk"))
	assertStatus(t, rec, http.StatusCreated)
	created := decodeJSON[domain.Tracker](t, rec)
	if created.CreatedAt.Before(before) || created.CreatedAt.After(time.Now().Add(time.Second)) {
		t.Fatalf("created_at = %v, want about now", created.CreatedAt)
	}

	rec = e.do(http.MethodGet, "/api/trackers/trk", nil)
	assertStatus(t, rec, http.StatusOK)
	if got := decodeJSON[domain.Tracker](t, rec); !got.CreatedAt.Equal(created.CreatedAt) {
		t.Errorf("GET created_at = %v, want %v", got.CreatedAt, created.CreatedAt)
	}
	rec = e.do(http.MethodGet, "/api/trackers", nil)
	assertStatus(t, rec, http.StatusOK)
	if list := decodeJSON[[]domain.Tracker](t, rec); len(list) != 1 || !list[0].CreatedAt.Equal(created.CreatedAt) {
		t.Errorf("list created_at = %+v, want %v", list, created.CreatedAt)
	}
}

func TestCreateTrackerRefusesCreatedAt(t *testing.T) {
	e := newTestEnv(t)
	e.addDefinition(&domain.Definition{Slug: "trk", Name: "Tracker", DefaultURLs: []string{"https://trk.example"}})
	body := trackerBody("Tracker", "https://trk.example", "trk")
	body["created_at"] = "2020-01-01T00:00:00Z"
	assertStatus(t, e.do(http.MethodPost, "/api/trackers", body), http.StatusBadRequest)
}
