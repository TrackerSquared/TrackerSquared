package service

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"slices"
	"testing"
	"time"
)

// targetFixture: a tracker whose definition has groups User (tier 0), Power (upload 5000,
// unlocks invites) and Elite (upload 50000, also unlocks invites), and milestone Seeder
// (bonus 100). The tracker starts with upload 1000, bonus 10, and one target of each kind.
func targetFixture(t *testing.T) (*testApp, *domain.Tracker, map[string]*domain.Target) {
	a := newTestApp(t)
	a.addDefinition(&domain.Definition{
		Slug: "tgt", Name: "Target tracker", DefaultURLs: []string{"https://tgt.example"},
		UserGroups: []domain.UserGroup{
			{Name: "User", Tier: 0},
			{Name: "Power", Tier: 1, Requirements: domain.Requirements{Upload: byteSize(5000)}, Unlocks: []domain.Unlock{{Type: "invites"}}},
			{Name: "Elite", Tier: 2, Requirements: domain.Requirements{Upload: byteSize(50000)}, Unlocks: []domain.Unlock{{Type: "invites"}}},
		},
		Milestones: []domain.Milestone{{Name: "Seeder", Requirements: domain.Requirements{BonusPoints: new(100.0)}}},
	})
	tr := a.seedTracker("tgt", true)
	if tr.Definition.Slug != "tgt" {
		t.Fatalf("tracker definition = %q, want tgt", tr.Definition.Slug)
	}
	a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime, DataSource: domain.APISource, Upload: new(int64(1000)), BonusPoints: new(10.0)})

	targets := map[string]*domain.Target{
		"group":     {TrackerSlug: tr.Slug, TargetType: domain.UserGroupTarget, TargetRef: "Power"},
		"milestone": {TrackerSlug: tr.Slug, TargetType: domain.MilestoneTarget, TargetRef: "Seeder"},
		"unlock":    {TrackerSlug: tr.Slug, TargetType: domain.UnlockTarget, TargetRef: "invites"},
	}
	for name, target := range targets {
		if err := a.targetRepo.Create(a.ctx, target); err != nil {
			t.Fatalf("create %s target: %v", name, err)
		}
	}
	return a, tr, targets
}

func (a *testApp) storedTarget(id int64) *domain.Target {
	a.t.Helper()
	target, err := a.targetRepo.GetTarget(a.ctx, id)
	if err != nil {
		a.t.Fatalf("GetTarget %d: %v", id, err)
	}
	return target
}

func changedIDs(changed []domain.Target) []int64 {
	ids := []int64{}
	for _, c := range changed {
		ids = append(ids, c.ID)
	}
	slices.Sort(ids)
	return ids
}

func targetIDs(targets map[string]*domain.Target, names ...string) []int64 {
	ids := []int64{}
	for _, n := range names {
		ids = append(ids, targets[n].ID)
	}
	slices.Sort(ids)
	return ids
}

// Targets flip when progress crosses them, each flip is stored with one notification, and
// checking again without new data changes nothing.
func TestTargetsFollowProgress(t *testing.T) {
	a, tr, targets := targetFixture(t)
	met := func() int { return a.rowCount("notifications", "type = ?", domain.TargetMet) }
	lost := func() int { return a.rowCount("notifications", "type = ?", domain.TargetLost) }

	changed, err := a.targets.CheckTrackerTargets(a.ctx, tr.Slug)
	if err != nil {
		t.Fatalf("CheckTrackerTargets: %v", err)
	}
	if len(changed) != 0 || met() != 0 || lost() != 0 {
		t.Errorf("nothing reached: changed %v, %d met / %d lost notifications, want none", changedIDs(changed), met(), lost())
	}

	// upload 6000 and bonus 200: everything is reached
	before := time.Now().UTC().Truncate(time.Second)
	a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime.Add(time.Hour), DataSource: domain.APISource, Upload: new(int64(6000)), BonusPoints: new(200.0)})
	changed, err = a.targets.CheckTrackerTargets(a.ctx, tr.Slug)
	if err != nil {
		t.Fatalf("CheckTrackerTargets: %v", err)
	}
	if got, want := changedIDs(changed), targetIDs(targets, "group", "milestone", "unlock"); !slices.Equal(got, want) {
		t.Errorf("B9: changed targets = %v, want %v", got, want)
	}
	for name, target := range targets {
		s := a.storedTarget(target.ID)
		if !s.IsCompleted || s.AchievedAt == nil || s.AchievedAt.Before(before) {
			t.Errorf("%s target after reaching it: completed %v, achieved_at %v; want completed now", name, s.IsCompleted, s.AchievedAt)
		}
	}
	if met() != 3 || lost() != 0 {
		t.Errorf("after reaching: %d met / %d lost notifications, want 3 / 0", met(), lost())
	}

	changed, err = a.targets.CheckTrackerTargets(a.ctx, tr.Slug)
	if err != nil {
		t.Fatalf("CheckTrackerTargets: %v", err)
	}
	if len(changed) != 0 || met() != 3 || lost() != 0 {
		t.Errorf("checked again: changed %v, %d met / %d lost notifications, want none new", changedIDs(changed), met(), lost())
	}

	// upload drops to 2000; bonus is still 200 from the earlier point
	a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime.Add(2 * time.Hour), DataSource: domain.APISource, Upload: new(int64(2000))})
	changed, err = a.targets.CheckTrackerTargets(a.ctx, tr.Slug)
	if err != nil {
		t.Fatalf("CheckTrackerTargets: %v", err)
	}
	if got, want := changedIDs(changed), targetIDs(targets, "group", "unlock"); !slices.Equal(got, want) {
		t.Errorf("B9: changed targets = %v, want %v", got, want)
	}
	for name, wantDone := range map[string]bool{"group": false, "unlock": false, "milestone": true} {
		s := a.storedTarget(targets[name].ID)
		if s.IsCompleted != wantDone || (s.AchievedAt == nil) == wantDone {
			t.Errorf("%s target after losing upload: completed %v, achieved_at %v; want completed %v", name, s.IsCompleted, s.AchievedAt, wantDone)
		}
	}
	if met() != 3 || lost() != 2 {
		t.Errorf("after losing: %d met / %d lost notifications, want 3 / 2", met(), lost())
	}
}

// CheckTargets covers every tracker and reports what changed.
func TestCheckTargetsReportsChanges(t *testing.T) {
	a, tr, targets := targetFixture(t)
	a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime.Add(time.Hour), DataSource: domain.APISource, BonusPoints: new(200.0)})
	changed, err := a.targets.CheckTargets(a.ctx)
	if err != nil {
		t.Fatalf("CheckTargets: %v", err)
	}
	if got, want := changedIDs(changed), targetIDs(targets, "milestone"); !slices.Equal(got, want) {
		t.Errorf("B9: changed targets = %v, want %v", got, want)
	}
	if !a.storedTarget(targets["milestone"].ID).IsCompleted {
		t.Errorf("milestone target not stored as completed")
	}
}

// The unlock target is reached through the lowest group that grants the unlock.
func TestUnlockTargetUsesLowestGroup(t *testing.T) {
	a, tr, targets := targetFixture(t)
	a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime.Add(time.Hour), DataSource: domain.APISource, Upload: new(int64(5000))})
	if _, err := a.targets.CheckTrackerTargets(a.ctx, tr.Slug); err != nil {
		t.Fatalf("CheckTrackerTargets: %v", err)
	}
	if !a.storedTarget(targets["unlock"].ID).IsCompleted {
		t.Errorf("unlock target not completed with Power reached (Elite not)")
	}
}
