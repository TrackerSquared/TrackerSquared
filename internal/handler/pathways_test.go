package handler

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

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
		"average_seedtime", "uploads", "bonus_points", "seeding", "snatched",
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
		filter, err := parseRouteFilter(filterRequest("to=B&exclude=upload,manual,snatched"))
		if err != nil {
			t.Fatalf("parseRouteFilter: %v", err)
		}
		if !slices.Equal(filter.ExcludeMetrics, []string{"upload", "manual", "snatched"}) {
			t.Errorf("ExcludeMetrics = %v, want [upload manual snatched]", filter.ExcludeMetrics)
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
