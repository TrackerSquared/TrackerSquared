package service

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"strings"
	"testing"
	"time"
)

// IngestGroup records the group change and hands back the notification for the caller to
// send once the change is committed; it never sends or stores a notification itself.
func TestIngestGroupReturnsNotificationForChanges(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("grp", true)
	tr.Definition = domain.Definition{
		UserGroups: []domain.UserGroup{
			{Name: "User", Tier: 0},
			{Name: "Member", Tier: 1},
		},
	}

	steps := []struct {
		name      string
		group     string
		wantTitle string // "" means no notification
		wantMsg   string
	}{
		{"first group seen", "User", "", ""},
		{"same group again", "User", "", ""},
		{"unknown group", "No Such Group", "", ""},
		{"promotion", "Member", "Promotion", "from User to Member"},
		{"demotion", "User", "Demotion", "from Member to User"},
	}
	// Each step is an hour after the last, so "latest event" is never a tie.
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	for i, s := range steps {
		notif, err := a.groups.IngestGroup(a.ctx, s.group, tr, start.Add(time.Duration(i)*time.Hour))
		if err != nil {
			t.Fatalf("%s: IngestGroup: %v", s.name, err)
		}
		if s.wantTitle == "" {
			if notif != nil {
				t.Errorf("%s: got notification %q, want none", s.name, notif.Title)
			}
			continue
		}
		if notif == nil {
			t.Errorf("%s: no notification, want %s", s.name, s.wantTitle)
			continue
		}
		if !strings.Contains(notif.Title, s.wantTitle) || !strings.Contains(notif.Message, s.wantMsg) {
			t.Errorf("%s: notification = %q / %q, want title containing %q and message containing %q",
				s.name, notif.Title, notif.Message, s.wantTitle, s.wantMsg)
		}
		if notif.TrackerSlug == nil || *notif.TrackerSlug != tr.Slug {
			t.Errorf("%s: notification tracker = %v, want %s", s.name, notif.TrackerSlug, tr.Slug)
		}
	}

	if n := a.rowCount("user_group_events", "tracker_slug = ?", tr.Slug); n != 3 {
		t.Errorf("group events = %d, want 3 (initial, promotion, demotion)", n)
	}
	if n := a.rowCount("notifications", ""); n != 0 {
		t.Errorf("IngestGroup stored %d notifications itself, want 0", n)
	}
}

// Moving to a different group of the same tier (another track) counts as a promotion.
func TestIngestGroupEqualTierIsPromotion(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("grp", true)
	tr.Definition = domain.Definition{
		UserGroups: []domain.UserGroup{
			{Name: "Uploader", Tier: 2, Track: new("uploaders")},
			{Name: "Seeder", Tier: 2, Track: new("seeders")},
		},
	}
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	if _, err := a.groups.IngestGroup(a.ctx, "Uploader", tr, start); err != nil {
		t.Fatalf("IngestGroup: %v", err)
	}
	notif, err := a.groups.IngestGroup(a.ctx, "Seeder", tr, start.Add(time.Hour))
	if err != nil {
		t.Fatalf("IngestGroup: %v", err)
	}
	if notif == nil || notif.Type != domain.TargetMet || !strings.Contains(notif.Title, "Promotion") || !strings.Contains(notif.Message, "from Uploader to Seeder") {
		t.Errorf("notification = %+v, want a promotion from Uploader to Seeder", notif)
	}
	if n := a.rowCount("user_group_events", "tracker_slug = ? AND event_type = ?", tr.Slug, domain.PromotionEvent); n != 1 {
		t.Errorf("promotion events = %d, want 1", n)
	}
}

// Group events are dated when the group was observed, not when IngestGroup runs, so
// late or backfilled data lands at the right point in the history.
func TestIngestGroupRecordsEventsAtTheGivenTimestamp(t *testing.T) {
	a := newTestApp(t)
	tr := a.seedTracker("grp", true)
	tr.Definition = domain.Definition{
		UserGroups: []domain.UserGroup{
			{Name: "User", Tier: 0},
			{Name: "Member", Tier: 1},
		},
	}
	joined := time.Date(2025, 3, 1, 12, 0, 0, 0, time.UTC)
	promoted := joined.Add(30 * 24 * time.Hour)

	if _, err := a.groups.IngestGroup(a.ctx, "User", tr, joined); err != nil {
		t.Fatalf("IngestGroup User: %v", err)
	}
	if _, err := a.groups.IngestGroup(a.ctx, "Member", tr, promoted); err != nil {
		t.Fatalf("IngestGroup Member: %v", err)
	}

	events, err := a.groupsRepo.ListTrackerEvents(a.ctx, tr.Slug)
	if err != nil {
		t.Fatalf("ListTrackerEvents: %v", err)
	}
	want := map[string]time.Time{"User": joined, "Member": promoted}
	if len(events) != len(want) {
		t.Fatalf("events = %d, want %d", len(events), len(want))
	}
	for _, e := range events {
		if !e.Timestamp.Equal(want[e.ToGroup]) {
			t.Errorf("%s event timestamp = %v, want %v", e.ToGroup, e.Timestamp, want[e.ToGroup])
		}
	}
}
