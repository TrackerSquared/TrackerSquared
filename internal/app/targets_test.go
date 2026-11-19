package app

import (
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"net/http"
	"strings"
	"testing"
)

func targetURL(id int64) string { return fmt.Sprintf("/api/targets/%d", id) }

func trackerTargetsURL(trackerSlug string) string {
	return fmt.Sprintf("/api/trackers/%s/targets", trackerSlug)
}

// targetTracker seeds a tracker whose definition has groups User and Power (upload 5000,
// unlocks invites) and milestone Seeder.
func (e *testEnv) targetTracker(slug string) *domain.Tracker {
	e.t.Helper()
	upload := units.ByteSize(5000)
	e.addDefinition(&domain.Definition{
		Slug: slug, Name: "Target " + slug, DefaultURLs: []string{fmt.Sprintf("https://%s.example", strings.ToLower(slug))},
		UserGroups: []domain.UserGroup{
			{Name: "User", Tier: 0},
			{Name: "Power", Tier: 1, Requirements: domain.Requirements{Upload: &upload}, Unlocks: []domain.Unlock{{Type: "invites"}}},
		},
		Milestones: []domain.Milestone{{Name: "Seeder", Requirements: domain.Requirements{Upload: &upload}}},
	})
	tr := e.seedTracker(slug, true)
	if tr.Definition.Slug != slug {
		e.t.Fatalf("tracker definition = %q, want %s", tr.Definition.Slug, slug)
	}
	return tr
}

func (e *testEnv) createTarget(trackerSlug string, body map[string]any) domain.Target {
	e.t.Helper()
	rec := e.do(http.MethodPost, trackerTargetsURL(trackerSlug), body)
	assertStatus(e.t, rec, http.StatusCreated)
	return decodeJSON[domain.Target](e.t, rec)
}

func TestCreateAndListTargets(t *testing.T) {
	e := newTestEnv(t)
	tr, other := e.targetTracker("tgt"), e.targetTracker("oth")
	created := e.createTarget(tr.Slug, map[string]any{"target_type": "user_group", "target_ref": "Power"})
	if created.ID == 0 || created.TrackerSlug != tr.Slug || created.IsCompleted || created.AchievedAt != nil || created.CreatedAt.IsZero() {
		t.Errorf("created = %+v, want an id, this tracker, not completed, a created_at", created)
	}
	e.createTarget(tr.Slug, map[string]any{"target_type": "milestone", "target_ref": "Seeder"})
	e.createTarget(other.Slug, map[string]any{"target_type": "unlock", "target_ref": "invites"})

	rec := e.do(http.MethodGet, "/api/targets", nil)
	assertStatus(t, rec, http.StatusOK)
	if all := decodeJSON[[]domain.TargetProgression](t, rec); len(all) != 3 {
		t.Errorf("GET /api/targets = %d targets, want 3", len(all))
	}

	rec = e.do(http.MethodGet, trackerTargetsURL(tr.Slug), nil)
	assertStatus(t, rec, http.StatusOK)
	mine := decodeJSON[[]domain.TargetProgression](t, rec)
	if len(mine) != 2 {
		t.Fatalf("tracker targets = %d, want 2", len(mine))
	}
	for _, p := range mine {
		if p.TrackerSlug != tr.Slug {
			t.Errorf("tracker targets include tracker %s", p.TrackerSlug)
		}
		if p.TargetType == domain.UserGroupTarget && (len(p.GroupProgression) != 1 || p.GroupProgression[0].Name != "Power") {
			t.Errorf("group target progression = %+v, want Power's", p.GroupProgression)
		}
	}

	rec = e.do(http.MethodGet, targetURL(created.ID), nil)
	assertStatus(t, rec, http.StatusOK)
	if got := decodeJSON[domain.TargetProgression](t, rec); got.ID != created.ID || got.TargetRef != "Power" {
		t.Errorf("GET target = %+v, want target %d for Power", got, created.ID)
	}
}

func TestTargetsEmptyListIsArray(t *testing.T) {
	e := newTestEnv(t)
	tr := e.targetTracker("tgt")
	for _, path := range []string{"/api/targets", trackerTargetsURL(tr.Slug)} {
		rec := e.do(http.MethodGet, path, nil)
		assertStatus(t, rec, http.StatusOK)
		if body := strings.TrimSpace(rec.Body.String()); body != "[]" {
			t.Errorf("%s body = %s, want []", path, body)
		}
	}
}

// A target has to point at something the tracker's definition has; otherwise it is rejected
// at creation and never stored.
func TestCreateTargetRejected(t *testing.T) {
	cases := []struct {
		name string
		body any
		bug  string
	}{
		{"malformed json", `{"target_type":`, ""},
		{"unknown field", map[string]any{"target_type": "user_group", "target_ref": "Power", "colour": "red"}, ""},
		{"unknown type", map[string]any{"target_type": "rank", "target_ref": "Power"}, ""},
		{"metric without operator", map[string]any{"target_type": "metric", "target_ref": "upload", "target_value": "1"}, ""},
		{"unknown group", map[string]any{"target_type": "user_group", "target_ref": "Nope"}, "B3: "},
		{"unknown milestone", map[string]any{"target_type": "milestone", "target_ref": "Nope"}, "B3: "},
		{"unknown unlock", map[string]any{"target_type": "unlock", "target_ref": "Nope"}, "B3: "},
		{"empty ref", map[string]any{"target_type": "user_group", "target_ref": ""}, "B3: "},
		{"server-set completion", map[string]any{"target_type": "user_group", "target_ref": "Power", "is_completed": true}, "B15: "},
		{"other tracker slug", map[string]any{"target_type": "user_group", "target_ref": "Power", "tracker_slug": "other"}, "B15: "},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.targetTracker("tgt")
			before := e.snapshotTables("targets")
			rec := e.do(http.MethodPost, trackerTargetsURL(tr.Slug), c.body)
			if rec.Code != http.StatusBadRequest {
				t.Errorf("%sstatus = %d, want 400; body: %s", c.bug, rec.Code, strings.TrimSpace(rec.Body.String()))
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// B3: metric targets aren't supported yet, so creating one, or changing a target into one,
// is refused with 501 and stores nothing; the listings keep working.
func TestMetricTargetsNotSupported(t *testing.T) {
	e := newTestEnv(t)
	tr := e.targetTracker("tgt")
	created := e.createTarget(tr.Slug, map[string]any{"target_type": "user_group", "target_ref": "Power"})
	metric := map[string]any{"target_type": "metric", "target_ref": "upload", "operator": ">=", "target_value": "1000"}

	before := e.snapshotTables("targets")
	if rec := e.do(http.MethodPost, trackerTargetsURL(tr.Slug), metric); rec.Code != http.StatusNotImplemented {
		t.Errorf("POST metric target: status = %d, want 501", rec.Code)
	}
	if rec := e.do(http.MethodPut, targetURL(created.ID), metric); rec.Code != http.StatusNotImplemented {
		t.Errorf("PUT to a metric target: status = %d, want 501", rec.Code)
	}
	e.assertTablesUnchanged(before)

	for _, path := range []string{"/api/targets", trackerTargetsURL(tr.Slug), targetURL(created.ID)} {
		if rec := e.do(http.MethodGet, path, nil); rec.Code != http.StatusOK {
			t.Errorf("GET %s = %d, want 200", path, rec.Code)
		}
	}
}

func TestUpdateTarget(t *testing.T) {
	e := newTestEnv(t)
	tr := e.targetTracker("tgt")
	created := e.createTarget(tr.Slug, map[string]any{"target_type": "user_group", "target_ref": "Power"})

	assertStatus(t, e.do(http.MethodPut, targetURL(created.ID), map[string]any{"target_type": "milestone", "target_ref": "Seeder"}), http.StatusNoContent)
	rec := e.do(http.MethodGet, targetURL(created.ID), nil)
	assertStatus(t, rec, http.StatusOK)
	if got := decodeJSON[domain.TargetProgression](t, rec); got.TargetType != domain.MilestoneTarget || got.TargetRef != "Seeder" || got.TrackerSlug != tr.Slug {
		t.Errorf("after PUT: %+v, want a Seeder milestone target on tracker %s", got.Target, tr.Slug)
	}
}

// PUT can't move a target to another tracker, mark it completed or point it at nothing.
func TestUpdateTargetRejected(t *testing.T) {
	cases := []struct {
		name string
		body func(created domain.Target) map[string]any
		bug  string
	}{
		{"unknown type", func(domain.Target) map[string]any {
			return map[string]any{"target_type": "rank", "target_ref": "Power"}
		}, ""},
		{"unknown ref", func(domain.Target) map[string]any {
			return map[string]any{"target_type": "user_group", "target_ref": "Nope"}
		}, "B3: "},
		{"different tracker", func(c domain.Target) map[string]any {
			return map[string]any{"target_type": "user_group", "target_ref": "Power", "tracker_slug": c.TrackerSlug + "-other"}
		}, "B15: "},
		{"completion", func(domain.Target) map[string]any {
			return map[string]any{"target_type": "user_group", "target_ref": "Power", "is_completed": true}
		}, "B15: "},
		{"different id", func(c domain.Target) map[string]any {
			return map[string]any{"target_type": "user_group", "target_ref": "Power", "id": c.ID + 1}
		}, "B15: "},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newTestEnv(t)
			tr := e.targetTracker("tgt")
			e.targetTracker("oth")
			created := e.createTarget(tr.Slug, map[string]any{"target_type": "user_group", "target_ref": "Power"})
			before := e.snapshotTables("targets")
			rec := e.do(http.MethodPut, targetURL(created.ID), c.body(created))
			if rec.Code != http.StatusBadRequest {
				t.Errorf("%sstatus = %d, want 400", c.bug, rec.Code)
			}
			e.assertTablesUnchanged(before)
		})
	}
}

func TestDeleteTarget(t *testing.T) {
	e := newTestEnv(t)
	tr := e.targetTracker("tgt")
	gone := e.createTarget(tr.Slug, map[string]any{"target_type": "user_group", "target_ref": "Power"})
	kept := e.createTarget(tr.Slug, map[string]any{"target_type": "milestone", "target_ref": "Seeder"})
	assertStatus(t, e.do(http.MethodDelete, targetURL(gone.ID), nil), http.StatusNoContent)
	if n := e.rowCount("targets", "id = ?", gone.ID); n != 0 {
		t.Errorf("deleted target still stored")
	}
	if n := e.rowCount("targets", "id = ?", kept.ID); n != 1 {
		t.Errorf("other target removed")
	}
}

// B16: a target that doesn't exist is a 404, not a 500.
func TestUnknownTargetIsNotFound(t *testing.T) {
	e := newTestEnv(t)
	tr := e.targetTracker("tgt")
	e.createTarget(tr.Slug, map[string]any{"target_type": "user_group", "target_ref": "Power"})
	for _, r := range []struct {
		method string
		body   any
	}{
		{http.MethodGet, nil},
		{http.MethodPut, map[string]any{"target_type": "user_group", "target_ref": "Power"}},
		{http.MethodDelete, nil},
	} {
		t.Run(r.method, func(t *testing.T) {
			before := e.snapshotTables("targets")
			if rec := e.do(r.method, targetURL(999), r.body); rec.Code != http.StatusNotFound {
				t.Errorf("B16: status = %d, want 404", rec.Code)
			}
			e.assertTablesUnchanged(before)
		})
	}
	for _, method := range []string{http.MethodGet, http.MethodDelete} {
		if rec := e.do(method, "/api/targets/abc", nil); rec.Code != http.StatusBadRequest {
			t.Errorf("%s non-numeric id: status = %d, want 400", method, rec.Code)
		}
	}
	for _, method := range []string{http.MethodGet, http.MethodPost} {
		if rec := e.do(method, trackerTargetsURL("missing"), map[string]any{"target_type": "user_group", "target_ref": "Power"}); rec.Code != http.StatusNotFound {
			t.Errorf("%s targets of unknown tracker: status = %d, want 404", method, rec.Code)
		}
	}
}
