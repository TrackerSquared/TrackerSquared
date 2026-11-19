package service

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"testing"
	"time"
)

// statusOf reads a source's status through both list functions and fails if they disagree.
func (a *testApp) statusOf(trackerSlug string, source domain.DataSource) domain.SourceStatus {
	a.t.Helper()
	find := func(sources []*domain.Source) (domain.SourceStatus, bool) {
		for _, s := range sources {
			if s.Source == source {
				return s.Status, true
			}
		}
		return "", false
	}
	one, err := a.sources.ListTrackerSources(a.ctx, trackerSlug)
	if err != nil {
		a.t.Fatalf("ListTrackerSources: %v", err)
	}
	all, err := a.sources.ListTrackersSources(a.ctx)
	if err != nil {
		a.t.Fatalf("ListTrackersSources: %v", err)
	}
	s1, ok1 := find(one)
	s2, ok2 := find(all[trackerSlug])
	if !ok1 || !ok2 {
		a.t.Fatalf("source %s not listed (single: %v, all: %v)", source, ok1, ok2)
	}
	if s1 != s2 {
		a.t.Errorf("%s status: ListTrackerSources = %q, ListTrackersSources = %q", source, s1, s2)
	}
	return s1
}

// pointAgo stores a point synced d ago (whole seconds, so storage doesn't move it).
func (a *testApp) pointAgo(trackerSlug string, source domain.DataSource, d time.Duration) {
	a.t.Helper()
	a.seedPoint(&domain.DataPoint{TrackerSlug: trackerSlug, Timestamp: time.Now().UTC().Add(-d).Truncate(time.Second), DataSource: source, Upload: new(int64(1))})
}

func TestSourceStatusNewWithoutData(t *testing.T) {
	a := newTestApp(t)
	empty := a.seedTracker("emp", true)
	a.seedSource(empty.Slug, domain.APISource, 3600)

	mixed := a.seedTracker("mix", true)
	a.seedSource(mixed.Slug, domain.APISource, 3600)
	a.seedSource(mixed.Slug, domain.UserscriptSource, 3600)
	a.pointAgo(mixed.Slug, domain.UserscriptSource, time.Hour)

	if got := a.statusOf(empty.Slug, domain.APISource); got != domain.SourceNew {
		t.Errorf("tracker with no data: status = %q, want new", got)
	}
	if got := a.statusOf(mixed.Slug, domain.APISource); got != domain.SourceNew {
		t.Errorf("source with no data on a tracker with other data: status = %q, want new", got)
	}
	if got := a.statusOf(mixed.Slug, domain.UserscriptSource); got != domain.SourceOk {
		t.Errorf("synced userscript: status = %q, want ok", got)
	}
}

func TestSourceStatusThresholds(t *testing.T) {
	cases := []struct {
		name   string
		source domain.DataSource
		freq   int64
		ago    time.Duration
		want   domain.SourceStatus
	}{
		// userscript: default warning time of 2 days
		{"userscript 1h ago", domain.UserscriptSource, 3600, time.Hour, domain.SourceOk},
		{"userscript 3d ago", domain.UserscriptSource, 3600, 72 * time.Hour, domain.SourceStale},
		// api/qui: frequency × default failure count of 3
		{"api 1h ago", domain.APISource, 3600, time.Hour, domain.SourceOk},
		{"api 4h ago", domain.APISource, 3600, 4 * time.Hour, domain.SourceStale},
		{"qui 1h ago", domain.QuiSource, 3600, time.Hour, domain.SourceOk},
		{"qui 4h ago", domain.QuiSource, 3600, 4 * time.Hour, domain.SourceStale},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a := newTestApp(t)
			tr := a.seedTracker("sta", true)
			a.seedSource(tr.Slug, c.source, c.freq)
			a.pointAgo(tr.Slug, c.source, c.ago)
			if got := a.statusOf(tr.Slug, c.source); got != c.want {
				t.Errorf("status = %q, want %q", got, c.want)
			}
		})
	}
}

func TestSourceStatusFollowsSettings(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("sta", true)
	a.seedSource(tr.Slug, domain.UserscriptSource, 3600)
	a.seedSource(tr.Slug, domain.APISource, 3600)
	a.pointAgo(tr.Slug, domain.UserscriptSource, 2*time.Hour)
	a.pointAgo(tr.Slug, domain.APISource, 2*time.Hour)

	for _, src := range []domain.DataSource{domain.UserscriptSource, domain.APISource} {
		if got := a.statusOf(tr.Slug, src); got != domain.SourceOk {
			t.Errorf("default settings: %s status = %q, want ok", src, got)
		}
	}

	if err := a.settings.UpdateGeneralSettings(a.ctx, &domain.GeneralSettings{
		UserscriptWarningTime:  3600,
		APIFailureCountWarning: 1,
	}); err != nil {
		t.Fatalf("UpdateGeneralSettings: %v", err)
	}
	for _, src := range []domain.DataSource{domain.UserscriptSource, domain.APISource} {
		if got := a.statusOf(tr.Slug, src); got != domain.SourceStale {
			t.Errorf("1h warning / 1 failure: %s status = %q, want stale", src, got)
		}
	}
}

// B11: a source configured below the minimum is actually synced at the minimum, so its
// staleness window must use that cadence (3 × 1h here), not 3 × the configured 10 min.
func TestSourceStatusUsesEffectiveFrequency(t *testing.T) {
	cases := []struct {
		ago  time.Duration
		want domain.SourceStatus
	}{
		{45 * time.Minute, domain.SourceOk},
		{2 * time.Hour, domain.SourceOk},
		{4 * time.Hour, domain.SourceStale},
	}
	for _, c := range cases {
		t.Run(c.ago.String(), func(t *testing.T) {
			a := newTestApp(t, withMinSyncFrequency(time.Hour))
			tr := a.seedTracker("eff", true)
			a.seedSource(tr.Slug, domain.APISource, 600)
			a.pointAgo(tr.Slug, domain.APISource, c.ago)
			if got := a.statusOf(tr.Slug, domain.APISource); got != c.want {
				t.Errorf("B11: synced %s ago with frequency 600 (effective 3600): status = %q, want %q", c.ago, got, c.want)
			}
		})
	}
}
