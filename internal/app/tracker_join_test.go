package app

import (
	"net/http"
	"strings"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

func joinBody(method, from, note string) map[string]any {
	j := map[string]any{}
	if method != "" {
		j["method"] = method
	}
	if from != "" {
		j["from"] = from
	}
	if note != "" {
		j["note"] = note
	}
	return j
}

func (e *testEnv) storedJoin(slug string) string {
	e.t.Helper()
	rec := e.do(http.MethodGet, "/api/trackers/"+slug, nil)
	assertStatus(e.t, rec, http.StatusOK)
	return joinJSON(decodeJSON[domain.Tracker](e.t, rec).Join)
}

func joinJSON(j domain.Join) string {
	s := func(p *string) string {
		if p == nil {
			return "<nil>"
		}
		return *p
	}
	m := "<nil>"
	if j.Method != nil {
		m = string(*j.Method)
	}
	return m + "|" + s(j.From) + "|" + s(j.Note)
}

// A join sent on create is stored and returned by create, get and list.
func TestCreateTrackerWithJoin(t *testing.T) {
	e := newTestEnv(t)
	e.addDefinition(&domain.Definition{Slug: "trk", Name: "Tracker", DefaultURLs: []string{"https://trk.example"}})
	body := trackerBody("Tracker", "https://trk.example", "trk")
	body["join"] = joinBody("invite", "red", "from a friend")

	rec := e.do(http.MethodPost, "/api/trackers", body)
	assertStatus(t, rec, http.StatusCreated)
	const want = "invite|red|from a friend"
	if got := joinJSON(decodeJSON[domain.Tracker](t, rec).Join); got != want {
		t.Errorf("create response join = %s, want %s", got, want)
	}
	if got := e.storedJoin("trk"); got != want {
		t.Errorf("GET join = %s, want %s", got, want)
	}
	rec = e.do(http.MethodGet, "/api/trackers", nil)
	assertStatus(t, rec, http.StatusOK)
	if list := decodeJSON[[]domain.Tracker](t, rec); len(list) != 1 || joinJSON(list[0].Join) != want {
		t.Errorf("list = %+v, want one tracker with join %s", list, want)
	}
}

// Without a join the tracker's join is unknown, and the response always has the same shape.
func TestCreateTrackerWithoutJoinIsUnknown(t *testing.T) {
	e := newTestEnv(t)
	e.addDefinition(&domain.Definition{Slug: "trk", Name: "Tracker", DefaultURLs: []string{"https://trk.example"}})
	assertStatus(t, e.do(http.MethodPost, "/api/trackers", trackerBody("Tracker", "https://trk.example", "trk")), http.StatusCreated)

	rec := e.do(http.MethodGet, "/api/trackers/trk", nil)
	assertStatus(t, rec, http.StatusOK)
	if !strings.Contains(rec.Body.String(), `"join":{"method":null,"from":null,"note":null}`) {
		t.Errorf("GET body = %s, want a join object of nulls", rec.Body.String())
	}
}

// PATCH without join leaves it alone; a join object replaces all three fields; {} clears it.
func TestPatchTrackerJoin(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("trk", true)

	patch := func(body map[string]any) {
		t.Helper()
		assertStatus(t, e.do(http.MethodPatch, "/api/trackers/trk", body), http.StatusOK)
	}

	patch(map[string]any{"join": joinBody("invite", "red", "from a friend")})
	if got, want := e.storedJoin("trk"), "invite|red|from a friend"; got != want {
		t.Errorf("after setting = %s, want %s", got, want)
	}

	patch(map[string]any{"name": "Renamed"})
	if got, want := e.storedJoin("trk"), "invite|red|from a friend"; got != want {
		t.Errorf("after a PATCH without join = %s, want %s", got, want)
	}

	patch(map[string]any{"join": joinBody("recruitment", "ops", "")})
	if got, want := e.storedJoin("trk"), "recruitment|ops|<nil>"; got != want {
		t.Errorf("after replacing = %s, want %s (fields not sent are cleared)", got, want)
	}

	patch(map[string]any{"join": map[string]any{}})
	if got, want := e.storedJoin("trk"), "<nil>|<nil>|<nil>"; got != want {
		t.Errorf("after {} = %s, want %s", got, want)
	}
}

// A source that isn't one of the user's trackers is allowed.
func TestPatchTrackerJoinFromUntrackedSlug(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("trk", true)
	assertStatus(t, e.do(http.MethodPatch, "/api/trackers/trk", map[string]any{"join": joinBody("invite", "long-dead", "")}), http.StatusOK)
	if got, want := e.storedJoin("trk"), "invite|long-dead|<nil>"; got != want {
		t.Errorf("join = %s, want %s", got, want)
	}
}

// Invalid joins are a 400 on both create and update, and change nothing.
func TestInvalidTrackerJoinIsBadRequest(t *testing.T) {
	cases := []struct {
		name string
		join func(self string) any
	}{
		{"unknown method", func(string) any { return joinBody("seedbox", "", "") }},
		{"source with interview", func(string) any { return joinBody("interview", "red", "") }},
		{"source without a method", func(string) any { return joinBody("", "red", "") }},
		{"malformed source", func(string) any { return joinBody("invite", "Not A Slug", "") }},
		{"source is the tracker itself", func(self string) any { return joinBody("invite", self, "") }},
		{"empty note", func(string) any { return map[string]any{"method": "other", "note": ""} }},
		{"empty source", func(string) any { return map[string]any{"method": "invite", "from": ""} }},
		{"unknown field", func(string) any { return map[string]any{"methd": "invite"} }},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			e.seedTracker("trk", true)
			e.addDefinition(&domain.Definition{Slug: "new-trk", Name: "New", DefaultURLs: []string{"https://new.example"}})

			assertStatus(t, e.do(http.MethodPatch, "/api/trackers/trk", map[string]any{"join": c.join("trk")}), http.StatusBadRequest)
			if got := e.storedJoin("trk"); got != "<nil>|<nil>|<nil>" {
				t.Errorf("join after a rejected PATCH = %s, want it unchanged", got)
			}

			body := trackerBody("New", "https://new.example", "new-trk")
			body["join"] = c.join("new-trk")
			assertStatus(t, e.do(http.MethodPost, "/api/trackers", body), http.StatusBadRequest)
			if n := e.rowCount("trackers", "slug = ?", "new-trk"); n != 0 {
				t.Errorf("tracker with an invalid join was created")
			}
		})
	}
}

// A join that would close a loop is a 400, whether it comes from a PATCH or from adding the
// tracker a child already points at.
func TestTrackerJoinCycleIsBadRequest(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("a", true)
	e.seedTracker("b", true)
	assertStatus(t, e.do(http.MethodPatch, "/api/trackers/b", map[string]any{"join": joinBody("invite", "a", "")}), http.StatusOK)
	assertStatus(t, e.do(http.MethodPatch, "/api/trackers/a", map[string]any{"join": joinBody("invite", "c", "")}), http.StatusOK)

	assertStatus(t, e.do(http.MethodPatch, "/api/trackers/a", map[string]any{"join": joinBody("invite", "b", "")}), http.StatusBadRequest)
	if got, want := e.storedJoin("a"), "invite|c|<nil>"; got != want {
		t.Errorf("a join after a rejected loop = %s, want %s", got, want)
	}

	e.addDefinition(&domain.Definition{Slug: "c", Name: "C", DefaultURLs: []string{"https://c.example"}})
	body := trackerBody("C", "https://c.example", "c")
	body["join"] = joinBody("recruitment", "b", "")
	assertStatus(t, e.do(http.MethodPost, "/api/trackers", body), http.StatusBadRequest)
	if n := e.rowCount("trackers", "slug = ?", "c"); n != 0 {
		t.Errorf("tracker closing a loop was created")
	}
}

// Deleting a tracker leaves the trackers that joined from it pointing at its slug.
func TestDeleteTrackerKeepsChildrensJoin(t *testing.T) {
	e := newTestEnv(t)
	e.seedTracker("parent", true)
	e.seedTracker("child", true)
	assertStatus(t, e.do(http.MethodPatch, "/api/trackers/child", map[string]any{"join": joinBody("invite", "parent", "")}), http.StatusOK)

	assertStatus(t, e.do(http.MethodDelete, "/api/trackers/parent", nil), http.StatusNoContent)
	if got, want := e.storedJoin("child"), "invite|parent|<nil>"; got != want {
		t.Errorf("child join after deleting its parent = %s, want %s", got, want)
	}
}
