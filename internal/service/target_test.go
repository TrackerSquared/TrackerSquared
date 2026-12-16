package service

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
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

// A target that is only waiting on account age completes when the targets are checked,
// with no new data. This is what the hourly target job relies on.
func TestCheckTargetsCompletesAccountAgeWithoutNewData(t *testing.T) {
	a := newTestApp(t)
	age := units.Duration((30 * 24 * time.Hour).Seconds())
	a.addDefinition(&domain.Definition{
		Slug: "age", Name: "Age tracker", DefaultURLs: []string{"https://age.example"},
		Milestones: []domain.Milestone{{Name: "Veteran", Requirements: domain.Requirements{AccountAge: &age}}},
	})
	tr := a.seedTracker("age", true)
	a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime, DataSource: domain.APISource, Upload: new(int64(1))})
	target := &domain.Target{TrackerSlug: tr.Slug, TargetType: domain.MilestoneTarget, TargetRef: "Veteran"}
	if err := a.targetRepo.Create(a.ctx, target); err != nil {
		t.Fatalf("create target: %v", err)
	}

	setJoin := func(d time.Time) {
		t.Helper()
		tr.JoinDate = &d
		if err := a.trackers.UpdateTracker(a.ctx, tr); err != nil {
			t.Fatalf("UpdateTracker: %v", err)
		}
	}

	setJoin(time.Now().UTC().Add(-29 * 24 * time.Hour))
	if _, err := a.targets.CheckTargets(a.ctx); err != nil {
		t.Fatalf("CheckTargets: %v", err)
	}
	if a.storedTarget(target.ID).IsCompleted {
		t.Fatalf("target completed at 29 days, want not yet")
	}

	// time passes: the account is now old enough, no data was added
	setJoin(time.Now().UTC().Add(-31 * 24 * time.Hour))
	changed, err := a.targets.CheckTargets(a.ctx)
	if err != nil {
		t.Fatalf("CheckTargets: %v", err)
	}
	if got := changedIDs(changed); !slices.Equal(got, []int64{target.ID}) {
		t.Errorf("changed targets = %v, want [%d]", got, target.ID)
	}
	if !a.storedTarget(target.ID).IsCompleted {
		t.Errorf("account age target not completed by CheckTargets")
	}
}

// One target that cannot be evaluated does not stop the others from being checked.
func TestCheckTargetsSkipsBrokenTarget(t *testing.T) {
	a, tr, targets := targetFixture(t)
	broken := &domain.Target{TrackerSlug: tr.Slug, TargetType: domain.UserGroupTarget, TargetRef: "No Such Group"}
	if err := a.targetRepo.Create(a.ctx, broken); err != nil {
		t.Fatalf("create broken target: %v", err)
	}
	a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime.Add(time.Hour), DataSource: domain.APISource, BonusPoints: new(200.0)})

	for name, check := range map[string]func() ([]domain.Target, error){
		"all":     func() ([]domain.Target, error) { return a.targets.CheckTargets(a.ctx) },
		"tracker": func() ([]domain.Target, error) { return a.targets.CheckTrackerTargets(a.ctx, tr.Slug) },
	} {
		if _, err := check(); err != nil {
			t.Errorf("%s: err = %v, want the broken target skipped", name, err)
		}
	}
	if !a.storedTarget(targets["milestone"].ID).IsCompleted {
		t.Errorf("milestone target not completed alongside a broken target")
	}
}

// metTargetFixture: targetFixture with upload raised to 6000, so the Power group is met and
// Elite is not.
func metTargetFixture(t *testing.T) (*testApp, *domain.Tracker) {
	a, tr, _ := targetFixture(t)
	a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime.Add(time.Hour), DataSource: domain.APISource, Upload: new(int64(6000))})
	return a, tr
}

// A target that is already met when it is created is completed straight away, with one
// TargetMet notification.
func TestCreatingMetTargetCompletesIt(t *testing.T) {
	a, tr := metTargetFixture(t)
	met := func() int { return a.rowCount("notifications", "type = ?", domain.TargetMet) }
	lost := func() int { return a.rowCount("notifications", "type = ?", domain.TargetLost) }

	before := time.Now().UTC().Truncate(time.Second)
	target := &domain.Target{TrackerSlug: tr.Slug, TargetType: domain.UserGroupTarget, TargetRef: "Power"}
	if err := a.targets.Create(a.ctx, target); err != nil {
		t.Fatalf("Create: %v", err)
	}
	if !target.IsCompleted {
		t.Errorf("returned target completed = false, want true")
	}
	s := a.storedTarget(target.ID)
	if !s.IsCompleted || s.AchievedAt == nil || s.AchievedAt.Before(before) {
		t.Errorf("stored target: completed %v, achieved_at %v; want completed now", s.IsCompleted, s.AchievedAt)
	}
	if met() != 1 || lost() != 0 {
		t.Errorf("%d met / %d lost notifications, want 1 / 0", met(), lost())
	}
}

func TestCreatingUnmetTargetSendsNothing(t *testing.T) {
	a, tr := metTargetFixture(t)

	target := &domain.Target{TrackerSlug: tr.Slug, TargetType: domain.UserGroupTarget, TargetRef: "Elite"}
	if err := a.targets.Create(a.ctx, target); err != nil {
		t.Fatalf("Create: %v", err)
	}
	if target.IsCompleted {
		t.Errorf("returned target completed = true, want false")
	}
	if s := a.storedTarget(target.ID); s.IsCompleted || s.AchievedAt != nil {
		t.Errorf("stored target: completed %v, achieved_at %v; want not completed", s.IsCompleted, s.AchievedAt)
	}
	if n := a.rowCount("notifications", ""); n != 0 {
		t.Errorf("notifications = %d, want 0", n)
	}
}

// An update is checked against the stored completion, not the request body: an unchanged
// met target stays quiet, and only real flips notify.
func TestUpdatingTargetChecksStoredCompletion(t *testing.T) {
	a, tr := metTargetFixture(t)
	met := func() int { return a.rowCount("notifications", "type = ?", domain.TargetMet) }
	lost := func() int { return a.rowCount("notifications", "type = ?", domain.TargetLost) }

	target := &domain.Target{TrackerSlug: tr.Slug, TargetType: domain.UserGroupTarget, TargetRef: "Power"}
	if err := a.targets.Create(a.ctx, target); err != nil {
		t.Fatalf("Create: %v", err)
	}
	achieved := a.storedTarget(target.ID).AchievedAt
	if met() != 1 || achieved == nil {
		t.Fatalf("after create: %d met notifications, achieved_at %v; want 1 and set", met(), achieved)
	}

	update := func(ref string) {
		t.Helper()
		body := &domain.Target{ID: target.ID, TargetType: domain.UserGroupTarget, TargetRef: ref}
		if err := a.targets.Update(a.ctx, body); err != nil {
			t.Fatalf("Update to %s: %v", ref, err)
		}
	}

	update("Power")
	s := a.storedTarget(target.ID)
	if met() != 1 || lost() != 0 {
		t.Errorf("unchanged update: %d met / %d lost notifications, want 1 / 0", met(), lost())
	}
	if !s.IsCompleted || s.AchievedAt == nil || !s.AchievedAt.Equal(*achieved) {
		t.Errorf("unchanged update: completed %v, achieved_at %v; want completed at %v", s.IsCompleted, s.AchievedAt, *achieved)
	}

	update("Elite")
	if s := a.storedTarget(target.ID); s.IsCompleted || s.AchievedAt != nil {
		t.Errorf("updated to Elite: completed %v, achieved_at %v; want not completed", s.IsCompleted, s.AchievedAt)
	}
	if met() != 1 || lost() != 1 {
		t.Errorf("updated to Elite: %d met / %d lost notifications, want 1 / 1", met(), lost())
	}

	update("Power")
	if s := a.storedTarget(target.ID); !s.IsCompleted {
		t.Errorf("updated back to Power: completed = false, want true")
	}
	if met() != 2 || lost() != 1 {
		t.Errorf("updated back to Power: %d met / %d lost notifications, want 2 / 1", met(), lost())
	}
}
