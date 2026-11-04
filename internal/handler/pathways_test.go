package handler

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

func filterRequest(query string) *http.Request {
	return httptest.NewRequest(http.MethodGet, "/api/pathways/routes?"+query, nil)
}

// exclude takes the requirement keys as the API spells them in a route's requirements, so
// a client can exclude whatever it is shown.
func TestParseRouteFilterExcludeAcceptsMetrics(t *testing.T) {
	keys := []string{
		"upload", "download", "seedsize", "ratio", "max_ratio", "account_age",
		"average_seedtime", "uploads", "bonus_points", "seeding", "snatches",
		"user_group", "manual",
	}
	for _, key := range keys {
		t.Run(key, func(t *testing.T) {
			filter, err := parseRouteFilter(filterRequest("to=B&exclude=" + key))
			if err != nil {
				t.Fatalf("parseRouteFilter(exclude=%s): %v, want accepted", key, err)
			}
			if !slices.Equal(filter.ExcludeMetrics, []string{key}) {
				t.Errorf("ExcludeMetrics = %v, want [%s]", filter.ExcludeMetrics, key)
			}
		})
	}

	t.Run("several", func(t *testing.T) {
		filter, err := parseRouteFilter(filterRequest("to=B&exclude=upload,manual,snatches"))
		if err != nil {
			t.Fatalf("parseRouteFilter: %v", err)
		}
		if !slices.Equal(filter.ExcludeMetrics, []string{"upload", "manual", "snatches"}) {
			t.Errorf("ExcludeMetrics = %v, want [upload manual snatches]", filter.ExcludeMetrics)
		}
	})
	t.Run("none", func(t *testing.T) {
		filter, err := parseRouteFilter(filterRequest("to=B"))
		if err != nil {
			t.Fatalf("parseRouteFilter: %v", err)
		}
		if len(filter.ExcludeMetrics) != 0 {
			t.Errorf("ExcludeMetrics = %v, want none", filter.ExcludeMetrics)
		}
	})
}

// A key the planner doesn't know would filter nothing, so it is refused rather than
// silently ignored.
func TestParseRouteFilterExcludeRejectsUnknownKeys(t *testing.T) {
	cases := []struct {
		name  string
		query string
	}{
		{"typo", "exclude=uplaod"},
		{"unknown among known", "exclude=upload,uplaod"},
		{"trailing comma", "exclude=upload,"},
		{"empty entry", "exclude=upload,,ratio"},
		{"wrong case", "exclude=Upload"},
		{"custom metric", "exclude=adoptions"},
		{"manual item itself", "exclude=manual:3%20profile%20links"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			filter, err := parseRouteFilter(filterRequest("to=B&" + tc.query))
			if !errors.Is(err, domain.ErrBadRequest) {
				t.Errorf("parseRouteFilter(%s) = %+v, %v; want ErrBadRequest", tc.query, filter, err)
			}
		})
	}
}

// The 400 says which key was wrong, so the client can show it.
func TestGetRoutesUnknownExcludeKeyNamesIt(t *testing.T) {
	h := &PathwaysHandler{}
	w := httptest.NewRecorder()
	h.getRoutes(w, filterRequest("to=B&exclude=upload,uplaod"))

	if w.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", w.Code)
	}
	if body := w.Body.String(); !strings.Contains(body, "uplaod") {
		t.Errorf("body = %q, want it to name the bad key %q", body, "uplaod")
	}
}

// avoid names trackers as the pathways dataset spells them. A name that isn't in the
// dataset would avoid nothing, so it is refused, and the 400 names it so the client can
// show it.
func TestPathwaysAvoidUnknownTracker(t *testing.T) {
	cases := []struct {
		name  string
		avoid string
		bad   string
	}{
		{"not in the dataset", "Nowhere", "Nowhere"},
		{"unknown among known", "Aither,Nowhere", "Nowhere"},
		{"misspelt", "Aithre", "Aithre"},
		{"wrong case", "aither", "aither"},
		{"definition casing of a dataset name", "SeedPool", "SeedPool"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newTestEnv(t)
			e.pathwaysMember("Aither")
			for _, path := range []string{"/api/pathways/routes?to=Anthelion&", "/api/pathways/joinable?"} {
				rec := e.do(http.MethodGet, path+"avoid="+tc.avoid, nil)
				assertStatus(t, rec, http.StatusBadRequest)
				if body := rec.Body.String(); !strings.Contains(body, tc.bad) {
					t.Errorf("%s: body = %q, want it to name %q", path, body, tc.bad)
				}
			}
		})
	}

	t.Run("empty entry", func(t *testing.T) {
		e := newTestEnv(t)
		e.pathwaysMember("Aither")
		for _, path := range []string{"/api/pathways/routes?to=Anthelion&", "/api/pathways/joinable?"} {
			for _, avoid := range []string{"Aither,", "Aither,,Seedpool"} {
				rec := e.do(http.MethodGet, path+"avoid="+avoid, nil)
				assertStatus(t, rec, http.StatusBadRequest)
			}
		}
	})
}

// Names in the dataset are accepted, including trackers renamed by trackerAliases.
func TestPathwaysAvoidKnownTrackers(t *testing.T) {
	e := newTestEnv(t)
	e.pathwaysMember("Aither")
	for _, path := range []string{"/api/pathways/routes?to=Anthelion&", "/api/pathways/joinable?"} {
		rec := e.do(http.MethodGet, path+"avoid=Seedpool,Retroflix,MyAnonaMouse", nil)
		assertStatus(t, rec, http.StatusOK)
	}
}

// Upstream's spelling of an aliased tracker isn't a tracker in the dataset, so avoiding
// it is an unknown tracker, not silently matched to the renamed one.
func TestPathwaysAvoidUpstreamNameRejected(t *testing.T) {
	e := newTestEnv(t)
	e.pathwaysMember("Aither")
	for _, path := range []string{"/api/pathways/routes?to=Anthelion&", "/api/pathways/joinable?"} {
		for _, name := range []string{"seedpool", "RetroFlix", "MyAnonamouse"} {
			rec := e.do(http.MethodGet, path+"avoid="+name, nil)
			assertStatus(t, rec, http.StatusBadRequest)
			if body := rec.Body.String(); !strings.Contains(body, name) {
				t.Errorf("%s avoid=%s: body = %q, want it to name %q", path, name, body, name)
			}
		}
	}
}

// A member tracker whose upstream name was aliased is a starting point under its
// definition's name, and avoid uses that same name.
func TestGetRoutesFromAliasedMember(t *testing.T) {
	e := newTestEnv(t)
	e.pathwaysMember("Seedpool")

	routesFrom := func(query string) []string {
		t.Helper()
		rec := e.do(http.MethodGet, "/api/pathways/routes?to=DarkPeers"+query, nil)
		assertStatus(t, rec, http.StatusOK)
		if rec.Code != http.StatusOK {
			return nil
		}
		var from []string
		for _, r := range decodeJSON[[]domain.FullRoute](t, rec) {
			from = append(from, r.Routes[0].From)
		}
		return from
	}

	if got := routesFrom(""); !slices.Equal(got, []string{"Seedpool"}) {
		t.Fatalf("routes to DarkPeers start from %v, want [Seedpool]", got)
	}
	if got := routesFrom("&avoid=Seedpool"); len(got) != 0 {
		t.Errorf("with avoid=Seedpool, routes to DarkPeers start from %v, want none", got)
	}
}

// pathwaysMember makes the user a member, joined today, of the tracker the pathways data
// calls name. Joining today leaves any account age requirement unmet, so routes have a cost.
func (e *testEnv) pathwaysMember(name string) {
	e.t.Helper()
	slug := strings.ToLower(strings.NewReplacer(" ", "", ".", "", "+", "").Replace(name))
	e.addDefinition(&domain.Definition{Slug: slug, Name: name, DefaultURLs: []string{"https://" + slug + ".example"}})
	tr := e.seedTracker(slug, true)
	tr.JoinDate = new(time.Now().UTC())
	if err := e.trackerRepo.Update(e.ctx, tr); err != nil {
		e.t.Fatalf("set join date for %s: %v", name, err)
	}
}

// A filter value that isn't true or false is refused, and the 400 says which parameter
// was wrong so the client can show it.
func TestParseRouteFilterBadBoolNamesParameter(t *testing.T) {
	for _, param := range []string{"active", "invite_forums_only"} {
		t.Run(param, func(t *testing.T) {
			_, err := parseRouteFilter(filterRequest("to=B&" + param + "=maybe"))
			if !errors.Is(err, domain.ErrBadRequest) {
				t.Fatalf("parseRouteFilter(%s=maybe) error = %v, want ErrBadRequest", param, err)
			}

			for _, path := range []string{"/api/pathways/routes?to=B&", "/api/pathways/joinable?"} {
				w := httptest.NewRecorder()
				r := httptest.NewRequest(http.MethodGet, path+param+"=maybe", nil)
				h := &PathwaysHandler{}
				if strings.Contains(path, "routes") {
					h.getRoutes(w, r)
				} else {
					h.getJoinable(w, r)
				}
				if w.Code != http.StatusBadRequest {
					t.Fatalf("%s: status = %d, want 400", path, w.Code)
				}
				if body := w.Body.String(); !strings.Contains(body, param) {
					t.Errorf("%s: body = %q, want it to name the parameter %q", path, body, param)
				}
			}
		})
	}
}

// A destination that isn't in the pathways data is not found.
func TestGetRoutesUnknownDestination(t *testing.T) {
	e := newTestEnv(t)
	e.pathwaysMember("Aither")

	rec := e.do(http.MethodGet, "/api/pathways/routes?to=Nowhere", nil)
	assertStatus(t, rec, http.StatusNotFound)
}

// A tracker that exists but has no route from any of the user's trackers is an empty
// list, not an error.
func TestGetRoutesKnownDestinationWithoutRoutes(t *testing.T) {
	cases := []struct {
		name string
		to   string
	}{
		// Bibliotik is in the data but no tracker invites to it.
		{"nothing invites to it", "Bibliotik"},
		// ReelFliX has invites in, but the user isn't in any tracker at all.
		{"user has no trackers", "ReelFliX"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newTestEnv(t)
			if tc.to == "Bibliotik" {
				e.pathwaysMember("Aither")
			}
			rec := e.do(http.MethodGet, "/api/pathways/routes?to="+tc.to, nil)
			assertStatus(t, rec, http.StatusOK)
			if rec.Code != http.StatusOK {
				return
			}
			if got := decodeJSON[[]domain.FullRoute](t, rec); len(got) != 0 {
				t.Errorf("routes to %s = %d routes, want none", tc.to, len(got))
			}
		})
	}
}

func TestGetTrackerUnknown(t *testing.T) {
	e := newTestEnv(t)
	rec := e.do(http.MethodGet, "/api/pathways/trackers/Nowhere", nil)
	assertStatus(t, rec, http.StatusNotFound)
}

// A failure reading the user's trackers is the server's fault, never a 404.
func TestPathwaysInternalErrors(t *testing.T) {
	paths := []string{
		"/api/pathways/routes?to=ReelFliX",
		"/api/pathways/trackers",
		"/api/pathways/trackers/Aither",
		"/api/pathways/joinable",
	}
	for _, path := range paths {
		t.Run(path, func(t *testing.T) {
			e := newTestEnv(t)
			e.pathwaysMember("Aither")
			e.db.Close()

			rec := e.do(http.MethodGet, path, nil)
			assertStatus(t, rec, http.StatusInternalServerError)
		})
	}
}

// byNameIgnoringCase orders tracker names as a person would read a list: a lower-case
// name like "nCore" sits among the N's, not after "Zenith".
func byNameIgnoringCase(a, b string) int {
	return cmp.Compare(strings.ToLower(a), strings.ToLower(b))
}

// /trackers comes back in the same order every time, sorted by name ignoring case.
func TestGetTrackersOrdered(t *testing.T) {
	e := newTestEnv(t)

	var first []string
	for i := range 5 {
		rec := e.do(http.MethodGet, "/api/pathways/trackers", nil)
		assertStatus(t, rec, http.StatusOK)
		var names []string
		for _, tr := range decodeJSON[[]domain.PathwayTracker](t, rec) {
			names = append(names, tr.Name)
		}
		if i == 0 {
			first = names
			if !slices.IsSortedFunc(names, byNameIgnoringCase) {
				t.Errorf("trackers are not sorted by name, ignoring case: %v", names)
			}
			continue
		}
		if !slices.Equal(names, first) {
			t.Fatalf("call %d returned a different order than call 1", i+1)
		}
	}
}

// /routes comes back in the same order every time: cheapest first, then by the tracker
// the route starts from (ignoring case).
func TestGetRoutesOrdered(t *testing.T) {
	e := newTestEnv(t)
	// All invite straight to ReelFliX, with a mix of requirements and so of costs.
	for _, name := range []string{"Redacted", "AlphaRatio", "BeyondHD", "AnimeBytes", "Orpheus", "Aither", "Blutopia", "Anthelion"} {
		e.pathwaysMember(name)
	}

	var first []string
	for i := range 5 {
		rec := e.do(http.MethodGet, "/api/pathways/routes?to=ReelFliX", nil)
		assertStatus(t, rec, http.StatusOK)
		routes := decodeJSON[[]domain.FullRoute](t, rec)
		if len(routes) < 2 {
			t.Fatalf("got %d routes, want several to compare", len(routes))
		}

		var got []string
		for _, r := range routes {
			got = append(got, fmt.Sprintf("%s (%g)", r.Routes[0].From, r.TotalCost))
		}
		if i == 0 {
			first = got
			sorted := slices.IsSortedFunc(routes, func(a, b domain.FullRoute) int {
				return cmp.Or(cmp.Compare(a.TotalCost, b.TotalCost), byNameIgnoringCase(a.Routes[0].From, b.Routes[0].From))
			})
			if !sorted {
				t.Errorf("routes are not sorted by cost then origin: %v", got)
			}
			continue
		}
		if !slices.Equal(got, first) {
			t.Fatalf("call %d returned %v, call 1 returned %v", i+1, got, first)
		}
	}
}

// /trackers/{name} sends the classes that can send invites, as a JSON list even when the
// pathways data records none.
func TestGetTrackerInviteGroups(t *testing.T) {
	e := newTestEnv(t)

	t.Run("tracker with invite classes", func(t *testing.T) {
		rec := e.do(http.MethodGet, "/api/pathways/trackers/Aither", nil)
		assertStatus(t, rec, http.StatusOK)
		body := decodeJSON[struct {
			InviteGroups []domain.UserGroup `json:"invite_groups"`
		}](t, rec)
		if len(body.InviteGroups) == 0 {
			t.Fatalf("invite_groups is empty for Aither; body: %s", rec.Body.String())
		}
		for _, g := range body.InviteGroups {
			if g.Name == "" {
				t.Errorf("invite group with no name: %+v", g)
			}
		}
	})

	t.Run("every tracker sends a list", func(t *testing.T) {
		rec := e.do(http.MethodGet, "/api/pathways/trackers", nil)
		assertStatus(t, rec, http.StatusOK)
		for _, tr := range decodeJSON[[]domain.PathwayTracker](t, rec) {
			rec := e.do(http.MethodGet, "/api/pathways/trackers/"+url.PathEscape(tr.Name), nil)
			assertStatus(t, rec, http.StatusOK)
			body := decodeJSON[map[string]json.RawMessage](t, rec)
			raw, ok := body["invite_groups"]
			if !ok || !strings.HasPrefix(string(raw), "[") {
				t.Errorf("%s: invite_groups = %s, want a JSON list", tr.Name, raw)
			}
		}
	})
}
