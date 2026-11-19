package app

import (
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"
)

type filterEnv struct {
	*testEnv
	t1, t2 string
}

func newFilterEnv(t *testing.T) *filterEnv {
	e := newTestEnv(t)
	return &filterEnv{testEnv: e, t1: e.seedTracker("one", true).Slug, t2: e.seedTracker("two", true).Slug}
}

func (e *filterEnv) list(query string) []domain.DataPoint {
	e.t.Helper()
	rec := e.do(http.MethodGet, "/api/data?"+query, nil)
	assertStatus(e.t, rec, http.StatusOK)
	return decodeJSON[[]domain.DataPoint](e.t, rec)
}

func (e *filterEnv) count(query string) int {
	e.t.Helper()
	rec := e.do(http.MethodGet, "/api/data/count?"+query, nil)
	assertStatus(e.t, rec, http.StatusOK)
	return decodeJSON[struct {
		Count int `json:"count"`
	}](e.t, rec).Count
}

func q(kv ...string) string {
	v := url.Values{}
	for i := 0; i < len(kv); i += 2 {
		v.Set(kv[i], kv[i+1])
	}
	return v.Encode()
}

func rfc(ts time.Time) string { return ts.UTC().Format(time.RFC3339) }

func uploads(points []domain.DataPoint) []int64 {
	out := []int64{}
	for _, p := range points {
		if p.Upload == nil {
			out = append(out, -1)
			continue
		}
		out = append(out, *p.Upload)
	}
	return out
}

var filterBase = time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)

func TestDataFilterFromToInclusive(t *testing.T) {
	e := newFilterEnv(t)
	for i, off := range []time.Duration{-time.Second, 0, time.Hour, time.Hour + time.Second} {
		e.seedPoint(point(e.t1, filterBase.Add(off), domain.APISource, int64(i)))
	}
	got := e.list(q("from", rfc(filterBase), "to", rfc(filterBase.Add(time.Hour)), "order", "ASC"))
	if u := uploads(got); !slices.Equal(u, []int64{1, 2}) {
		t.Errorf("uploads = %v, want [1 2]", u)
	}
}

func TestDataFilterToDefaultsToNow(t *testing.T) {
	e := newFilterEnv(t)
	now := time.Now().UTC().Truncate(time.Second)
	e.seedPoint(point(e.t1, now.Add(-time.Hour), domain.APISource, 1))
	e.seedPoint(point(e.t1, now.Add(24*time.Hour), domain.APISource, 2))
	if u := uploads(e.list("")); !slices.Equal(u, []int64{1}) {
		t.Errorf("uploads = %v, want only the past point", u)
	}
}

func TestDataFilterOrder(t *testing.T) {
	e := newFilterEnv(t)
	for i := range 3 {
		e.seedPoint(point(e.t1, filterBase.Add(time.Duration(i)*time.Hour), domain.APISource, int64(i)))
	}
	if u := uploads(e.list(q("order", "ASC"))); !slices.Equal(u, []int64{0, 1, 2}) {
		t.Errorf("ASC = %v", u)
	}
	if u := uploads(e.list(q("order", "DESC"))); !slices.Equal(u, []int64{2, 1, 0}) {
		t.Errorf("DESC = %v", u)
	}
	if u := uploads(e.list("")); !slices.Equal(u, []int64{2, 1, 0}) {
		t.Errorf("default order = %v, want DESC", u)
	}
}

// source, tracker_slug, contains and missing all apply together.
func TestDataFilterCombines(t *testing.T) {
	e := newFilterEnv(t)
	mk := func(tr string, h int, src domain.DataSource, upload, download *int64) {
		e.seedPoint(&domain.DataPoint{TrackerSlug: tr, Timestamp: filterBase.Add(time.Duration(h) * time.Hour), DataSource: src, Upload: upload, Download: download})
	}
	one := new(int64(1))
	mk(e.t1, 0, domain.APISource, new(int64(10)), nil) // match
	mk(e.t1, 1, domain.APISource, new(int64(11)), one) // has download
	mk(e.t1, 2, domain.QuiSource, new(int64(12)), nil) // wrong source
	mk(e.t2, 3, domain.APISource, new(int64(13)), nil) // wrong tracker
	mk(e.t1, 4, domain.APISource, nil, nil)            // no upload

	query := q("source", "api", "tracker_slug", fmt.Sprint(e.t1), "contains", "upload", "missing", "download")
	if u := uploads(e.list(query)); !slices.Equal(u, []int64{10}) {
		t.Errorf("uploads = %v, want [10]", u)
	}
	if n := e.count(query); n != 1 {
		t.Errorf("count = %d, want 1", n)
	}
}

func TestDataFilterPaging(t *testing.T) {
	e := newFilterEnv(t)
	for i := range 10 {
		e.seedPoint(point(e.t1, filterBase.Add(time.Duration(i)*time.Hour), domain.APISource, int64(i)))
	}
	var all []int64
	for offset := 0; offset < 12; offset += 4 {
		all = append(all, uploads(e.list(q("order", "ASC", "limit", "4", "offset", fmt.Sprint(offset))))...)
	}
	if !slices.Equal(all, []int64{0, 1, 2, 3, 4, 5, 6, 7, 8, 9}) {
		t.Errorf("paged uploads = %v", all)
	}
	// count honours limit/offset exactly as given
	if n := e.count(q("limit", "4", "offset", "8")); n != 2 {
		t.Errorf("count with limit 4 offset 8 = %d, want 2", n)
	}
}

func TestDataFilterRejectsBadQueries(t *testing.T) {
	cases := []struct {
		query string
		bug   string
	}{
		{q("order", "asc"), ""},
		{q("order", "sideways"), ""},
		{q("contains", "upload,"), ""},
		{q("contains", "source"), ""},
		{q("missing", "nope"), ""},
		{q("limit", "abc"), ""},
		{q("limit", "-1"), "B18: "},
		{q("limit", "10", "offset", "-1"), "B18: "},
		{q("offset", "5"), ""},
		{q("resolution", "5m"), ""},
		{q("from", "yesterday"), ""},
		{q("to", "2026-01-01"), ""},
		{q("from", rfc(filterBase), "to", rfc(filterBase.Add(-time.Hour))), ""},
		{q("source", "aggregated"), ""},
		{q("tracker_slug", "abc"), ""},
	}
	for _, c := range cases {
		t.Run(c.query, func(t *testing.T) {
			e := newFilterEnv(t)
			for _, path := range []string{"/api/data?", "/api/data/count?", fmt.Sprintf("/api/trackers/%s/data?", e.t1)} {
				rec := e.do(http.MethodGet, path+c.query, nil)
				if rec.Code != http.StatusBadRequest {
					t.Errorf("%s%s: status = %d, want 400", c.bug, path, rec.Code)
				}
			}
		})
	}
}

func TestDataFilterResolutions(t *testing.T) {
	e := newFilterEnv(t)
	// three points inside one 6h bucket, a day apart from a fourth
	for i, ts := range []time.Time{filterBase, filterBase.Add(time.Hour), filterBase.Add(2 * time.Hour), filterBase.Add(25 * time.Hour)} {
		e.seedPoint(point(e.t1, ts, domain.APISource, int64(i)))
	}
	window := []string{"from", rfc(filterBase.Add(-24 * time.Hour)), "to", rfc(filterBase.Add(48 * time.Hour))}

	for _, res := range []string{"raw", "1h", "6h", "1d", "1w", "1m", "all", "auto"} {
		t.Run(res, func(t *testing.T) {
			query := q(append([]string{"resolution", res}, window...)...)
			got := e.list(query)
			if n := e.count(query); n != len(got) {
				t.Errorf("count = %d, len(list) = %d", n, len(got))
			}
		})
	}

	t.Run("auto without from is raw", func(t *testing.T) {
		got := e.list(q("resolution", "auto"))
		if len(got) != 4 || got[0].DataSource != domain.APISource {
			t.Errorf("got %d points (source %q), want 4 raw api points", len(got), got[0].DataSource)
		}
	})
	t.Run("auto over 3 days uses 6h buckets", func(t *testing.T) {
		got := e.list(q(append([]string{"resolution", "auto"}, window...)...))
		if len(got) != 2 {
			t.Errorf("got %d points, want 2 six-hour buckets", len(got))
		}
	})
}

// The per-tracker route lists only that tracker.
func TestTrackerDataRouteIsScoped(t *testing.T) {
	e := newFilterEnv(t)
	e.seedPoint(point(e.t1, filterBase, domain.APISource, 1))
	e.seedPoint(point(e.t2, filterBase, domain.APISource, 2))

	rec := e.do(http.MethodGet, fmt.Sprintf("/api/trackers/%s/data", e.t1), nil)
	assertStatus(t, rec, http.StatusOK)
	if u := uploads(decodeJSON[[]domain.DataPoint](t, rec)); !slices.Equal(u, []int64{1}) {
		t.Errorf("uploads = %v, want [1]", u)
	}
}

// B43: a tracker_slug query that contradicts the path is rejected, not silently replaced.
func TestTrackerDataRouteRejectsConflictingTrackerID(t *testing.T) {
	e := newFilterEnv(t)
	e.seedPoint(point(e.t2, filterBase, domain.APISource, 2))
	rec := e.do(http.MethodGet, fmt.Sprintf("/api/trackers/%s/data?tracker_slug=%s", e.t1, e.t2), nil)
	if rec.Code != http.StatusBadRequest {
		t.Errorf("B43: status = %d, want 400; body: %s", rec.Code, rec.Body.String())
	}
}

// B45: an empty listing is [], not null (same as webhooks, B37).
func TestDataListEmptyIsArray(t *testing.T) {
	e := newFilterEnv(t)
	for _, path := range []string{"/api/data", fmt.Sprintf("/api/trackers/%s/data", e.t1)} {
		rec := e.do(http.MethodGet, path, nil)
		assertStatus(t, rec, http.StatusOK)
		if body := strings.TrimSpace(rec.Body.String()); body != "[]" {
			t.Errorf("B45: %s body = %s, want []", path, body)
		}
	}
}
