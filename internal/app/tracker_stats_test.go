package app

import (
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"net/http"
	"testing"
	"time"
)

// statsEnv: one tracker with uploads 1 (20 days ago), 5 (10 days ago), 20 (3 days ago)
// and 30 (1 hour ago).
func newStatsEnv(t *testing.T) (*testEnv, *domain.Tracker, time.Time) {
	e := newTestEnv(t)
	tr := e.seedTracker("sta", true)
	now := time.Now().UTC().Truncate(time.Second)
	for _, p := range []struct {
		ago    time.Duration
		upload int64
	}{{20 * 24 * time.Hour, 1}, {10 * 24 * time.Hour, 5}, {3 * 24 * time.Hour, 20}, {time.Hour, 30}} {
		e.seedPoint(point(tr.Slug, now.Add(-p.ago), domain.APISource, p.upload))
	}
	return e, tr, now
}

func statsUploads(t *testing.T, s *domain.TrackerStats) (cur, prev int64) {
	t.Helper()
	if s == nil || s.Current.Upload == nil || s.Previous.Upload == nil {
		t.Fatalf("stats = %+v, want current and previous uploads", s)
	}
	return *s.Current.Upload, *s.Previous.Upload
}

func TestTrackerStatsRanges(t *testing.T) {
	cases := []struct {
		name      string
		query     func(now time.Time) string
		cur, prev int64
		bug       string
	}{
		{"default is one week", func(time.Time) string { return "" }, 30, 5, ""},
		{"range 1w", func(time.Time) string { return "&range=1w" }, 30, 5, ""},
		{"range 2d", func(time.Time) string { return "&range=2d" }, 30, 20, ""},
		{"range all", func(time.Time) string { return "&range=all" }, 30, 1, ""},
		{"explicit from and to", func(now time.Time) string {
			return fmt.Sprintf("&from=%s&to=%s", rfc(now.Add(-15*24*time.Hour)), rfc(now.Add(-2*24*time.Hour)))
		}, 20, 1, ""},
		{"from only", func(now time.Time) string { return "&from=" + rfc(now.Add(-4*24*time.Hour)) }, 30, 5, ""},
		// B44: range=all must not throw away an explicit to
		{"range all with to", func(now time.Time) string { return "&range=all&to=" + rfc(now.Add(-2*24*time.Hour)) }, 20, 1, "B44: "},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e, tr, now := newStatsEnv(t)
			query := c.query(now)

			rec := e.do(http.MethodGet, fmt.Sprintf("/api/trackers/%s?include_stats=true%s", tr.Slug, query), nil)
			assertStatus(t, rec, http.StatusOK)
			cur, prev := statsUploads(t, decodeJSON[domain.TrackerWithStats](t, rec).Stats)
			if cur != c.cur || prev != c.prev {
				t.Errorf("%sone tracker: current/previous = %d/%d, want %d/%d", c.bug, cur, prev, c.cur, c.prev)
			}

			rec = e.do(http.MethodGet, "/api/trackers?include_stats=true"+query, nil)
			assertStatus(t, rec, http.StatusOK)
			list := decodeJSON[[]domain.TrackerWithStats](t, rec)
			if len(list) != 1 {
				t.Fatalf("listed %d trackers, want 1", len(list))
			}
			cur, prev = statsUploads(t, list[0].Stats)
			if cur != c.cur || prev != c.prev {
				t.Errorf("%slist: current/previous = %d/%d, want %d/%d", c.bug, cur, prev, c.cur, c.prev)
			}
		})
	}
}

func TestTrackerStatsRejectsBadTimes(t *testing.T) {
	now := time.Now().UTC()
	for name, query := range map[string]string{
		"from after to": fmt.Sprintf("&from=%s&to=%s", rfc(now), rfc(now.Add(-time.Hour))),
		"bad range":     "&range=forever",
		"bad from":      "&from=yesterday",
		"bad to":        "&to=2026-01-01",
		"future from":   "&from=" + rfc(now.Add(24*time.Hour)),
	} {
		t.Run(name, func(t *testing.T) {
			e, tr, _ := newStatsEnv(t)
			assertStatus(t, e.do(http.MethodGet, fmt.Sprintf("/api/trackers/%s?include_stats=true%s", tr.Slug, query), nil), http.StatusBadRequest)
			assertStatus(t, e.do(http.MethodGet, "/api/trackers?include_stats=true"+query, nil), http.StatusBadRequest)
		})
	}
}

func TestTrackerStatsWithoutDataIsNull(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("sta", true)
	rec := e.do(http.MethodGet, fmt.Sprintf("/api/trackers/%s?include_stats=true", tr.Slug), nil)
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[map[string]any](t, rec)
	if v, ok := got["stats"]; !ok || v != nil {
		t.Errorf("stats = %v (present %v), want null", v, ok)
	}
}

func TestProgressionHTTP(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("prg", true)
	need := units.ByteSize(100)
	e.addDefinition(&domain.Definition{
		Slug:        "prg",
		Name:        "Progression",
		DefaultURLs: []string{tr.URL},
		UserGroups:  []domain.UserGroup{{Name: "Member", Tier: 1, Requirements: domain.Requirements{Upload: &need}}},
	})
	e.seedPoint(point(tr.Slug, time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC), domain.APISource, 150))

	rec := e.do(http.MethodGet, fmt.Sprintf("/api/trackers/%s/progression", tr.Slug), nil)
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[[]domain.GroupProgression](t, rec)
	if len(got) != 1 || got[0].Name != "Member" || !got[0].IsMet {
		t.Errorf("progression = %+v, want Member met", got)
	}

	assertStatus(t, e.do(http.MethodGet, "/api/trackers/999/progression", nil), http.StatusNotFound)
}
