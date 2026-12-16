package service

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"slices"
	"testing"
	"time"

	"gopkg.in/yaml.v3"
)

func (a *testApp) uploadAt(trackerSlug string, ts time.Time, upload int64) {
	a.t.Helper()
	a.seedPoint(&domain.DataPoint{TrackerSlug: trackerSlug, Timestamp: ts, DataSource: domain.APISource, Upload: new(upload)})
}

func (a *testApp) stats(trackerSlug string, from, to time.Time) *domain.TrackerWithStats {
	a.t.Helper()
	s, err := a.dataPoints.ListStats(a.ctx, trackerSlug, domain.DataPointFilter{From: from, To: to, Order: "DESC"})
	if err != nil {
		a.t.Fatalf("ListStats: %v", err)
	}
	return s
}

func assertUploads(t *testing.T, s *domain.TrackerStats, cur, prev, delta int64) {
	t.Helper()
	if s == nil {
		t.Fatalf("stats = nil, want current %d previous %d", cur, prev)
	}
	got := func(v *int64) any {
		if v == nil {
			return nil
		}
		return *v
	}
	if got(s.Current.Upload) != cur || got(s.Previous.Upload) != prev || got(s.Delta.Upload) != delta {
		t.Errorf("upload current/previous/delta = %v/%v/%v, want %d/%d/%d",
			got(s.Current.Upload), got(s.Previous.Upload), got(s.Delta.Upload), cur, prev, delta)
	}
}

func TestListStatsPreviousPoint(t *testing.T) {
	from, to := baseTime, baseTime.Add(24*time.Hour)

	t.Run("latest at or before from", func(t *testing.T) {
		a := newTestApp(t)
		tr := a.seedTracker("sta", true)
		a.uploadAt(tr.Slug, from.Add(-48*time.Hour), 5)
		a.uploadAt(tr.Slug, from.Add(-time.Hour), 10)
		a.uploadAt(tr.Slug, from.Add(time.Hour), 20)
		a.uploadAt(tr.Slug, to.Add(-time.Hour), 30)
		a.uploadAt(tr.Slug, to.Add(time.Hour), 99) // after the range

		s := a.stats(tr.Slug, from, to).Stats
		assertUploads(t, s, 30, 10, 20)
		if s != nil && (!s.PeriodStart.Equal(from.Add(-time.Hour)) || !s.PeriodEnd.Equal(to.Add(-time.Hour))) {
			t.Errorf("period = %v..%v, want %v..%v", s.PeriodStart, s.PeriodEnd, from.Add(-time.Hour), to.Add(-time.Hour))
		}
	})
	t.Run("nothing before from: earliest in range", func(t *testing.T) {
		a := newTestApp(t)
		tr := a.seedTracker("sta", true)
		a.uploadAt(tr.Slug, from.Add(time.Hour), 20)
		a.uploadAt(tr.Slug, to.Add(-time.Hour), 30)
		assertUploads(t, a.stats(tr.Slug, from, to).Stats, 30, 20, 10)
	})
	t.Run("single point: zero delta", func(t *testing.T) {
		a := newTestApp(t)
		tr := a.seedTracker("sta", true)
		a.uploadAt(tr.Slug, from.Add(time.Hour), 20)
		assertUploads(t, a.stats(tr.Slug, from, to).Stats, 20, 20, 0)
	})
	t.Run("all time: earliest overall", func(t *testing.T) {
		a := newTestApp(t)
		tr := a.seedTracker("sta", true)
		a.uploadAt(tr.Slug, from.Add(-48*time.Hour), 5)
		a.uploadAt(tr.Slug, to.Add(-time.Hour), 30)
		assertUploads(t, a.stats(tr.Slug, time.Time{}, to).Stats, 30, 5, 25)
	})
	t.Run("current fields are backfilled", func(t *testing.T) {
		a := newTestApp(t)
		tr := a.seedTracker("sta", true)
		a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: from.Add(time.Hour), DataSource: domain.APISource, Upload: new(int64(20)), Download: new(int64(7))})
		a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: from.Add(2 * time.Hour), DataSource: domain.UserscriptSource, Upload: new(int64(25))})
		s := a.stats(tr.Slug, from, to).Stats
		if s == nil || s.Current.Download == nil || *s.Current.Download != 7 {
			t.Errorf("current download = %v, want 7 carried from the earlier point", s)
		}
	})
}

func TestListStatsWithoutData(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("sta", true)
	a.seedSource(tr.Slug, domain.APISource, 3600)
	defs := map[string]domain.CustomMetricDef{"karma": {Type: domain.FloatMT}}
	if err := a.custom.Upsert(a.ctx, tr.Slug, "karma", 1.5, defs); err != nil {
		t.Fatalf("Upsert: %v", err)
	}

	s := a.stats(tr.Slug, baseTime, baseTime.Add(time.Hour))
	if s.Stats != nil {
		t.Errorf("stats = %+v, want nil", s.Stats)
	}
	if s.Tracker == nil || s.Tracker.Slug != tr.Slug {
		t.Errorf("tracker = %+v, want %s", s.Tracker, tr.Slug)
	}
	if len(s.Sources) != 1 || s.Sources[0].Source != domain.APISource {
		t.Errorf("sources = %+v, want api", s.Sources)
	}
	if s.CustomMetrics["karma"] != 1.5 {
		t.Errorf("custom metrics = %v, want karma 1.5", s.CustomMetrics)
	}
}

func TestListTrackerWithStatsIncludesEveryTracker(t *testing.T) {
	a := newTestApp(t)
	withData, without := a.seedTracker("one", true), a.seedTracker("two", false)
	a.uploadAt(withData.Slug, baseTime.Add(time.Hour), 20)

	list, err := a.dataPoints.ListTrackerWithStats(a.ctx, domain.DataPointFilter{From: baseTime, To: baseTime.Add(24 * time.Hour), Order: "DESC"})
	if err != nil {
		t.Fatalf("ListTrackerWithStats: %v", err)
	}
	got := map[string]*domain.TrackerWithStats{}
	for _, s := range list {
		got[s.Tracker.Slug] = s
	}
	if len(got) != 2 {
		t.Fatalf("listed %d trackers, want 2", len(got))
	}
	assertUploads(t, got[withData.Slug].Stats, 20, 20, 0)
	if got[without.Slug].Stats != nil {
		t.Errorf("tracker without data has stats %+v", got[without.Slug].Stats)
	}
}

// --- progression ----------------------------------------------------------------------

func byteSize(n int64) *units.ByteSize { d := units.ByteSize(n); return &d }
func days(n int) *units.Duration {
	d := units.GetDuration(time.Duration(n) * 24 * time.Hour)
	return &d
}

// progressionFixture: upload 2000, download 1000 (ratio 2), bonus 10 from an older point,
// joined 100 days ago, custom metrics unique_uploads=15 (int), karma=7.5 (float),
// freeleech=2048 (bytes).
func progressionFixture(t *testing.T, groups ...domain.UserGroup) (*testApp, *domain.Tracker) {
	a := newTestApp(t)
	tr := a.seedTracker("prg", true)
	joined := time.Now().UTC().Add(-100 * 24 * time.Hour).Truncate(time.Second)
	tr.JoinDate = &joined
	if err := a.trackerRepo.Update(a.ctx, tr); err != nil {
		t.Fatalf("set join date: %v", err)
	}
	a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime, DataSource: domain.APISource, BonusPoints: new(10.0)})
	a.seedPoint(&domain.DataPoint{TrackerSlug: tr.Slug, Timestamp: baseTime.Add(time.Hour), DataSource: domain.APISource, Upload: new(int64(2000)), Download: new(int64(1000))})

	defs := map[string]domain.CustomMetricDef{"unique_uploads": {Type: domain.IntMT}, "karma": {Type: domain.FloatMT}, "freeleech": {Type: domain.ByteMT}}
	for k, v := range map[string]any{"unique_uploads": 15, "karma": 7.5, "freeleech": int64(2048)} {
		if err := a.custom.Upsert(a.ctx, tr.Slug, k, v, defs); err != nil {
			t.Fatalf("Upsert %s: %v", k, err)
		}
	}

	tr = a.mustTracker(tr.Slug)
	tr.Definition = domain.Definition{CustomMetrics: defs, UserGroups: groups}
	return a, tr
}

func progressionOf(t *testing.T, a *testApp, tr *domain.Tracker) map[string]domain.GroupProgression {
	t.Helper()
	list, err := a.progression.GetTrackerProgression(a.ctx, tr)
	if err != nil {
		t.Fatalf("GetTrackerProgression: %v", err)
	}
	out := map[string]domain.GroupProgression{}
	for _, g := range list {
		out[g.Name] = g
	}
	return out
}

func TestProgressionRequirements(t *testing.T) {
	cases := []struct {
		name       string
		req        domain.Requirements
		wantMet    bool
		wantFailed []string
	}{
		{"upload met", domain.Requirements{Upload: byteSize(1000)}, true, nil},
		{"upload exactly met", domain.Requirements{Upload: byteSize(2000)}, true, nil},
		{"upload not met", domain.Requirements{Upload: byteSize(5000)}, false, nil},
		{"bonus from an older point", domain.Requirements{BonusPoints: new(5.0)}, true, nil},
		{"missing field can't be checked", domain.Requirements{Seedsize: byteSize(1)}, false, []string{"seedsize"}},
		{"ratio met", domain.Requirements{Ratio: new(1.5)}, true, nil},
		{"ratio not met", domain.Requirements{Ratio: new(3.0)}, false, nil},
		{"max ratio under cap", domain.Requirements{MaxRatio: new(3.0)}, true, nil},
		{"max ratio over cap", domain.Requirements{MaxRatio: new(1.0)}, false, nil},
		{"account age met", domain.Requirements{AccountAge: days(30)}, true, nil},
		{"account age not met", domain.Requirements{AccountAge: days(365)}, false, nil},
		{"any of: one branch met", domain.Requirements{AnyOf: []domain.Requirements{{Upload: byteSize(5000)}, {BonusPoints: new(1.0)}}}, true, nil},
		{"any of: no branch met", domain.Requirements{AnyOf: []domain.Requirements{{Upload: byteSize(5000)}, {BonusPoints: new(100.0)}}}, false, nil},
		{"all of several", domain.Requirements{Upload: byteSize(1000), Ratio: new(1.0), AccountAge: days(30)}, true, nil},
		{"one of several fails", domain.Requirements{Upload: byteSize(1000), Ratio: new(5.0)}, false, nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a, tr := progressionFixture(t, domain.UserGroup{Name: "G", Requirements: c.req})
			g := progressionOf(t, a, tr)["G"]
			if g.IsMet != c.wantMet {
				t.Errorf("is_met = %v, want %v (progression %+v, failed %v)", g.IsMet, c.wantMet, g.Progression, g.FailedToCheck)
			}
			failed := slices.Clone(g.FailedToCheck)
			slices.Sort(failed)
			if !slices.Equal(failed, c.wantFailed) && (len(failed) != 0 || len(c.wantFailed) != 0) {
				t.Errorf("failed_to_check = %v, want %v", failed, c.wantFailed)
			}
		})
	}
}

func TestProgressionReportsWhatIsLeft(t *testing.T) {
	a, tr := progressionFixture(t,
		domain.UserGroup{Name: "short", Requirements: domain.Requirements{Upload: byteSize(5000)}},
		domain.UserGroup{Name: "over", Requirements: domain.Requirements{MaxRatio: new(1.5)}},
	)
	got := progressionOf(t, a, tr)
	if p := got["short"].Remaining.Upload; p == nil || *p != 3000 {
		t.Errorf("upload still needed = %v, want 3000", p)
	}
	if p := got["over"].Remaining.MaxRatio; p == nil || *p != -0.5 {
		t.Errorf("max ratio progression = %v, want -0.5", p)
	}
}

func TestProgressionWithoutJoinDate(t *testing.T) {
	a, tr := progressionFixture(t, domain.UserGroup{Name: "G", Requirements: domain.Requirements{AccountAge: days(1)}})
	tr.JoinDate = nil
	g := progressionOf(t, a, tr)["G"]
	if g.IsMet || !slices.Contains(g.FailedToCheck, "account_age") {
		t.Errorf("is_met = %v failed = %v, want unmet with account_age not checkable", g.IsMet, g.FailedToCheck)
	}
}

func TestProgressionWithoutData(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("prg", true)
	tr.Definition = domain.Definition{UserGroups: []domain.UserGroup{{Name: "G", Requirements: domain.Requirements{Upload: byteSize(1)}}}}
	g := progressionOf(t, a, tr)["G"]
	if g.IsMet || !slices.Contains(g.FailedToCheck, "upload") {
		t.Errorf("is_met = %v failed = %v, want unmet with upload not checkable", g.IsMet, g.FailedToCheck)
	}
}

// Custom requirements come from definition YAML and are compared with the stored metrics.
// B42: YAML gives plain integers, so a whole-number karma or a bytes requirement must
// still compare against the float/bytes metric instead of failing as a type mismatch.
func TestProgressionCustomRequirementsFromYAML(t *testing.T) {
	cases := []struct {
		yaml    string
		wantMet bool
		bug     string
	}{
		{"unique_uploads: 10", true, ""},
		{"unique_uploads: 20", false, ""},
		{"karma: 5.5", true, ""},
		{"karma: 5", true, "B42: "},
		{"karma: 10", false, "B42: "},
		{"freeleech: 1000", true, "B42: "},
		{"freeleech: 4096", false, "B42: "},
	}
	for _, c := range cases {
		t.Run(c.yaml, func(t *testing.T) {
			var custom map[string]any
			if err := yaml.Unmarshal([]byte(c.yaml), &custom); err != nil {
				t.Fatalf("yaml: %v", err)
			}
			a, tr := progressionFixture(t, domain.UserGroup{Name: "G", Requirements: domain.Requirements{Custom: custom}})
			g := progressionOf(t, a, tr)["G"]
			if g.IsMet != c.wantMet || len(g.FailedToCheck) != 0 {
				t.Errorf("%sis_met = %v failed = %v, want is_met %v and nothing failed to check", c.bug, g.IsMet, g.FailedToCheck, c.wantMet)
			}
		})
	}
}

func TestProgressionUnknownCustomMetricCannotBeChecked(t *testing.T) {
	a, tr := progressionFixture(t, domain.UserGroup{Name: "G", Requirements: domain.Requirements{Custom: map[string]any{"nope": 1}}})
	g := progressionOf(t, a, tr)["G"]
	if g.IsMet || !slices.Contains(g.FailedToCheck, "custom.nope") {
		t.Errorf("is_met = %v failed = %v, want unmet with custom.nope not checkable", g.IsMet, g.FailedToCheck)
	}
}
