package service

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"strings"
	"testing"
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
	for _, s := range steps {
		notif, err := a.groups.IngestGroup(a.ctx, s.group, tr)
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
		if notif.TrackerID == nil || *notif.TrackerID != tr.ID {
			t.Errorf("%s: notification tracker = %v, want %d", s.name, notif.TrackerID, tr.ID)
		}
	}

	if n := a.rowCount("user_group_events", "tracker_id = ?", tr.ID); n != 3 {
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
	if _, err := a.groups.IngestGroup(a.ctx, "Uploader", tr); err != nil {
		t.Fatalf("IngestGroup: %v", err)
	}
	notif, err := a.groups.IngestGroup(a.ctx, "Seeder", tr)
	if err != nil {
		t.Fatalf("IngestGroup: %v", err)
	}
	if notif == nil || notif.Type != domain.TargetMet || !strings.Contains(notif.Title, "Promotion") || !strings.Contains(notif.Message, "from Uploader to Seeder") {
		t.Errorf("notification = %+v, want a promotion from Uploader to Seeder", notif)
	}
	if n := a.rowCount("user_group_events", "tracker_id = ? AND event_type = ?", tr.ID, domain.PromotionEvent); n != 1 {
		t.Errorf("promotion events = %d, want 1", n)
	}
}
