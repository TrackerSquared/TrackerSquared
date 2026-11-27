package service

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/pathways"
)

type PathwayService struct {
	pathways    map[string]*domain.RouteNode
	pathwaysTo  map[string][]*domain.Route
	invites     domain.Invites
	definitions domain.DefinitionRegistry
	progress    *ProgressionService
	names       map[string]string
}

func NewPathwayService(
	definitions domain.DefinitionRegistry,
	progress *ProgressionService,
) (*PathwayService, error) {
	pathwaysService := &PathwayService{
		definitions: definitions,
		progress:    progress,
	}
	err := pathwaysService.Load()
	if err != nil {
		return nil, err
	}
	return pathwaysService, nil
}

func (s *PathwayService) GeneratedAt() time.Time {
	return s.invites.GeneratedAt
}

func (s *PathwayService) Load() error {
	var invites domain.Invites
	if err := json.Unmarshal(pathways.Pathways, &invites); err != nil {
		return err
	}
	s.invites = invites
	s.pathways = map[string]*domain.RouteNode{}
	s.pathwaysTo = map[string][]*domain.Route{}
	s.names = map[string]string{}

	for k, v := range invites.Trackers {
		n := s.getNode(k)
		n.Routes = append(n.Routes, s.getRoutes(invites, n)...)
		s.names[strings.ToLower(k)] = k
		if v.InviteGroups == nil {
			v.InviteGroups = make([]domain.UserGroup, 0)
		}
	}
	return nil
}

func (s *PathwayService) GetTrackers(ctx context.Context) ([]*domain.PathwayTracker, error) {
	snapshots, err := s.progress.GetSnapshots(ctx)
	if err != nil {
		return nil, err
	}
	trackers := []*domain.PathwayTracker{}
	for tracker, node := range s.pathways {
		trackerInvites, ok := s.invites.Trackers[tracker]
		if !ok {
			slog.Warn("no invites found for tracker in pathways data", "tracker", tracker)
			continue
		}

		snapshot, ok := snapshots[tracker]
		isMember := false
		hasInviteForums := false
		if ok {
			isMember = true

			progress, err := GetGroupProgression(snapshot, snapshot.Tracker.Definition.UserGroups)
			if err != nil {
				return nil, err
			}
			milestoneProgress := GetMilestoneProgression(snapshot, snapshot.Tracker.Definition.Milestones)

			hasInviteForums = domain.HasUnlock(progress, milestoneProgress, domain.InviteForumsUnlock)
		}
		trackers = append(trackers, &domain.PathwayTracker{
			Name:            tracker,
			Info:            trackerInvites.Info,
			IsMember:        isMember,
			HasInviteForums: hasInviteForums,
			RoutesOutCount:  len(node.Routes),
			RoutesInCount:   len(s.pathwaysTo[tracker]),
		})
	}

	return trackers, nil
}

func (s *PathwayService) GetTracker(ctx context.Context, name string) (*domain.PathwayTrackerWithRoutes, error) {
	trackerPathways, ok := s.pathways[name]
	if !ok {
		return nil, domain.ErrNotFound
	}

	trackerInvites, ok := s.invites.Trackers[name]
	if !ok {
		return nil, domain.ErrNotFound
	}

	trackerSnapshots, err := s.progress.GetSnapshots(ctx)
	if err != nil {
		return nil, err
	}

	trackerDef, ok := s.definitions.GetName(name)
	var inviteGroups []domain.UserGroup
	milestones := []domain.Milestone{}
	if ok {
		inviteGroups, milestones = trackerDef.FindUnlock(domain.InviteForumsUnlock)
		inviteGroups = domain.GetLowestUnlockPerTrack(domain.InviteForumsUnlock, inviteGroups)
		if len(inviteGroups) == 0 {
			inviteGroups = trackerInvites.InviteGroups
		}
	} else {
		inviteGroups = trackerInvites.InviteGroups
	}

	var inviteProgress *domain.InviteProgression
	snapshot, ok := trackerSnapshots[name]
	isMember := false
	hasInviteForums := false
	if ok {
		isMember = true

		progress, err := GetGroupProgression(snapshot, inviteGroups)
		if err != nil {
			return nil, err
		}
		milestoneProgress := GetMilestoneProgression(snapshot, milestones)

		hasInviteForums = domain.HasUnlock(progress, milestoneProgress, domain.InviteForumsUnlock)
		inviteProgress = &domain.InviteProgression{Groups: progress, Milestones: milestoneProgress}
	}

	routesOut := []domain.Route{}
	for _, r := range trackerPathways.Routes {
		ro := *r
		if isMember {
			progress, err := GetRouteProgression(snapshot, ro)
			if err != nil {
				slog.Warn("skipping route, failed to get progression", "tracker", name, "error", err)
				continue
			}
			ro.Progress = &progress
		}
		routesOut = append(routesOut, ro)
	}
	routesIn := []domain.Route{}
	for _, r := range s.pathwaysTo[name] {
		ri := *r
		if snap, ok := trackerSnapshots[r.From]; ok {
			progress, err := GetRouteProgression(snap, ri)
			if err != nil {
				slog.Warn("skipping route, failed to get progression", "tracker", name, "error", err)
				continue
			}
			ri.Progress = &progress
		}
		routesIn = append(routesIn, ri)
	}

	return &domain.PathwayTrackerWithRoutes{
		Name:             name,
		Info:             trackerInvites.Info,
		IsMember:         isMember,
		HasInviteForums:  hasInviteForums,
		InviteGroups:     inviteGroups,
		InviteMilestones: milestones,
		Progression:      inviteProgress,
		RoutesOut:        routesOut,
		RoutesIn:         routesIn,
	}, nil
}

func (s *PathwayService) GetTrackerRoutes(name string) (*domain.RouteNode, error) {
	node, ok := s.pathways[name]
	if !ok {
		return nil, domain.ErrNotFound
	}
	return node, nil
}

func (s *PathwayService) GetRoutesTo(ctx context.Context, to string, filter domain.RouteFilter) ([]domain.FullRoute, error) {
	if _, ok := s.pathwaysTo[to]; !ok {
		if _, ok := s.pathways[to]; !ok {
			return nil, domain.ErrNotFound
		}
	}
	for _, t := range filter.AvoidTrackers {
		if _, ok := s.pathways[t]; !ok {
			return nil, fmt.Errorf("unknown tracker %s: %w", t, domain.ErrBadRequest)
		}
	}
	snapshots, err := s.progress.GetSnapshots(ctx)
	if err != nil {
		return nil, err
	}
	if _, ok := snapshots[to]; ok {
		return nil, domain.ErrRouteToTrackerAlreadyIn
	}

	fullRoutes := []domain.FullRoute{}
	for name, snapshot := range snapshots {
		rp := NewRoutePlanner(s.pathways, map[string]domain.Snapshot{name: snapshot}, filter)
		search, err := rp.GetShortestPath()
		if err != nil {
			return nil, err
		}
		route, err := rp.GetRouteTo(search, to)
		if err != nil {
			continue
		}
		if route.Contains(snapshots) {
			continue
		}
		fullRoutes = append(fullRoutes, route)
	}
	slices.SortFunc(fullRoutes, func(a, b domain.FullRoute) int {
		return cmp.Or(
			cmp.Compare(a.TotalCost, b.TotalCost),
			cmp.Compare(boolToInt(b.Routes[0].Progress.IsMet), boolToInt(a.Routes[0].Progress.IsMet)),
			cmp.Compare(strings.ToLower(a.Routes[0].From), strings.ToLower(b.Routes[0].From)),
		)
	})
	return fullRoutes, nil
}

func boolToInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func (s *PathwayService) GetJoinable(ctx context.Context, filter domain.RouteFilter) ([]domain.Route, error) {
	snapshots, err := s.progress.GetSnapshots(ctx)
	if err != nil {
		return nil, err
	}
	for _, t := range filter.AvoidTrackers {
		if _, ok := s.pathways[t]; !ok {
			return nil, fmt.Errorf("unknown tracker %s: %w", t, domain.ErrBadRequest)
		}
	}

	routes := []domain.Route{}
	for name, snapshot := range snapshots {
		rp := NewRoutePlanner(s.pathways, map[string]domain.Snapshot{name: snapshot}, filter)
		search := rp.GetInitialGraph()
		for _, v := range search.prev {
			if v.Progress.IsMet || v.Progress.IsOnlyManual {
				routes = append(routes, v)
			}
		}
	}
	return routes, nil
}

func (s *PathwayService) getNode(name string) *domain.RouteNode {
	n, ok := s.pathways[name]
	if !ok {
		n = &domain.RouteNode{Name: name, Routes: []*domain.Route{}}
		s.pathways[name] = n
	}
	return n
}

func (s *PathwayService) getRoutes(invites domain.Invites, node *domain.RouteNode) []*domain.Route {
	tracker, ok := invites.Trackers[node.Name]
	if !ok {
		return []*domain.Route{}
	}
	routes := []*domain.Route{}

	var defGroups []domain.UserGroup
	def, ok := s.definitions.GetName(node.Name)
	if ok {
		defGroups = def.UserGroups
	} else {
		defGroups = []domain.UserGroup{}
	}

	for to, inv := range tracker.Invites {
		reqGroups := s.requiredGroups(inv, defGroups, tracker.InviteGroups)
		route := &domain.Route{
			From:      node.Name,
			To:        to,
			Invite:    inv,
			ReqGroups: reqGroups,
			Cost:      domain.Resolve(inv.Metrics, reqGroups).Cost(),
		}
		routes = append(routes, route)
		s.pathwaysTo[to] = append(s.pathwaysTo[to], route)
	}
	return routes
}

func (s *PathwayService) requiredGroups(invite domain.Invite, defGroups []domain.UserGroup, inviteGroups []domain.UserGroup) []domain.UserGroup {
	reqGroups := invite.Metrics.Groups()

	getGroup := func(groupName string) *domain.UserGroup {
		for _, g := range defGroups {
			if g.Name == groupName {
				return &g
			}
		}
		for _, g := range inviteGroups {
			if g.Name == groupName {
				return &g
			}
		}
		return nil
	}

	var groups []domain.UserGroup
	for _, g := range reqGroups {
		gr := getGroup(g)
		if gr == nil {
			continue
		}
		groups = append(groups, *gr)
	}
	if (len(reqGroups) == 0 && len(groups) == 0) || invite.InviteForums {
		g := domain.GetLowestUnlockPerTrack(domain.InviteForumsUnlock, defGroups)
		if len(g) == 0 {
			g = inviteGroups
		}
		groups = append(groups, g...)
	}
	return groups
}
