package service

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

// A route is joinable when the user meets both the invite's own requirements and the
// class it needs. When an invite names no class, the class is the lowest one that can see
// the invite forum, so an old enough account still in a starting class can't use it.

// joinableApp is a member of the cut-down LST (see lstGroups) who joined daysAgo days ago,
// is in group (empty for none) and has the given data point. LST's only route is to
// "Dest" with the given invite.
func joinableApp(t *testing.T, daysAgo int, group string, dp *domain.DataPoint, invite domain.Invite) *PathwayService {
	t.Helper()
	return joinableAppGroups(t, lstGroups(), daysAgo, group, dp, invite)
}

// joinableAppGroups is joinableApp with LST's classes replaced by groups. The pathways
// data lists no invite classes for LST.
func joinableAppGroups(t *testing.T, groups []domain.UserGroup, daysAgo int, group string, dp *domain.DataPoint, invite domain.Invite) *PathwayService {
	t.Helper()
	a := newTestApp(t)
	a.addDefinition(&domain.Definition{Slug: "lst", Name: "LST", DefaultURLs: []string{"https://lst.example"}, UserGroups: groups})
	tr := a.seedTracker("lst", true)

	joined := time.Now().UTC().Add(-time.Duration(daysAgo) * pDay).Truncate(time.Second)
	tr.JoinDate = &joined
	if err := a.trackerRepo.Update(a.ctx, tr); err != nil {
		t.Fatalf("set join date: %v", err)
	}
	if dp != nil {
		dp.TrackerSlug = tr.Slug
		dp.Timestamp = baseTime
		dp.DataSource = domain.APISource
		a.seedPoint(dp)
	}
	if group != "" {
		tr = a.mustTracker(tr.Slug)
		if _, err := a.groups.IngestGroup(a.ctx, group, tr, time.Now()); err != nil {
			t.Fatalf("IngestGroup: %v", err)
		}
		if tr = a.mustTracker(tr.Slug); tr.GroupEvent == nil || tr.GroupEvent.ToGroup != group {
			t.Fatalf("tracker group event = %+v, want %s", tr.GroupEvent, group)
		}
	}

	// As Load does, but over this dataset instead of the embedded one.
	invites := domain.Invites{Trackers: map[string]*domain.TrackersInvites{
		"LST":  {Invites: map[string]domain.Invite{"Dest": invite}},
		"Dest": {Invites: map[string]domain.Invite{}},
	}}
	s := &PathwayService{
		definitions: a.registry,
		progress:    a.progression,
		invites:     invites,
		pathways:    map[string]*domain.RouteNode{},
		pathwaysTo:  map[string][]*domain.Route{},
		names:       map[string]string{},
	}
	for k := range invites.Trackers {
		n := s.getNode(k)
		n.Routes = append(n.Routes, s.getRoutes(invites, n)...)
		s.names[strings.ToLower(k)] = k
	}
	return s
}

func isJoinable(t *testing.T, s *PathwayService) bool {
	t.Helper()
	routes, err := s.GetJoinable(context.Background(), domain.RouteFilter{})
	if err != nil {
		t.Fatalf("GetJoinable: %v", err)
	}
	for _, r := range routes {
		if r.From == "LST" && r.To == "Dest" {
			return true
		}
	}
	return false
}

// lowRatioPoint: ratio 0.5 and no uploads, so neither Whale (10 uploads) nor Sailboat
// (ratio 1.0) is met by requirements.
func lowRatioPoint() *domain.DataPoint {
	return &domain.DataPoint{Upload: new(int64(500)), Download: new(int64(1000)), Uploads: new(0)}
}

func TestJoinable(t *testing.T) {
	ninetyDays := domain.Invite{Metrics: domain.Requirements{AccountAge: pAge(90 * pDay)}}
	cases := []struct {
		name    string
		daysAgo int
		group   string
		dp      *domain.DataPoint
		invite  domain.Invite
		want    bool
	}{
		// The bug: the account is old enough, but Crab can't see the invite forum.
		{"invite met, class not held or met", 365, "Crab", lowRatioPoint(), ninetyDays, false},
		{"invite met, no class known, class not met", 365, "", lowRatioPoint(), ninetyDays, false},
		{"invite met, invite forums flagged, class not held", 365, "Crab", lowRatioPoint(),
			domain.Invite{Metrics: ninetyDays.Metrics, InviteForums: true}, false},

		{"invite met, invite class held", 365, "Whale", lowRatioPoint(), ninetyDays, true},
		{"invite met, higher invite class held", 365, "Ship", lowRatioPoint(), ninetyDays, true},
		// A9: promotion lag. Sailboat's requirements (180 days, ratio 1.0) are met, but
		// Crab still can't see the invite forum.
		{"invite met, class requirements met before promotion", 365, "Crab", lstPoint(), ninetyDays, false},

		{"invite class held, invite not met", 30, "Whale", lowRatioPoint(), ninetyDays, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s := joinableApp(t, tc.daysAgo, tc.group, tc.dp, tc.invite)
			if got := isJoinable(t, s); got != tc.want {
				t.Errorf("LST → Dest joinable = %v, want %v", got, tc.want)
			}
		})
	}
}

// A tracker whose definition has no invite-forum class, and which the pathways data lists
// no invite classes for, has no class to require. Its invites are joinable on their own
// requirements alone (AvistaZ, PrivateHD, CinemaZ and others in the dataset).
func TestJoinableNoClassRequired(t *testing.T) {
	noInviteClass := []domain.UserGroup{
		pGroup("User", 0, "", domain.Requirements{}, nil),
		pGroup("Power User", 1, "", domain.Requirements{AccountAge: pAge(30 * pDay)}, nil),
	}
	ninetyDays := domain.Requirements{AccountAge: pAge(90 * pDay)}
	manual := domain.Requirements{Custom: map[string]any{"manual:3 profile links": true}}
	cases := []struct {
		name       string
		daysAgo    int
		group      string
		invite     domain.Invite
		want       bool
		wantManual bool
	}{
		{"invite met", 365, "User", domain.Invite{Metrics: ninetyDays}, true, false},
		{"invite met, no class known", 365, "", domain.Invite{Metrics: ninetyDays}, true, false},
		{"invite not met", 30, "User", domain.Invite{Metrics: ninetyDays}, false, false},
		{"only a manual item", 365, "User", domain.Invite{Metrics: manual}, true, true},
		{"manual item, invite metric not met", 30, "User",
			domain.Invite{Metrics: domain.Requirements{AllOf: []domain.Requirements{ninetyDays, manual}}}, false, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s := joinableAppGroups(t, noInviteClass, tc.daysAgo, tc.group, lowRatioPoint(), tc.invite)
			if rs := s.pathways["LST"].Routes; len(rs) != 1 || len(rs[0].ReqGroups) != 0 {
				t.Fatalf("LST routes = %+v, want one route needing no class", rs)
			}
			r, ok := joinableRoute(t, s)
			if ok != tc.want {
				t.Fatalf("LST → Dest joinable = %v, want %v", ok, tc.want)
			}
			if !ok {
				return
			}
			if got := manualOnly(t, r); got != tc.wantManual {
				t.Errorf("is_manual_only = %v, want %v", got, tc.wantManual)
			}
		})
	}
}

// A route that would be joinable but for manual checks ("manual:" items, which can't be
// checked automatically) is still joinable, marked is_manual_only so the user knows to check
// those items themselves. That needs the class held, nothing measurable left and every
// failed check a manual one.

// joinableRoute is LST → Dest from GetJoinable, if it was returned.
func joinableRoute(t *testing.T, s *PathwayService) (domain.Route, bool) {
	t.Helper()
	routes, err := s.GetJoinable(context.Background(), domain.RouteFilter{})
	if err != nil {
		t.Fatalf("GetJoinable: %v", err)
	}
	for _, r := range routes {
		if r.From == "LST" && r.To == "Dest" {
			return r, true
		}
	}
	return domain.Route{}, false
}

// manualOnly reads progress.is_manual_only as the API sends it, so the test doesn't depend
// on where the Go field lives.
func manualOnly(t *testing.T, r domain.Route) bool {
	t.Helper()
	b, err := json.Marshal(r)
	if err != nil {
		t.Fatalf("marshal route: %v", err)
	}
	var out struct {
		Progress struct {
			ManualOnly *bool `json:"is_manual_only"`
		} `json:"progress"`
	}
	if err := json.Unmarshal(b, &out); err != nil {
		t.Fatalf("unmarshal route: %v", err)
	}
	if out.Progress.ManualOnly == nil {
		t.Fatalf("route has no progress.is_manual_only: %s", b)
	}
	return *out.Progress.ManualOnly
}

func TestJoinableManualOnly(t *testing.T) {
	tib := units.ByteSize(1 << 40)
	manual := domain.Requirements{Custom: map[string]any{"manual:3 profile links": true}}
	ninetyDays := domain.Requirements{AccountAge: pAge(90 * pDay)}
	withManual := func(r domain.Requirements) domain.Invite {
		return domain.Invite{Metrics: domain.Requirements{AllOf: []domain.Requirements{r, manual}}}
	}

	cases := []struct {
		name       string
		daysAgo    int
		group      string
		invite     domain.Invite
		want       bool // joinable
		wantManual bool // is_manual_only, when joinable
	}{
		{"fully met, no manual items", 365, "Whale", domain.Invite{Metrics: ninetyDays}, true, false},

		{"only a manual item, class held", 365, "Whale", domain.Invite{Metrics: manual}, true, true},
		{"manual item next to a met metric", 365, "Whale",
			domain.Invite{Metrics: domain.Requirements{AccountAge: ninetyDays.AccountAge, Custom: manual.Custom}}, true, true},
		{"all of: met metric and manual item", 365, "Whale", withManual(ninetyDays), true, true},
		{"any of: unmet metric or manual item", 365, "Whale",
			domain.Invite{Metrics: domain.Requirements{AnyOf: []domain.Requirements{{Upload: &tib}, manual}}}, true, true},
		{"any of with a met branch, plus a manual item", 365, "Whale",
			withManual(domain.Requirements{AnyOf: []domain.Requirements{{Upload: &tib}, ninetyDays}}), true, true},

		// Something other than a manual item is still missing.
		{"manual item, class not held", 365, "Crab", domain.Invite{Metrics: manual}, false, false},
		{"manual item, no class known", 365, "", domain.Invite{Metrics: manual}, false, false},
		{"manual item, invite metric not met", 30, "Whale", withManual(ninetyDays), false, false},
		{"all of: unmet metric and manual item", 365, "Whale", withManual(domain.Requirements{Upload: &tib}), false, false},
		{"any of: every branch has an unmet metric", 365, "Whale",
			withManual(domain.Requirements{AnyOf: []domain.Requirements{{Upload: &tib}, {Snatched: new(1000)}}}), false, false},
		// lowRatioPoint has no seedsize, so it can't be checked: that isn't a manual check.
		{"manual item, metric can't be checked", 365, "Whale", withManual(domain.Requirements{Seedsize: &tib}), false, false},
		{"manual item, other custom metric missing", 365, "Whale",
			withManual(domain.Requirements{Custom: map[string]any{"adoptions": 5}}), false, false},
		{"manual item, invite names a class not held", 365, "Whale",
			withManual(domain.Requirements{UserGroup: new("Ship")}), false, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s := joinableApp(t, tc.daysAgo, tc.group, lowRatioPoint(), tc.invite)
			r, ok := joinableRoute(t, s)
			if ok != tc.want {
				t.Fatalf("LST → Dest joinable = %v, want %v", ok, tc.want)
			}
			if !ok {
				return
			}
			if got := manualOnly(t, r); got != tc.wantManual {
				t.Errorf("is_manual_only = %v, want %v", got, tc.wantManual)
			}
			// A route waiting on manual checks isn't met.
			if r.Progress.IsMet == tc.wantManual {
				t.Errorf("is_met = %v, want %v", r.Progress.IsMet, !tc.wantManual)
			}
		})
	}
}
