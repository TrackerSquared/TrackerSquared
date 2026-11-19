package repository

import (
	"context"
	"encoding/json"
	"reflect"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// changeTrigger is how a real "tokens went up by more than 3 since the last sync" automation
// is stored: AND > change > AND > leaf.
func changeTrigger(amount string) string {
	return `{"operator":"AND","triggers":[{"operator":"change","triggers":[{"operator":"AND","triggers":[{"operator":">","metric":"tokens","amount":"3"}]}],"amount":"` + amount + `"}]}`
}

var previousSyncTrigger = changeTrigger("1m")

const notifyActions = `[{"action_type":"notification","action_target":"send","action_payload":{"message":"Tokens increased!"}}]`

// seedAutomationRow inserts an automation row as stored JSON, bypassing the repository, and
// links it to trackerSlug.
func seedAutomationRow(t *testing.T, r *AutomationsRepository, trackerSlug string, name, triggers string) int64 {
	t.Helper()
	res, err := r.db.Exec(`INSERT INTO automations (name, enabled, cooldown_seconds, triggers, actions) VALUES (?, 1, 0, ?, ?)`, name, triggers, notifyActions)
	if err != nil {
		t.Fatalf("seed automation %s: %v", name, err)
	}
	id, _ := res.LastInsertId()
	if _, err := r.db.Exec(`INSERT INTO automations_trackers (tracker_slug, automation_id, last_triggered) VALUES (?, ?, '0001-01-01 00:00:00')`, trackerSlug, id); err != nil {
		t.Fatalf("link automation %d: %v", id, err)
	}
	return id
}

func newAutomationsRepo(t *testing.T) *AutomationsRepository {
	t.Helper()
	db := newTestDB(t)
	return NewAutomationsRepository(db, NewTransactor(db))
}

func storedTrigger(t *testing.T, a *domain.Automation) string {
	t.Helper()
	v, err := a.Trigger.ToTrigger().Value()
	if err != nil {
		t.Fatalf("Value: %v", err)
	}
	return v.(string)
}

func sameJSON(t *testing.T, a, b string) bool {
	t.Helper()
	var x, y any
	if err := json.Unmarshal([]byte(a), &x); err != nil {
		t.Fatalf("unmarshal %s: %v", a, err)
	}
	if err := json.Unmarshal([]byte(b), &y); err != nil {
		t.Fatalf("unmarshal %s: %v", b, err)
	}
	return reflect.DeepEqual(x, y)
}

// A stored 1m change trigger (the frontend's "Previous sync") loads through every read, and
// reads back exactly as stored.
func TestAutomationWithPreviousSyncChangeLoads(t *testing.T) {
	ctx := context.Background()
	r := newAutomationsRepo(t)
	tr := seedTracker(t, r.db, "mam", true)
	id := seedAutomationRow(t, r, tr, "MAM Tokens increase", previousSyncTrigger)

	all, err := r.Get(ctx)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	byTracker, err := r.GetByTrackerSlug(ctx, tr)
	if err != nil {
		t.Fatalf("GetByTrackerSlug: %v", err)
	}
	single, err := r.GetByAutomationID(ctx, id)
	if err != nil {
		t.Fatalf("GetByAutomationID: %v", err)
	}
	for name, list := range map[string][]*domain.Automation{"Get": all, "GetByTrackerSlug": byTracker, "GetByAutomationID": {single}} {
		if len(list) != 1 || list[0].ID != id {
			t.Errorf("%s = %v, want just automation %d", name, list, id)
			continue
		}
		if got := storedTrigger(t, list[0]); !sameJSON(t, got, previousSyncTrigger) {
			t.Errorf("%s trigger = %s, want %s", name, got, previousSyncTrigger)
		}
	}
}

// Creating and updating with a 1m change stores it unchanged.
func TestAutomationPreviousSyncChangeRoundTrips(t *testing.T) {
	ctx := context.Background()
	r := newAutomationsRepo(t)
	tr := seedTracker(t, r.db, "mam", true)

	var trigger domain.Trigger
	if err := trigger.Scan(previousSyncTrigger); err != nil {
		t.Fatalf("Scan: %v", err)
	}
	node, err := trigger.ToNode()
	if err != nil {
		t.Fatalf("ToNode: %v", err)
	}
	auto := &domain.Automation{Name: "tokens", IsEnabled: true, Trigger: node, Actions: domain.Actions{}}
	if err := r.Create(ctx, auto); err != nil {
		t.Fatalf("Create: %v", err)
	}
	if err := r.LinkTrackersToAutomation(ctx, auto.ID, []string{tr}); err != nil {
		t.Fatalf("LinkTrackersToAutomation: %v", err)
	}
	var raw string
	if err := r.db.QueryRow(`SELECT triggers FROM automations WHERE id = ?`, auto.ID).Scan(&raw); err != nil {
		t.Fatalf("read row: %v", err)
	}
	if !sameJSON(t, raw, previousSyncTrigger) {
		t.Errorf("stored trigger = %s, want %s", raw, previousSyncTrigger)
	}

	auto.Name = "renamed"
	if err := r.Update(ctx, auto); err != nil {
		t.Fatalf("Update: %v", err)
	}
	got, err := r.GetByAutomationID(ctx, auto.ID)
	if err != nil {
		t.Fatalf("GetByAutomationID after update: %v", err)
	}
	if s := storedTrigger(t, got); !sameJSON(t, s, previousSyncTrigger) {
		t.Errorf("trigger after update = %s, want %s", s, previousSyncTrigger)
	}
}

// Every automation linked to a tracker comes back with its own trackers and stored trigger,
// whatever mix of trigger shapes they use.
func TestAutomationsLoadMixedTriggers(t *testing.T) {
	ctx := context.Background()
	r := newAutomationsRepo(t)
	mam := seedTracker(t, r.db, "mam", true)
	ant := seedTracker(t, r.db, "ant", true)
	triggers := map[string]string{
		"previous sync": previousSyncTrigger,
		"timed change":  `{"operator":"change","amount":"1d","triggers":[{"operator":">=","metric":"bonus_points","amount":"100"}]}`,
		"comparison":    `{"operator":"AND","triggers":[{"operator":">=","metric":"bonus_points","amount":"80000"}]}`,
		"trigger time":  `{"operator":"AND","triggers":[{"operator":">=","metric":"trigger_time","amount":"2026-10-04T11:18:00Z"}]}`,
	}
	ids := map[int64]string{}
	for name, trigger := range triggers {
		ids[seedAutomationRow(t, r, mam, name, trigger)] = name
	}
	antOnly := seedAutomationRow(t, r, ant, "ant", `{"operator":"TRUE"}`)

	all, err := r.Get(ctx)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if len(all) != len(triggers)+1 {
		t.Errorf("Get = %d automations, want %d", len(all), len(triggers)+1)
	}
	forMAM, err := r.GetByTrackerSlug(ctx, mam)
	if err != nil {
		t.Fatalf("GetByTrackerSlug: %v", err)
	}
	if len(forMAM) != len(triggers) {
		t.Errorf("GetByTrackerSlug(MAM) = %d automations, want %d", len(forMAM), len(triggers))
	}
	for _, a := range forMAM {
		name, ok := ids[a.ID]
		if !ok {
			t.Errorf("GetByTrackerSlug(MAM) returned automation %d, which isn't linked to it", a.ID)
			continue
		}
		if got := storedTrigger(t, a); !sameJSON(t, got, triggers[name]) {
			t.Errorf("%s trigger = %s, want %s", name, got, triggers[name])
		}
		if len(a.Trackers) != 1 || a.Trackers[0].TrackerSlug != mam {
			t.Errorf("%s trackers = %+v, want just MAM (%s)", name, a.Trackers, mam)
		}
	}
	if a, err := r.GetByAutomationID(ctx, antOnly); err != nil || len(a.Trackers) != 1 || a.Trackers[0].TrackerSlug != ant {
		t.Errorf("GetByAutomationID(ant) = %+v, %v; want linked to ANT only", a, err)
	}
}

// A stored change trigger with an empty amount is malformed: reading it is an error, never a
// half-built automation.
func TestAutomationWithEmptyChangeAmountFailsToLoad(t *testing.T) {
	r := newAutomationsRepo(t)
	tr := seedTracker(t, r.db, "mam", true)
	id := seedAutomationRow(t, r, tr, "MAM Tokens increase", changeTrigger(""))

	if a, err := r.GetByAutomationID(context.Background(), id); err == nil {
		t.Errorf("GetByAutomationID = %+v, want an error", a)
	}
}
