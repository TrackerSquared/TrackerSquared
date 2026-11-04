package handler

import (
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"net/http"
	"strings"
	"testing"
)

func trackerBody(name, url, slug string) map[string]any {
	return map[string]any{"name": name, "url": url, "slug": slug, "is_active": true}
}

// TODO: GetTracker still accepts either a numeric id or a slug in the same path segment.
// Unskip once lookups are slug-only.
const getTrackerTODO = "TODO(get-tracker): numeric slugs collide with id lookups until GetTracker is slug-only"

func TestCreateAndLookUpTracker(t *testing.T) {
	e := newTestEnv(t)
	e.addDefinition(&domain.Definition{Slug: "trk", Name: "Tracker", DefaultURLs: []string{"https://trk.example"}})
	rec := e.do(http.MethodPost, "/api/trackers", trackerBody("Tracker", "https://trk.example", "trk"))
	assertStatus(t, rec, http.StatusCreated)
	created := decodeJSON[domain.Tracker](t, rec)
	if created.ID == 0 || created.Name != "Tracker" || created.URL != "https://trk.example" || created.Slug != "trk" || !created.IsActive {
		t.Fatalf("created = %+v", created)
	}

	for _, key := range []string{fmt.Sprint(created.ID), "TRK", "trk"} {
		rec := e.do(http.MethodGet, "/api/trackers/"+key, nil)
		assertStatus(t, rec, http.StatusOK)
		if got := decodeJSON[domain.Tracker](t, rec); got.ID != created.ID {
			t.Errorf("GET /api/trackers/%s = tracker %d, want %d", key, got.ID, created.ID)
		}
	}
	rec = e.do(http.MethodGet, "/api/trackers", nil)
	assertStatus(t, rec, http.StatusOK)
	if list := decodeJSON[[]domain.Tracker](t, rec); len(list) != 1 || list[0].ID != created.ID {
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

// B55: every tracker can be looked up by its slug, so a slug that reads as an id is
// either refused or still finds its own tracker.
func TestNumericSlugIsUsable(t *testing.T) {
	t.Skip(getTrackerTODO)
	e := newTestEnv(t)
	other := e.seedTracker("other", true)
	slug := fmt.Sprint(other.ID)
	rec := e.do(http.MethodPost, "/api/trackers", trackerBody("Numbers", "https://numbers.example", slug))
	if rec.Code == http.StatusBadRequest {
		return
	}
	assertStatus(t, rec, http.StatusCreated)
	created := decodeJSON[domain.Tracker](t, rec)
	rec = e.do(http.MethodGet, "/api/trackers/"+slug, nil)
	if got := decodeJSON[domain.Tracker](t, rec); got.ID != created.ID {
		t.Errorf("B55: GET /api/trackers/%s = tracker %d (%s), want the tracker with that slug (%d)", slug, got.ID, got.Slug, created.ID)
	}
}

func TestPatchTracker(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("one", true)
	url := fmt.Sprintf("/api/trackers/%d", tr.ID)
	rec := e.do(http.MethodPatch, url, map[string]any{"name": "Renamed"})
	if rec.Code < 200 || rec.Code > 299 {
		t.Fatalf("PATCH status = %d", rec.Code)
	}
	got := e.mustTracker(tr.ID)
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
			rec := e.do(http.MethodPatch, fmt.Sprintf("/api/trackers/%d", tr.ID), c.body)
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
