package app

import (
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

var ingestBase = time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)

// ingestEnv is a test env with one active tracker that has the userscript source enabled,
// and a userscript key for it, as a downloaded userscript would hold.
type ingestEnv struct {
	*testEnv
	tracker *domain.Tracker
	key     string
}

func newIngestEnv(t *testing.T) *ingestEnv {
	t.Helper()
	e := newTestEnv(t)
	tr := e.seedTracker("ing", true)
	e.seedSource(tr.Slug, domain.UserscriptSource, 3600)
	_, key, err := e.auth.CreateUserscriptKey(e.ctx, tr.Slug, "test browser")
	if err != nil {
		t.Fatalf("CreateUserscriptKey: %v", err)
	}
	return &ingestEnv{testEnv: e, tracker: tr, key: key}
}

// ingest posts to the tracker's ingest url, as the userscript does.
func (e *ingestEnv) ingest(body any) *httptest.ResponseRecorder {
	e.t.Helper()
	return e.doWithKey(e.key, http.MethodPost, fmt.Sprintf("/api/trackers/%s/ingest", e.tracker.Slug), body)
}

// success builds a userscript success envelope; data fields are merged over a default
// upload/download/polled_at.
func success(polledAt time.Time, data map[string]any) map[string]any {
	d := map[string]any{"upload": 1000, "download": 500, "polled_at": polledAt}
	maps.Copy(d, data)
	return map[string]any{"status": "success", "source": "userscript", "data": d}
}

func failure(sessionID string) map[string]any {
	return map[string]any{"status": "error", "source": "userscript", "failure": map[string]any{
		"failure_session_id": sessionID, "failure_stage": "scrape", "failure_message": "boom",
	}}
}

func (e *ingestEnv) notificationsTitled(prefix string) []*domain.Notification {
	e.t.Helper()
	all, err := e.notificationRepo.GetAll(e.ctx)
	if err != nil {
		e.t.Fatalf("notifications: %v", err)
	}
	var out []*domain.Notification
	for _, n := range all {
		if strings.HasPrefix(n.Title, prefix) {
			out = append(out, n)
		}
	}
	return out
}

func TestIngestSuccessStoresOnePoint(t *testing.T) {
	e := newIngestEnv(t)
	rec := e.ingest(success(ingestBase.Add(750*time.Millisecond), nil))
	assertStatus(t, rec, http.StatusNoContent)

	dp, err := e.dataPointRepo.GetByPK(e.ctx, e.tracker.Slug, ingestBase, domain.UserscriptSource)
	if err != nil {
		t.Fatalf("point at polled_at (truncated to the second) not found: %v", err)
	}
	if dp.Upload == nil || *dp.Upload != 1000 || dp.Download == nil || *dp.Download != 500 {
		t.Errorf("stored upload/download = %v/%v, want 1000/500", dp.Upload, dp.Download)
	}
	if n := e.rowCount("data_points", ""); n != 1 {
		t.Errorf("data_points rows = %d, want 1", n)
	}
	if n := e.rowCount("notifications", ""); n != 0 || len(e.shoutrrr.Sent()) != 0 {
		t.Errorf("successful ingest produced %d notifications", n)
	}
}

func TestIngestMissingPolledAtUsesRequestTime(t *testing.T) {
	e := newIngestEnv(t)
	before := time.Now().UTC().Truncate(time.Second)
	rec := e.ingest(map[string]any{"status": "success", "source": "userscript", "data": map[string]any{"upload": 1}})
	after := time.Now().UTC()
	assertStatus(t, rec, http.StatusNoContent)

	pts, err := e.dataPointRepo.List(e.ctx, domain.DataPointFilter{Resolution: "raw", Order: "ASC", TrackerSlug: &e.tracker.Slug})
	if err != nil || len(pts) != 1 {
		t.Fatalf("points = %v, %v; want 1", pts, err)
	}
	if ts := pts[0].Timestamp; ts.Before(before) || ts.After(after) {
		t.Errorf("timestamp = %v, want between %v and %v", ts, before, after)
	}
}

// Requests that must be refused without touching anything.
func TestIngestRejectedRequestsChangeNothing(t *testing.T) {
	tests := []struct {
		name   string
		setup  func(e *ingestEnv)
		body   any
		status int
	}{
		{"disabled source", func(e *ingestEnv) {
			if err := e.sourcesRepo.DisableSource(e.ctx, e.tracker.Slug, domain.UserscriptSource); err != nil {
				e.t.Fatalf("disable: %v", err)
			}
		}, success(ingestBase, map[string]any{"user_group": "User", "join_date": ingestBase}), http.StatusConflict},
		{"B21 inactive tracker", func(e *ingestEnv) {
			e.tracker.IsActive = false
			if err := e.trackerRepo.Update(e.ctx, e.tracker); err != nil {
				e.t.Fatalf("deactivate: %v", err)
			}
		}, success(ingestBase, nil), http.StatusConflict},
		{"B22 missing envelope source", nil, map[string]any{"status": "success", "data": map[string]any{"upload": 1, "polled_at": ingestBase}}, http.StatusBadRequest},
		{"B22 empty envelope source", nil, map[string]any{"status": "success", "source": "", "data": map[string]any{"upload": 1, "polled_at": ingestBase}}, http.StatusBadRequest},
		{"B22 invalid envelope source", nil, map[string]any{"status": "success", "source": "carrier-pigeon", "data": map[string]any{"upload": 1, "polled_at": ingestBase}}, http.StatusBadRequest},
		{"success without data", nil, map[string]any{"status": "success", "source": "userscript"}, http.StatusBadRequest},
		{"error without failure", nil, map[string]any{"status": "error", "source": "userscript"}, http.StatusBadRequest},
		{"unknown status", nil, map[string]any{"status": "maybe", "source": "userscript", "data": map[string]any{"upload": 1}}, http.StatusBadRequest},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			e := newIngestEnv(t)
			if tt.setup != nil {
				tt.setup(e)
			}
			// notifications are left out: whether a refused request warns the user isn't decided
			before := e.snapshotTables("data_points", "trackers", "tracker_custom_metrics", "user_group_events", "scheduled_jobs", "targets")
			assertStatus(t, e.ingest(tt.body), tt.status)
			e.assertTablesUnchanged(before)
		})
	}
}

// A hand-made ingest key isn't tied to a tracker, so a missing tracker is not found.
func TestIngestUnknownTrackerIsNotFound(t *testing.T) {
	e := newIngestEnv(t)
	_, key, err := e.auth.CreateKey(e.ctx, "ingester", []string{string(domain.IngestScope)})
	if err != nil {
		t.Fatalf("CreateKey: %v", err)
	}
	rec := e.doWithKey(key, http.MethodPost, "/api/trackers/9999/ingest", success(ingestBase, nil))
	assertStatus(t, rec, http.StatusNotFound)
	if n := e.rowCount("data_points", ""); n != 0 {
		t.Errorf("data_points rows = %d, want 0", n)
	}
}

// A body the server can't read is reported to the user (no session id, so always).
func TestIngestMalformedBodyWarnsOnce(t *testing.T) {
	for name, body := range map[string]string{
		"malformed json": `{"status": "success",`,
		"unknown field":  `{"status": "success", "source": "userscript", "data": {"upload": 1}, "extra": true}`,
	} {
		t.Run(name, func(t *testing.T) {
			e := newIngestEnv(t)
			assertStatus(t, e.ingest(body), http.StatusBadRequest)
			if n := e.rowCount("data_points", ""); n != 0 {
				t.Errorf("data_points rows = %d, want 0", n)
			}
			if got := e.notificationsTitled("Userscript error"); len(got) != 1 {
				t.Errorf("userscript error notifications = %d, want 1", len(got))
			}
		})
	}
}

func TestIngestLastSyncOnlyMovesForward(t *testing.T) {
	e := newIngestEnv(t)
	steps := []struct {
		polledAt time.Time
		want     time.Time
	}{
		{ingestBase, ingestBase},
		{ingestBase.Add(-time.Hour), ingestBase},
		{ingestBase.Add(time.Hour), ingestBase.Add(time.Hour)},
	}
	for _, s := range steps {
		assertStatus(t, e.ingest(success(s.polledAt, nil)), http.StatusNoContent)
		if got := e.mustTracker(e.tracker.Slug).LastSync; !got.Equal(s.want) {
			t.Errorf("after ingesting %v: last_sync = %v, want %v", s.polledAt, got, s.want)
		}
	}
}

// B6: learning the join date from an older (e.g. cached) point must not move last_sync back.
func TestIngestFirstJoinDateKeepsLastSync(t *testing.T) {
	e := newIngestEnv(t)
	if err := e.trackerRepo.UpdateLastSync(e.ctx, e.tracker.Slug, ingestBase); err != nil {
		t.Fatalf("UpdateLastSync: %v", err)
	}
	joined := time.Date(2020, 5, 1, 0, 0, 0, 0, time.UTC)

	assertStatus(t, e.ingest(success(ingestBase.Add(-time.Hour), map[string]any{"join_date": joined})), http.StatusNoContent)

	tr := e.mustTracker(e.tracker.Slug)
	if tr.JoinDate == nil || !tr.JoinDate.Equal(joined) {
		t.Errorf("join_date = %v, want %v", tr.JoinDate, joined)
	}
	if !tr.LastSync.Equal(ingestBase) {
		t.Errorf("B6: last_sync = %v, want %v (it moved backwards)", tr.LastSync, ingestBase)
	}
}

// B23: a differing join date is flagged once, not on every ingest, and never overwritten.
func TestIngestJoinDateMismatchNotifiesOnce(t *testing.T) {
	e := newIngestEnv(t)
	stored := time.Date(2020, 5, 1, 0, 0, 0, 0, time.UTC)
	e.tracker.JoinDate = &stored
	if err := e.trackerRepo.Update(e.ctx, e.tracker); err != nil {
		t.Fatalf("set join date: %v", err)
	}
	other := time.Date(2021, 1, 1, 0, 0, 0, 0, time.UTC)

	for i := range 3 {
		assertStatus(t, e.ingest(success(ingestBase.Add(time.Duration(i)*time.Hour), map[string]any{"join_date": other})), http.StatusNoContent)
	}

	if got := e.notificationsTitled("Incorrect join date"); len(got) != 1 {
		t.Errorf("B23: join date notifications = %d, want 1", len(got))
	}
	if jd := e.mustTracker(e.tracker.Slug).JoinDate; jd == nil || !jd.Equal(stored) {
		t.Errorf("stored join date = %v, want %v (must not be overwritten)", jd, stored)
	}
}

// addCustomMetricDefinition gives the env tracker a definition declaring three custom metrics.
func (e *ingestEnv) addCustomMetricDefinition() {
	e.t.Helper()
	e.addDefinition(&domain.Definition{
		Slug:        e.tracker.Slug,
		Name:        "ingest test",
		DefaultURLs: []string{e.tracker.URL},
		CustomMetrics: map[string]domain.CustomMetricDef{
			"unique_uploads": {Type: domain.IntMT},
			"karma":          {Type: domain.FloatMT},
			"freeleech":      {Type: domain.ByteMT},
		},
	})
}

func (e *ingestEnv) customMetrics() map[string]string {
	e.t.Helper()
	rows, err := e.db.Query(`SELECT metric_key, value FROM tracker_custom_metrics WHERE tracker_slug = ?`, e.tracker.Slug)
	if err != nil {
		e.t.Fatalf("custom metrics: %v", err)
	}
	if err := rows.Err(); err != nil {
		e.t.Fatalf("custom metrics: %v", err)
	}

	defer rows.Close()
	out := map[string]string{}
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err != nil {
			e.t.Fatalf("scan: %v", err)
		}
		out[k] = v
	}
	return out
}

// B2: userscripts send custom metrics as plain JSON numbers; every declared type is stored.
func TestIngestCustomMetricsAllTypesStored(t *testing.T) {
	e := newIngestEnv(t)
	e.addCustomMetricDefinition()

	rec := e.ingest(success(ingestBase, map[string]any{"custom_metrics": map[string]any{
		"unique_uploads": 5, "karma": 1.5, "freeleech": 2048,
	}}))
	assertStatus(t, rec, http.StatusNoContent)

	got := e.customMetrics()
	for k, want := range map[string]string{"unique_uploads": "5", "karma": "1.5", "freeleech": "2048"} {
		if got[k] != want {
			t.Errorf("B2: custom metric %s = %q, want %q", k, got[k], want)
		}
	}
}

// B24: an undeclared or mistyped custom metric fails the whole ingest.
func TestIngestBadCustomMetricFailsWholeIngest(t *testing.T) {
	for name, metrics := range map[string]map[string]any{
		"undeclared key": {"unique_uploads": 5, "not_in_definition": 1},
		"wrong type":     {"unique_uploads": "lots"},
	} {
		t.Run(name, func(t *testing.T) {
			e := newIngestEnv(t)
			e.addCustomMetricDefinition()
			before := e.snapshotTables("data_points", "trackers", "tracker_custom_metrics", "user_group_events")

			rec := e.ingest(success(ingestBase, map[string]any{"custom_metrics": metrics}))
			if rec.Code < 400 || rec.Code >= 500 {
				t.Errorf("B24: status = %d, want 4xx; body: %s", rec.Code, rec.Body)
			}
			e.assertTablesUnchanged(before)
		})
	}
}

func (e *ingestEnv) addGroupDefinition() {
	e.t.Helper()
	uploaderTrack := "uploader"
	e.addDefinition(&domain.Definition{
		Slug:        e.tracker.Slug,
		Name:        "ingest test",
		DefaultURLs: []string{e.tracker.URL},
		UserGroups: []domain.UserGroup{
			{Name: "User", Tier: 0},
			{Name: "Member", Tier: 1},
			{Name: "Uploader", Tier: 1, Track: &uploaderTrack},
		},
	})
}

func (e *ingestEnv) groupEvents() []string {
	e.t.Helper()
	rows, err := e.db.Query(`SELECT coalesce(from_group, ''), to_group, event_type FROM user_group_events WHERE tracker_slug = ? ORDER BY id`, e.tracker.Slug)
	if err != nil {
		e.t.Fatalf("group events: %v", err)
	}
	if err := rows.Err(); err != nil {
		e.t.Fatalf("custom metrics: %v", err)
	}

	defer rows.Close()
	var out []string
	for rows.Next() {
		var from, to, typ string
		if err := rows.Scan(&from, &to, &typ); err != nil {
			e.t.Fatalf("scan: %v", err)
		}
		out = append(out, fmt.Sprintf("%s>%s:%s", from, to, typ))
	}
	return out
}

func TestIngestUserGroupEvents(t *testing.T) {
	e := newIngestEnv(t)
	e.addGroupDefinition()

	groups := []string{"User", "User", "Member", "User", "Uploader"}
	for i, g := range groups {
		assertStatus(t, e.ingest(success(ingestBase.Add(time.Duration(i)*time.Hour), map[string]any{"user_group": g})), http.StatusNoContent)
	}

	want := []string{
		">User:initial",
		"User>Member:promotion",
		"Member>User:demotion",
		"User>Uploader:promotion",
	}
	if got := e.groupEvents(); fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("group events = %v, want %v", got, want)
	}

	// B7: the notification text must read old -> new
	wantMsgs := map[string]string{
		"Promotion": "from User to Member",
		"Demotion":  "from Member to User",
	}
	for title, phrase := range wantMsgs {
		found := false
		for _, n := range e.notificationsTitled(e.tracker.Name + " " + title) {
			if strings.Contains(n.Message, phrase) {
				found = true
			}
		}
		if !found {
			t.Errorf("B7: no %s notification saying %q", title, phrase)
		}
	}
}

// B33: notifications raised while the ingest transaction is open (group promotions) are
// written through a repository outside the transaction, so they wait on SQLite's write
// lock until busy_timeout and are then lost. The request must stay fast and the
// notification must be saved.
func TestIngestNotificationsRaisedInsideTransactionAreSaved(t *testing.T) {
	e := newIngestEnv(t)
	e.addGroupDefinition()
	assertStatus(t, e.ingest(success(ingestBase, map[string]any{"user_group": "User"})), http.StatusNoContent)

	start := time.Now()
	assertStatus(t, e.ingest(success(ingestBase.Add(time.Hour), map[string]any{"user_group": "Member"})), http.StatusNoContent)
	if took := time.Since(start); took > 2*time.Second {
		t.Errorf("B33: ingest with a promotion took %v (waiting on the database lock)", took)
	}
	if got := e.notificationsTitled(e.tracker.Name + " Promotion"); len(got) != 1 {
		t.Errorf("B33: promotion notifications saved = %d, want 1", len(got))
	}
}

// B34: one ingest can raise several notifications (a join date mismatch and a group change);
// each must be sent, and a group step with nothing to report must not drop the others.
func TestIngestRaisesEveryNotification(t *testing.T) {
	stored := time.Date(2020, 5, 1, 0, 0, 0, 0, time.UTC)
	other := time.Date(2021, 1, 1, 0, 0, 0, 0, time.UTC)
	setup := func(t *testing.T) *ingestEnv {
		e := newIngestEnv(t)
		e.addGroupDefinition()
		e.tracker.JoinDate = &stored
		if err := e.trackerRepo.Update(e.ctx, e.tracker); err != nil {
			t.Fatalf("set join date: %v", err)
		}
		return e
	}

	t.Run("initial group event keeps join date notification", func(t *testing.T) {
		e := setup(t)
		assertStatus(t, e.ingest(success(ingestBase, map[string]any{"user_group": "User", "join_date": other})), http.StatusNoContent)
		if got := e.notificationsTitled("Incorrect join date"); len(got) != 1 {
			t.Errorf("B34: join date notifications = %d, want 1", len(got))
		}
	})

	t.Run("promotion and join date mismatch both notified", func(t *testing.T) {
		e := setup(t)
		assertStatus(t, e.ingest(success(ingestBase, map[string]any{"user_group": "User"})), http.StatusNoContent)
		assertStatus(t, e.ingest(success(ingestBase.Add(time.Hour), map[string]any{"user_group": "Member", "join_date": other})), http.StatusNoContent)
		if got := e.notificationsTitled(e.tracker.Name + " Promotion"); len(got) != 1 {
			t.Errorf("B34: promotion notifications = %d, want 1", len(got))
		}
		if got := e.notificationsTitled("Incorrect join date"); len(got) != 1 {
			t.Errorf("B34: join date notifications = %d, want 1", len(got))
		}
	})
}

// B3: a target the server can't evaluate must not break ingestion for its tracker.
func TestIngestWithUnevaluableTargetStillSucceeds(t *testing.T) {
	op, val := ">=", "10"
	targets := map[string]domain.Target{
		"metric target":        {TargetType: domain.MetricTarget, TargetRef: "upload", Operator: &op, TargetValue: &val},
		"unknown group target": {TargetType: domain.UserGroupTarget, TargetRef: "No Such Group"},
	}
	for name, target := range targets {
		t.Run(name, func(t *testing.T) {
			e := newIngestEnv(t)
			target.TrackerSlug = e.tracker.Slug
			if err := e.targetRepo.Create(e.ctx, &target); err != nil {
				t.Fatalf("create target: %v", err)
			}
			assertStatus(t, e.ingest(success(ingestBase, nil)), http.StatusNoContent)
			if _, err := e.dataPointRepo.GetByPK(e.ctx, e.tracker.Slug, ingestBase, domain.UserscriptSource); err != nil {
				t.Errorf("point not stored: %v", err)
			}
		})
	}
}

// B25: the same point twice is a conflict; the first one wins and the user is warned.
func TestIngestDuplicatePointIsConflict(t *testing.T) {
	e := newIngestEnv(t)
	assertStatus(t, e.ingest(success(ingestBase, nil)), http.StatusNoContent)
	before := e.snapshotTables("data_points", "trackers")
	warningsBefore := len(e.notificationsTitled("Ingestion pipeline failed"))

	rec := e.ingest(success(ingestBase.Add(300*time.Millisecond), map[string]any{"upload": 9999}))
	if rec.Code != http.StatusConflict {
		t.Errorf("B25: status = %d, want 409; body: %s", rec.Code, rec.Body)
	}
	e.assertTablesUnchanged(before)

	all, _ := e.notificationRepo.GetAll(e.ctx)
	warnings := 0
	for _, n := range all {
		if n.Type == domain.WarningNotif {
			warnings++
		}
	}
	if warnings-warningsBefore != 1 {
		t.Errorf("warning notifications after duplicate = %d, want 1", warnings-warningsBefore)
	}
}

// B12: an error report notifies once per failure session; reports without a session always do.
func TestIngestErrorReportsNotifyOncePerSession(t *testing.T) {
	e := newIngestEnv(t)
	steps := []struct {
		session string
		want    int // cumulative userscript-error notifications
	}{
		{"S1", 1},
		{"S1", 1},
		{"S1", 1},
		{"S2", 2},
		{"", 3},
		{"", 4},
	}
	for i, s := range steps {
		assertStatus(t, e.ingest(failure(s.session)), http.StatusOK)
		if got := len(e.notificationsTitled("Userscript error")); got != s.want {
			t.Errorf("B12: after report %d (session %q): notifications = %d, want %d", i+1, s.session, got, s.want)
		}
	}
	if n := e.rowCount("data_points", ""); n != 0 {
		t.Errorf("error reports stored %d data points", n)
	}
}
