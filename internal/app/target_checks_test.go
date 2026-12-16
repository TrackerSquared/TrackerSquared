package app

import (
	"net/http"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

// targetMetCount and targetLostCount count the target notifications sent so far.
func (e *testEnv) targetMetCount() int {
	e.t.Helper()
	return e.rowCount("notifications", "type = ?", domain.TargetMet)
}

func (e *testEnv) targetLostCount() int {
	e.t.Helper()
	return e.rowCount("notifications", "type = ?", domain.TargetLost)
}

func (e *testEnv) targetCompleted(id int64) bool {
	e.t.Helper()
	target, err := e.targetRepo.GetTarget(e.ctx, id)
	if err != nil {
		e.t.Fatalf("GetTarget %d: %v", id, err)
	}
	return target.IsCompleted
}

// Viewing targets is a pure read: it reports progress but stores nothing and sends nothing,
// even when the data already meets a target that is not yet marked completed.
func TestGetTargetsHasNoSideEffects(t *testing.T) {
	e := newTestEnv(t)
	tr := e.targetTracker("tgt")
	target := e.createTarget(tr.Slug, map[string]any{"target_type": "user_group", "target_ref": "Power"})
	e.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: ingestBase, DataSource: domain.APISource, Upload: new(int64(6000))})
	before := e.snapshotTables("targets", "notifications")

	for _, path := range []string{"/api/targets", trackerTargetsURL(tr.Slug), targetURL(target.ID)} {
		rec := e.do(http.MethodGet, path, nil)
		assertStatus(t, rec, http.StatusOK)
	}
	e.assertTablesUnchanged(before)

	rec := e.do(http.MethodGet, targetURL(target.ID), nil)
	got := decodeJSON[domain.TargetProgression](t, rec)
	if len(got.GroupProgression) != 1 || !got.GroupProgression[0].IsMet {
		t.Errorf("GET target progression = %+v, want Power reported as met", got.GroupProgression)
	}
}

// Adding a data point by hand re-checks the tracker's targets, once per change.
func TestManualDataPointCompletesTarget(t *testing.T) {
	e := newTestEnv(t)
	tr := e.targetTracker("tgt")
	target := e.createTarget(tr.Slug, map[string]any{"target_type": "user_group", "target_ref": "Power"})

	assertStatus(t, e.do(http.MethodPost, dataURL(tr.Slug, nil, ""), map[string]any{"source": "api", "upload": 6000, "timestamp": ingestBase}), http.StatusNoContent)
	if !e.targetCompleted(target.ID) {
		t.Errorf("target not completed after posting a point that meets it")
	}
	if e.targetMetCount() != 1 {
		t.Errorf("target met notifications = %d, want 1", e.targetMetCount())
	}

	// a second point that still meets it changes nothing
	assertStatus(t, e.do(http.MethodPost, dataURL(tr.Slug, nil, ""), map[string]any{"source": "api", "upload": 7000, "timestamp": ingestBase.Add(time.Hour)}), http.StatusNoContent)
	if e.targetMetCount() != 1 {
		t.Errorf("target met notifications after a second point = %d, want still 1", e.targetMetCount())
	}
}

// Editing a point by hand re-checks the tracker's targets.
func TestManualDataPointUpdateLosesTarget(t *testing.T) {
	e := newTestEnv(t)
	tr := e.targetTracker("tgt")
	target := e.createTarget(tr.Slug, map[string]any{"target_type": "user_group", "target_ref": "Power"})
	assertStatus(t, e.do(http.MethodPost, dataURL(tr.Slug, nil, ""), map[string]any{"source": "api", "upload": 6000, "timestamp": ingestBase}), http.StatusNoContent)

	ts := ingestBase
	assertStatus(t, e.do(http.MethodPut, dataURL(tr.Slug, &ts, "api"), map[string]any{"upload": 10}), http.StatusNoContent)
	if e.targetCompleted(target.ID) {
		t.Errorf("target still completed after the point was edited below the requirement")
	}
	if e.targetLostCount() != 1 {
		t.Errorf("target lost notifications = %d, want 1", e.targetLostCount())
	}
}

// Deleting any point re-checks targets, not only deleting the latest one: here the latest
// point has no upload, so the met value is backfilled from the older point being deleted.
func TestManualDataPointDeleteOlderPointLosesTarget(t *testing.T) {
	e := newTestEnv(t)
	tr := e.targetTracker("tgt")
	target := e.createTarget(tr.Slug, map[string]any{"target_type": "user_group", "target_ref": "Power"})
	assertStatus(t, e.do(http.MethodPost, dataURL(tr.Slug, nil, ""), map[string]any{"source": "api", "upload": 6000, "timestamp": ingestBase}), http.StatusNoContent)
	assertStatus(t, e.do(http.MethodPost, dataURL(tr.Slug, nil, ""), map[string]any{"source": "api", "seeding": 3, "timestamp": ingestBase.Add(time.Hour)}), http.StatusNoContent)
	if !e.targetCompleted(target.ID) {
		t.Fatalf("setup: target not completed")
	}

	ts := ingestBase
	assertStatus(t, e.do(http.MethodDelete, dataURL(tr.Slug, &ts, "api"), nil), http.StatusNoContent)
	if e.targetCompleted(target.ID) {
		t.Errorf("target still completed after deleting the only point that met it")
	}
	if e.targetLostCount() != 1 {
		t.Errorf("target lost notifications = %d, want 1", e.targetLostCount())
	}
}

// Bulk changes re-check targets for every tracker they touch.
func TestBulkDeleteLosesTarget(t *testing.T) {
	e := newTestEnv(t)
	tr := e.targetTracker("tgt")
	target := e.createTarget(tr.Slug, map[string]any{"target_type": "user_group", "target_ref": "Power"})
	assertStatus(t, e.do(http.MethodPost, dataURL(tr.Slug, nil, ""), map[string]any{"source": "api", "upload": 6000, "timestamp": ingestBase}), http.StatusNoContent)

	body := map[string]any{"action": "delete", "points": []domain.DataPK{{TrackerSlug: tr.Slug, Timestamp: ingestBase, DataSource: domain.APISource}}}
	assertStatus(t, e.do(http.MethodPost, "/api/data/bulk", body), http.StatusOK)
	if e.targetCompleted(target.ID) {
		t.Errorf("target still completed after its only point was bulk deleted")
	}
	if e.targetLostCount() != 1 {
		t.Errorf("target lost notifications = %d, want 1", e.targetLostCount())
	}
}

// An ingest that meets a target completes it with exactly one notification.
func TestIngestCompletesTargetOnce(t *testing.T) {
	e := newIngestEnv(t)
	e.addIngestTargetDefinition()
	target := e.createTarget(e.tracker.Slug, map[string]any{"target_type": "user_group", "target_ref": "Power"})

	assertStatus(t, e.ingest(success(ingestBase, map[string]any{"upload": 6000})), http.StatusNoContent)
	if !e.targetCompleted(target.ID) {
		t.Errorf("target not completed after an ingest that meets it")
	}
	if e.targetMetCount() != 1 {
		t.Errorf("target met notifications = %d, want 1", e.targetMetCount())
	}
}

// A failed ingest is rolled back, so it must not complete targets or notify about them,
// even though the point would have met the target.
func TestFailedIngestDoesNotTouchTargets(t *testing.T) {
	e := newIngestEnv(t)
	e.addIngestTargetDefinition()
	target := e.createTarget(e.tracker.Slug, map[string]any{"target_type": "user_group", "target_ref": "Power"})

	// the bad custom metric fails the ingest after the point has been added in the transaction
	rec := e.ingest(success(ingestBase, map[string]any{"upload": 6000, "custom_metrics": map[string]any{"unique_uploads": "lots"}}))
	if rec.Code < 400 || rec.Code >= 500 {
		t.Fatalf("status = %d, want 4xx; body: %s", rec.Code, rec.Body)
	}
	if e.targetCompleted(target.ID) {
		t.Errorf("target completed by a rolled-back ingest")
	}
	if e.targetMetCount() != 0 {
		t.Errorf("target met notifications = %d, want 0 for a rolled-back ingest", e.targetMetCount())
	}
	// the stored notification rolls back with the transaction, but a webhook send cannot
	for _, n := range e.shoutrrr.Sent() {
		if n.Type == domain.TargetMet {
			t.Errorf("webhook sent %q for a rolled-back ingest", n.Title)
		}
	}
}

// addIngestTargetDefinition gives the ingest tracker a Power group (upload 5000) and a
// declared custom metric.
func (e *ingestEnv) addIngestTargetDefinition() {
	e.t.Helper()
	upload := units.ByteSize(5000)
	e.addDefinition(&domain.Definition{
		Slug:          e.tracker.Slug,
		Name:          "ingest test",
		DefaultURLs:   []string{e.tracker.URL},
		CustomMetrics: map[string]domain.CustomMetricDef{"unique_uploads": {Type: domain.IntMT}},
		UserGroups: []domain.UserGroup{
			{Name: "User", Tier: 0},
			{Name: "Power", Tier: 1, Requirements: domain.Requirements{Upload: &upload}},
		},
	})
}

// The GET response reports completion from live progress for every target type, even
// before a check has stored it.
func TestGetTargetsReportsLiveCompletion(t *testing.T) {
	e := newTestEnv(t)
	tr := e.targetTracker("tgt")
	ids := map[string]int64{}
	for _, body := range []map[string]any{
		{"target_type": "user_group", "target_ref": "Power"},
		{"target_type": "milestone", "target_ref": "Seeder"},
		{"target_type": "unlock", "target_ref": "invites"},
	} {
		ids[body["target_type"].(string)] = e.createTarget(tr.Slug, body).ID
	}
	e.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: ingestBase, DataSource: domain.APISource, Upload: new(int64(6000))})

	for kind, id := range ids {
		got := decodeJSON[domain.TargetProgression](t, e.do(http.MethodGet, targetURL(id), nil))
		if !got.IsCompleted {
			t.Errorf("%s target: is_completed = false, want true from live progress", kind)
		}
	}
	all := decodeJSON[[]domain.TargetProgression](t, e.do(http.MethodGet, "/api/targets", nil))
	for _, p := range all {
		if !p.IsCompleted {
			t.Errorf("GET /api/targets: %s target is_completed = false, want true", p.TargetType)
		}
	}
}
