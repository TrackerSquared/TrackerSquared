package handler

import (
	"encoding/json"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"
)

func sourceURL(trackerID int64, source string) string {
	return fmt.Sprintf("/api/trackers/%d/sources/%s", trackerID, source)
}

// syncJobs returns this tracker's tracker_sync jobs keyed by source, failing on duplicates.
func (e *testEnv) syncJobs(trackerID int64) map[domain.DataSource]*domain.Job {
	e.t.Helper()
	jobs, err := e.jobsRepo.GetJobs(e.ctx)
	if err != nil {
		e.t.Fatalf("get jobs: %v", err)
	}
	id := strconv.FormatInt(trackerID, 10)
	out := map[domain.DataSource]*domain.Job{}
	for _, j := range jobs {
		if j.Category != domain.TrackerSync || j.Payload["tracker_id"] != id {
			continue
		}
		src := domain.DataSource(j.Payload["source"])
		if _, dup := out[src]; dup {
			e.t.Errorf("tracker %d has more than one %s sync job", trackerID, src)
		}
		out[src] = j
	}
	return out
}

// sourceFrequency reads tracker_sources.frequency, or -1 when the source isn't enabled.
func (e *testEnv) sourceFrequency(trackerID int64, source domain.DataSource) int64 {
	e.t.Helper()
	var f int64 = -1
	err := e.db.QueryRow(`SELECT frequency FROM tracker_sources WHERE tracker_id = ? AND source = ?`, trackerID, source).Scan(&f)
	if err != nil && !strings.Contains(err.Error(), "no rows") {
		e.t.Fatalf("read frequency: %v", err)
	}
	return f
}

func assertNear(t *testing.T, what string, got, before, after time.Time) {
	t.Helper()
	before, after = before.Truncate(time.Second), after.Add(time.Second)
	if got.Before(before) || got.After(after) {
		t.Errorf("%s = %v, want between %v and %v", what, got, before, after)
	}
}

// --- enable ---------------------------------------------------------------------------

// A frequency below the minimum is stored as given; only the job's cadence is clamped.
func TestEnableSourceClampsOnlyTheJob(t *testing.T) {
	cases := []struct {
		name         string
		frequency    int64
		wantCooldown int64
	}{
		{"below minimum", 600, 3600},
		{"above minimum", 7200, 7200},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("src", true)
			before := time.Now().UTC()
			rec := e.do(http.MethodPost, sourceURL(tr.ID, "api"), map[string]any{"frequency_seconds": c.frequency})
			assertStatus(t, rec, http.StatusCreated)

			if got := e.sourceFrequency(tr.ID, domain.APISource); got != c.frequency {
				t.Errorf("stored frequency = %d, want %d", got, c.frequency)
			}
			jobs := e.syncJobs(tr.ID)
			job := jobs[domain.APISource]
			if len(jobs) != 1 || job == nil {
				t.Fatalf("sync jobs = %v, want one api job", jobs)
			}
			if job.CooldownSeconds != c.wantCooldown {
				t.Errorf("job cooldown = %d, want %d", job.CooldownSeconds, c.wantCooldown)
			}
			assertNear(t, "next_run", job.NextRun, before, time.Now().UTC())

			sources := decodeJSON[[]domain.Source](t, e.do(http.MethodGet, fmt.Sprintf("/api/trackers/%d/sources", tr.ID), nil))
			if len(sources) != 1 || int64(sources[0].Frequency) != c.frequency {
				t.Errorf("GET sources = %+v, want api with frequency %d", sources, c.frequency)
			}
		})
	}
}

func TestEnableSourceWithoutJob(t *testing.T) {
	t.Run("userscript is never scheduled", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("src", true)
		assertStatus(t, e.do(http.MethodPost, sourceURL(tr.ID, "userscript"), map[string]any{"frequency_seconds": 3600}), http.StatusCreated)
		if got := e.sourceFrequency(tr.ID, domain.UserscriptSource); got != 3600 {
			t.Errorf("stored frequency = %d, want 3600", got)
		}
		if jobs := e.syncJobs(tr.ID); len(jobs) != 0 {
			t.Errorf("sync jobs = %v, want none", jobs)
		}
	})
	t.Run("inactive tracker gets the source but no job", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("src", false)
		assertStatus(t, e.do(http.MethodPost, sourceURL(tr.ID, "api"), map[string]any{"frequency_seconds": 3600}), http.StatusCreated)
		if got := e.sourceFrequency(tr.ID, domain.APISource); got != 3600 {
			t.Errorf("stored frequency = %d, want 3600", got)
		}
		if jobs := e.syncJobs(tr.ID); len(jobs) != 0 {
			t.Errorf("sync jobs = %v, want none", jobs)
		}
	})
}

func TestEnableSourceAlreadyEnabledIsConflict(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("src", true)
	assertStatus(t, e.do(http.MethodPost, sourceURL(tr.ID, "api"), map[string]any{"frequency_seconds": 3600}), http.StatusCreated)
	before := e.snapshotTables("tracker_sources", "scheduled_jobs")

	assertStatus(t, e.do(http.MethodPost, sourceURL(tr.ID, "api"), map[string]any{"frequency_seconds": 7200}), http.StatusConflict)
	e.assertTablesUnchanged(before)
}

func TestEnableSourceRejectsBadInput(t *testing.T) {
	bodies := map[string]any{
		"zero frequency":     map[string]any{"frequency_seconds": 0},
		"negative frequency": map[string]any{"frequency_seconds": -60},
		"missing body":       "",
		"empty object":       map[string]any{},
		"unknown field":      map[string]any{"frequency_seconds": 3600, "extra": true},
		"string frequency":   map[string]any{"frequency_seconds": "abc"},
		"malformed json":     `{"frequency_seconds":`,
	}
	for name, body := range bodies {
		t.Run(name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.seedTracker("src", true)
			before := e.snapshotTables(mutableTables...)
			assertStatus(t, e.do(http.MethodPost, sourceURL(tr.ID, "api"), body), http.StatusBadRequest)
			e.assertTablesUnchanged(before)
		})
	}

	t.Run("invalid source", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("src", true)
		before := e.snapshotTables(mutableTables...)
		assertStatus(t, e.do(http.MethodPost, sourceURL(tr.ID, "ftp"), map[string]any{"frequency_seconds": 3600}), http.StatusBadRequest)
		e.assertTablesUnchanged(before)
	})
	t.Run("unknown tracker", func(t *testing.T) {
		e := newTestEnv(t)
		before := e.snapshotTables(mutableTables...)
		assertStatus(t, e.do(http.MethodPost, sourceURL(999, "api"), map[string]any{"frequency_seconds": 3600}), http.StatusNotFound)
		e.assertTablesUnchanged(before)
	})
}

// No range limits beyond > 0.
func TestEnableSourceAcceptsLargeFrequency(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("src", true)
	huge := int64(10 * 365 * 24 * 3600)
	assertStatus(t, e.do(http.MethodPost, sourceURL(tr.ID, "api"), map[string]any{"frequency_seconds": huge}), http.StatusCreated)
	if got := e.sourceFrequency(tr.ID, domain.APISource); got != huge {
		t.Errorf("stored frequency = %d, want %d", got, huge)
	}
	if job := e.syncJobs(tr.ID)[domain.APISource]; job == nil || job.CooldownSeconds != huge {
		t.Errorf("job = %+v, want cooldown %d", job, huge)
	}
}

// --- update ---------------------------------------------------------------------------

func TestUpdateSourceFrequency(t *testing.T) {
	t.Run("replaces the job with the new cadence", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("src", true)
		assertStatus(t, e.do(http.MethodPost, sourceURL(tr.ID, "api"), map[string]any{"frequency_seconds": 600}), http.StatusCreated)

		assertStatus(t, e.do(http.MethodPut, sourceURL(tr.ID, "api"), map[string]any{"frequency_seconds": 7200}), http.StatusOK)
		if got := e.sourceFrequency(tr.ID, domain.APISource); got != 7200 {
			t.Errorf("stored frequency = %d, want 7200", got)
		}
		jobs := e.syncJobs(tr.ID)
		if len(jobs) != 1 || jobs[domain.APISource] == nil || jobs[domain.APISource].CooldownSeconds != 7200 {
			t.Errorf("sync jobs = %v, want one api job with cooldown 7200", jobs)
		}

		assertStatus(t, e.do(http.MethodPut, sourceURL(tr.ID, "api"), map[string]any{"frequency_seconds": 60}), http.StatusOK)
		if job := e.syncJobs(tr.ID)[domain.APISource]; job == nil || job.CooldownSeconds != 3600 {
			t.Errorf("job = %+v, want cooldown clamped to 3600", job)
		}
	})
	t.Run("source not enabled is not found", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("src", true)
		before := e.snapshotTables(mutableTables...)
		assertStatus(t, e.do(http.MethodPut, sourceURL(tr.ID, "api"), map[string]any{"frequency_seconds": 3600}), http.StatusNotFound)
		e.assertTablesUnchanged(before)
	})
	t.Run("inactive tracker updates the source without a job", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("src", false)
		e.seedSource(tr.ID, domain.APISource, 600)
		assertStatus(t, e.do(http.MethodPut, sourceURL(tr.ID, "api"), map[string]any{"frequency_seconds": 7200}), http.StatusOK)
		if got := e.sourceFrequency(tr.ID, domain.APISource); got != 7200 {
			t.Errorf("stored frequency = %d, want 7200", got)
		}
		if jobs := e.syncJobs(tr.ID); len(jobs) != 0 {
			t.Errorf("sync jobs = %v, want none", jobs)
		}
	})
	t.Run("bad input changes nothing", func(t *testing.T) {
		for name, body := range map[string]any{
			"zero":          map[string]any{"frequency_seconds": 0},
			"negative":      map[string]any{"frequency_seconds": -1},
			"missing body":  "",
			"unknown field": map[string]any{"frequency_seconds": 60, "x": 1},
		} {
			t.Run(name, func(t *testing.T) {
				e := newTestEnv(t)
				tr := e.seedTracker("src", true)
				assertStatus(t, e.do(http.MethodPost, sourceURL(tr.ID, "api"), map[string]any{"frequency_seconds": 3600}), http.StatusCreated)
				before := e.snapshotTables(mutableTables...)
				assertStatus(t, e.do(http.MethodPut, sourceURL(tr.ID, "api"), body), http.StatusBadRequest)
				e.assertTablesUnchanged(before)
			})
		}
	})
	t.Run("invalid source and unknown tracker", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("src", true)
		assertStatus(t, e.do(http.MethodPut, sourceURL(tr.ID, "ftp"), map[string]any{"frequency_seconds": 60}), http.StatusBadRequest)
		assertStatus(t, e.do(http.MethodPut, sourceURL(999, "api"), map[string]any{"frequency_seconds": 60}), http.StatusNotFound)
	})
}

// --- disable --------------------------------------------------------------------------

func TestDisableSource(t *testing.T) {
	t.Run("removes the source and its job but keeps the data", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("src", true)
		for _, src := range []string{"api", "qui"} {
			assertStatus(t, e.do(http.MethodPost, sourceURL(tr.ID, src), map[string]any{"frequency_seconds": 3600}), http.StatusCreated)
		}
		e.seedPoint(point(tr.ID, time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC), domain.APISource, 100))

		assertStatus(t, e.do(http.MethodDelete, sourceURL(tr.ID, "api"), nil), http.StatusOK)
		if got := e.sourceFrequency(tr.ID, domain.APISource); got != -1 {
			t.Errorf("api source still enabled")
		}
		if jobs := e.syncJobs(tr.ID); len(jobs) != 1 || jobs[domain.QuiSource] == nil {
			t.Errorf("sync jobs = %v, want only qui", jobs)
		}
		if n := e.rowCount("data_points", "tracker_id = ? AND source = ?", tr.ID, domain.APISource); n != 1 {
			t.Errorf("api points = %d, want 1 (kept)", n)
		}
	})
	t.Run("source not enabled is OK and changes nothing", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("src", true)
		before := e.snapshotTables(mutableTables...)
		assertStatus(t, e.do(http.MethodDelete, sourceURL(tr.ID, "api"), nil), http.StatusOK)
		e.assertTablesUnchanged(before)
	})
	t.Run("invalid source and unknown tracker", func(t *testing.T) {
		e := newTestEnv(t)
		tr := e.seedTracker("src", true)
		assertStatus(t, e.do(http.MethodDelete, sourceURL(tr.ID, "ftp"), nil), http.StatusBadRequest)
		assertStatus(t, e.do(http.MethodDelete, sourceURL(999, "api"), nil), http.StatusNotFound)
	})
}

// --- list -----------------------------------------------------------------------------

func TestGetSourcesReportsPerSourceLastSync(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("src", true)
	e.seedSource(tr.ID, domain.APISource, 600)
	e.seedSource(tr.ID, domain.UserscriptSource, 86400)
	e.seedSource(tr.ID, domain.QuiSource, 7200)
	apiTime := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	userTime := apiTime.Add(3 * time.Hour)
	e.seedPoint(point(tr.ID, apiTime.Add(-time.Hour), domain.APISource, 1))
	e.seedPoint(point(tr.ID, apiTime, domain.APISource, 2))
	e.seedPoint(point(tr.ID, userTime, domain.UserscriptSource, 3))

	rec := e.do(http.MethodGet, fmt.Sprintf("/api/trackers/%d/sources", tr.ID), nil)
	assertStatus(t, rec, http.StatusOK)
	got := map[domain.DataSource]domain.Source{}
	for _, s := range decodeJSON[[]domain.Source](t, rec) {
		got[s.Source] = s
	}

	want := map[domain.DataSource]struct {
		freq int64
		last *time.Time
	}{
		domain.APISource:        {600, &apiTime},
		domain.UserscriptSource: {86400, &userTime},
		domain.QuiSource:        {7200, nil},
	}
	if len(got) != len(want) {
		t.Fatalf("sources = %v, want %d", got, len(want))
	}
	for src, w := range want {
		s := got[src]
		if int64(s.Frequency) != w.freq {
			t.Errorf("%s frequency = %d, want %d", src, s.Frequency, w.freq)
		}
		switch {
		case w.last == nil && s.LastSync != nil:
			t.Errorf("%s last_sync = %v, want none", src, s.LastSync)
		case w.last != nil && (s.LastSync == nil || !s.LastSync.Equal(*w.last)):
			t.Errorf("%s last_sync = %v, want %v", src, s.LastSync, *w.last)
		}
	}
	if got[domain.QuiSource].Status != domain.SourceNew {
		t.Errorf("qui status = %s, want new", got[domain.QuiSource].Status)
	}

	assertStatus(t, e.do(http.MethodGet, "/api/trackers/999/sources", nil), http.StatusNotFound)
}

// --- tracker active toggle ------------------------------------------------------------

func TestTrackerActiveToggleManagesSyncJobs(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("tog", true)
	other := e.seedTracker("oth", true)
	for _, s := range []struct {
		id   int64
		src  string
		freq int64
	}{{tr.ID, "api", 600}, {tr.ID, "qui", 7200}, {tr.ID, "userscript", 3600}, {other.ID, "api", 3600}} {
		assertStatus(t, e.do(http.MethodPost, sourceURL(s.id, s.src), map[string]any{"frequency_seconds": s.freq}), http.StatusCreated)
	}
	path := fmt.Sprintf("/api/trackers/%d", tr.ID)

	assertStatus(t, e.do(http.MethodPatch, path, map[string]any{"is_active": false}), http.StatusOK)
	if jobs := e.syncJobs(tr.ID); len(jobs) != 0 {
		t.Errorf("after deactivate: sync jobs = %v, want none", jobs)
	}
	if jobs := e.syncJobs(other.ID); len(jobs) != 1 {
		t.Errorf("other tracker's jobs = %v, want 1", jobs)
	}

	assertStatus(t, e.do(http.MethodPatch, path, map[string]any{"is_active": true}), http.StatusOK)
	jobs := e.syncJobs(tr.ID)
	if len(jobs) != 2 {
		t.Fatalf("after reactivate: sync jobs = %v, want api and qui", jobs)
	}
	if j := jobs[domain.APISource]; j == nil || j.CooldownSeconds != 3600 {
		t.Errorf("api job = %+v, want cooldown 3600 (clamped)", j)
	}
	if j := jobs[domain.QuiSource]; j == nil || j.CooldownSeconds != 7200 {
		t.Errorf("qui job = %+v, want cooldown 7200", j)
	}

	// re-sending the same state must not duplicate jobs
	assertStatus(t, e.do(http.MethodPatch, path, map[string]any{"is_active": true}), http.StatusOK)
	assertStatus(t, e.do(http.MethodPatch, path, map[string]any{"name": "renamed"}), http.StatusOK)
	if jobs := e.syncJobs(tr.ID); len(jobs) != 2 {
		t.Errorf("after repeat patch: sync jobs = %v, want 2", jobs)
	}
}

// B15: current_user_group_id is either applied or rejected, never silently dropped. 999
// names no group, so the only honest answers are 400 or 404.
func TestPatchTrackerUserGroupIsNotIgnored(t *testing.T) {
	e := newTestEnv(t)
	tr := e.seedTracker("tog", true)
	before := e.snapshotTables(mutableTables...)
	rec := e.do(http.MethodPatch, fmt.Sprintf("/api/trackers/%d", tr.ID), map[string]any{"current_user_group_id": 999})
	if rec.Code != http.StatusBadRequest && rec.Code != http.StatusNotFound {
		t.Errorf("B15: status = %d, want 400 or 404 for an unknown group id", rec.Code)
	}
	e.assertTablesUnchanged(before)
}

// --- manual sync ----------------------------------------------------------------------

func syncURL(trackerID int64, source string) string {
	return sourceURL(trackerID, source) + "/sync"
}

// syncSite is a fake tracker with credentials and an enabled api source.
func (e *testEnv) syncSite(handler http.HandlerFunc) *fakeSite {
	e.t.Helper()
	site := e.newFakeSite("syn", handler)
	e.seedCreds(domain.Credentials{TrackerID: site.tracker.ID, APIKey: "key"})
	e.seedSource(site.tracker.ID, domain.APISource, 3600)
	return site
}

func TestSyncSourceSuccess(t *testing.T) {
	e := newTestEnv(t)
	site := e.syncSite(nil)
	before := time.Now().UTC()
	assertStatus(t, e.do(http.MethodPost, syncURL(site.tracker.ID, "api"), nil), http.StatusNoContent)

	if n := e.rowCount("data_points", "tracker_id = ? AND source = ? AND upload = 1000", site.tracker.ID, domain.APISource); n != 1 {
		t.Errorf("api points = %d, want 1", n)
	}
	assertNear(t, "last_sync", e.mustTracker(site.tracker.ID).LastSync, before, time.Now().UTC())
}

func TestSyncSourceUpstreamFailures(t *testing.T) {
	missingPath := `{"user":{"uploaded":1000}}`
	cases := []struct {
		name    string
		handler http.HandlerFunc
		closed  bool
		want    int
		bug     string
	}{
		{"401 rejected credentials", respond(http.StatusUnauthorized, `{}`), false, http.StatusUnprocessableEntity, ""},
		{"403 rejected credentials", respond(http.StatusForbidden, `{}`), false, http.StatusUnprocessableEntity, ""},
		{"500 upstream error", respond(http.StatusInternalServerError, `{}`), false, http.StatusBadGateway, ""},
		{"connection refused", nil, true, http.StatusBadGateway, ""},
		{"200 missing a required field", respond(http.StatusOK, missingPath), false, http.StatusBadGateway, "B14: "},
		{"200 not json", respond(http.StatusOK, `<html>login</html>`), false, http.StatusBadGateway, "B14: "},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			site := e.syncSite(c.handler)
			if c.closed {
				site.srv.Close()
			}
			before := e.snapshotTables(mutableTables...)
			rec := e.do(http.MethodPost, syncURL(site.tracker.ID, "api"), nil)
			if rec.Code != c.want {
				t.Errorf("%sstatus = %d, want %d; body: %s", c.bug, rec.Code, c.want, strings.TrimSpace(rec.Body.String()))
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// Requests the server can't make: rejected up front, with no call to the tracker.
func TestSyncSourceNotPossible(t *testing.T) {
	cases := []struct {
		name  string
		setup func(e *testEnv, site *fakeSite) (trackerID int64, source string)
		want  int
		bug   string
	}{
		{"no saved credentials", func(e *testEnv, site *fakeSite) (int64, string) {
			if _, err := e.db.Exec(`DELETE FROM credentials WHERE tracker_id = ?`, site.tracker.ID); err != nil {
				e.t.Fatalf("delete creds: %v", err)
			}
			return site.tracker.ID, "api"
		}, http.StatusBadRequest, "B35: "},
		{"source not enabled", func(e *testEnv, site *fakeSite) (int64, string) {
			if _, err := e.db.Exec(`DELETE FROM tracker_sources WHERE tracker_id = ?`, site.tracker.ID); err != nil {
				e.t.Fatalf("delete source: %v", err)
			}
			return site.tracker.ID, "api"
		}, http.StatusBadRequest, ""},
		{"inactive tracker", func(e *testEnv, site *fakeSite) (int64, string) {
			site.tracker.IsActive = false
			if err := e.trackerRepo.Update(e.ctx, site.tracker); err != nil {
				e.t.Fatalf("deactivate: %v", err)
			}
			return site.tracker.ID, "api"
		}, http.StatusConflict, ""},
		{"unknown tracker", func(e *testEnv, site *fakeSite) (int64, string) { return 999, "api" }, http.StatusNotFound, ""},
		{"invalid source", func(e *testEnv, site *fakeSite) (int64, string) { return site.tracker.ID, "ftp" }, http.StatusBadRequest, ""},
		{"userscript can't be synced", func(e *testEnv, site *fakeSite) (int64, string) {
			e.seedSource(site.tracker.ID, domain.UserscriptSource, 3600)
			return site.tracker.ID, "userscript"
		}, http.StatusBadRequest, ""},
		{"definition with no steps", func(e *testEnv, site *fakeSite) (int64, string) {
			site.def.Steps = nil
			return site.tracker.ID, "api"
		}, http.StatusBadRequest, "B31: "},
		{"tracker with no definition", func(e *testEnv, site *fakeSite) (int64, string) {
			tr := e.seedTrackerWithoutDefinition("nodef", true)
			e.seedCreds(domain.Credentials{TrackerID: tr.ID, APIKey: "key"})
			e.seedSource(tr.ID, domain.APISource, 3600)
			return tr.ID, "api"
		}, http.StatusBadRequest, "B31: "},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			site := e.syncSite(nil)
			id, src := c.setup(e, site)
			before := e.snapshotTables(mutableTables...)

			rec := e.do(http.MethodPost, syncURL(id, src), nil)
			if rec.Code != c.want {
				t.Errorf("%sstatus = %d, want %d; body: %s", c.bug, rec.Code, c.want, strings.TrimSpace(rec.Body.String()))
			}
			if n := site.requests.Load(); n != 0 {
				t.Errorf("upstream requests = %d, want 0", n)
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// --- sync all (SSE) -------------------------------------------------------------------

type sseResult struct {
	results []domain.SyncResult
	done    bool
}

// parseSSE reads the sync-all stream; done must be the final event.
// describeResults prints sync results with their pointer fields dereferenced.
func describeResults(results []domain.SyncResult) string {
	parts := []string{}
	for _, r := range results {
		source, msg := "<nil>", ""
		if r.Source != nil {
			source = string(*r.Source)
		}
		if r.ErrorMessage != nil {
			msg = " (" + *r.ErrorMessage + ")"
		}
		parts = append(parts, fmt.Sprintf("tracker %d %s: %s%s", r.TrackerID, source, r.Status, msg))
	}
	return "[" + strings.Join(parts, "; ") + "]"
}

func parseSSE(t *testing.T, body string) sseResult {
	t.Helper()
	var out sseResult
	for _, chunk := range strings.Split(strings.TrimSpace(body), "\n\n") {
		if chunk == "" {
			continue
		}
		if out.done {
			t.Errorf("event after done: %q", chunk)
		}
		if strings.HasPrefix(chunk, "event: done") {
			out.done = true
			continue
		}
		data, ok := strings.CutPrefix(chunk, "data: ")
		if !ok {
			t.Errorf("unexpected chunk %q", chunk)
			continue
		}
		var r domain.SyncResult
		if err := json.Unmarshal([]byte(data), &r); err != nil {
			t.Errorf("decode %q: %v", data, err)
			continue
		}
		out.results = append(out.results, r)
	}
	return out
}

func resultKey(r domain.SyncResult) string {
	src := "-"
	if r.Source != nil {
		src = string(*r.Source)
	}
	return fmt.Sprintf("%d/%s", r.TrackerID, src)
}

func TestSyncAllStreamsOneResultPerSource(t *testing.T) {
	e := newTestEnv(t)
	good := e.syncSite(nil)
	e.seedSource(good.tracker.ID, domain.UserscriptSource, 3600)
	inactive := e.seedTracker("off", false)
	e.seedSource(inactive.ID, domain.APISource, 3600)
	noCreds := e.seedTracker("noc", true)
	e.seedSource(noCreds.ID, domain.APISource, 3600)

	rec := e.do(http.MethodPost, "/api/trackers/sync", nil)
	assertStatus(t, rec, http.StatusOK)
	if ct := rec.Header().Get("Content-Type"); ct != "text/event-stream" {
		t.Errorf("content-type = %q, want text/event-stream", ct)
	}
	sse := parseSSE(t, rec.Body.String())
	if !sse.done {
		t.Errorf("stream did not end with a done event")
	}

	got := map[string]domain.SyncStatus{}
	for _, r := range sse.results {
		if _, dup := got[resultKey(r)]; dup {
			t.Errorf("duplicate result for %s", resultKey(r))
		}
		got[resultKey(r)] = r.Status
	}
	want := map[string]domain.SyncStatus{
		fmt.Sprintf("%d/api", good.tracker.ID):        domain.SyncOk,
		fmt.Sprintf("%d/userscript", good.tracker.ID): domain.SyncSkipped,
		fmt.Sprintf("%d/api", noCreds.ID):             domain.SyncError,
	}
	for k, w := range want {
		if got[k] != w {
			t.Errorf("result %s = %q, want %q", k, got[k], w)
		}
	}
	for k, s := range got {
		if strings.HasPrefix(k, fmt.Sprintf("%d/", inactive.ID)) && s != domain.SyncSkipped {
			t.Errorf("inactive tracker result %s = %q, want skipped", k, s)
		}
	}
	if !strings.Contains(fmt.Sprint(got), fmt.Sprintf("%d/", inactive.ID)) {
		t.Errorf("no result for the inactive tracker; got %v", got)
	}

	if n := e.rowCount("data_points", ""); n != 1 {
		t.Errorf("points = %d, want 1 (only the good tracker's api sync)", n)
	}
	if n := e.rowCount("data_points", "tracker_id = ?", good.tracker.ID); n != 1 {
		t.Errorf("good tracker points = %d, want 1", n)
	}
}

func TestSyncAllWithIDs(t *testing.T) {
	t.Run("only the listed trackers are synced", func(t *testing.T) {
		e := newTestEnv(t)
		site := e.syncSite(nil)
		other := e.seedTracker("oth", true)
		e.seedSource(other.ID, domain.APISource, 3600)

		rec := e.do(http.MethodPost, fmt.Sprintf("/api/trackers/sync?ids=%d", site.tracker.ID), nil)
		assertStatus(t, rec, http.StatusOK)
		sse := parseSSE(t, rec.Body.String())
		if len(sse.results) != 1 || sse.results[0].TrackerID != site.tracker.ID || sse.results[0].Status != domain.SyncOk {
			t.Errorf("results = %s, want one ok result for tracker %d", describeResults(sse.results), site.tracker.ID)
		}
	})
	t.Run("malformed id list is bad request", func(t *testing.T) {
		e := newTestEnv(t)
		site := e.syncSite(nil)
		before := e.snapshotTables(mutableTables...)
		assertStatus(t, e.do(http.MethodPost, fmt.Sprintf("/api/trackers/sync?ids=%d,abc", site.tracker.ID), nil), http.StatusBadRequest)
		if n := site.requests.Load(); n != 0 {
			t.Errorf("upstream requests = %d, want 0", n)
		}
		e.assertTablesUnchanged(before)
	})
	t.Run("unknown id is not found and nothing syncs", func(t *testing.T) {
		e := newTestEnv(t)
		site := e.syncSite(nil)
		before := e.snapshotTables(mutableTables...)
		rec := e.do(http.MethodPost, fmt.Sprintf("/api/trackers/sync?ids=%d,999", site.tracker.ID), nil)
		if rec.Code != http.StatusNotFound {
			t.Errorf("B27: status = %d, want 404", rec.Code)
		}
		if n := site.requests.Load(); n != 0 {
			t.Errorf("B27: upstream requests = %d, want 0", n)
		}
		e.assertTablesUnchanged(before)
	})
}
