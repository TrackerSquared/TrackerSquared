package service

import (
	"log/slog"
	"math"
	"slices"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type RoutePlanner struct {
	pathways  map[string]*domain.RouteNode
	snapshots map[string]domain.Snapshot
	filter    domain.RouteFilter
}

func NewRoutePlanner(
	pathways map[string]*domain.RouteNode,
	snapshots map[string]domain.Snapshot,
	filter domain.RouteFilter,
) *RoutePlanner {
	return &RoutePlanner{
		pathways:  pathways,
		snapshots: snapshots,
		filter:    filter,
	}
}

type Search struct {
	visited map[string]bool
	prev    map[string]domain.Route
	cost    map[string]float64
}

func (s *RoutePlanner) GetInitialGraph() Search {
	m := Search{
		visited: make(map[string]bool, len(s.pathways)),
		prev:    map[string]domain.Route{},
		cost:    map[string]float64{},
	}

	for name, snapshot := range s.snapshots {
		m.cost[name] = 0

		if !useTracker(name, *snapshot.Tracker, s.filter) {
			continue
		}

		routes, ok := s.pathways[name]
		if !ok {
			slog.Debug("tracker has no routes", "tracker", name)
			continue
		}

		for _, r := range routes.Routes {
			hop := *r
			to := hop.To
			routeProgression, err := GetRouteProgression(snapshot, hop)
			if err != nil {
				slog.Error("error when getting route progression", "error", err)
				continue
			}
			combinedReqs := domain.Resolve(routeProgression.Progress.Remaining, routeProgression.GroupsRemaining())
			if containsExcludedRequirements(combinedReqs, s.filter) {
				continue
			}
			if s.filter.ActiveOnly != nil && *s.filter.ActiveOnly {
				if r.Invite.Active != "yes" {
					continue
				}
			}
			hop.Progress = &routeProgression
			cost := combinedReqs.Cost()

			if c, ok := m.cost[to]; !ok || cost < c {
				m.cost[to] = cost
				hop.Cost = cost
				m.prev[to] = hop
				m.visited[to] = m.visited[to] || false
			}
		}
		m.visited[name] = true
	}
	return m
}

func (s *RoutePlanner) GetShortestPath() (Search, error) {
	m := s.GetInitialGraph()

	for {
		var smallest string
		smallestCost := math.Inf(1)
		for k, v := range m.visited {
			if v {
				continue
			}
			c, ok := m.cost[k]
			if !ok {
				continue
			}
			if c < smallestCost {
				smallestCost = c
				smallest = k
			}
		}
		if smallest == "" {
			break
		}

		node, ok := s.pathways[smallest]
		if !ok || slices.Contains(s.filter.AvoidTrackers, smallest) {
			m.visited[smallest] = true
			continue
		}
		currentCost := m.cost[smallest]
		for _, r := range node.Routes {
			if containsExcludedRequirements(domain.Resolve(r.Invite.Metrics, r.ReqGroups), s.filter) {
				continue
			}
			if s.filter.ActiveOnly != nil && *s.filter.ActiveOnly {
				if r.Invite.Active != "yes" {
					continue
				}
			}
			hop := *r
			to := hop.To
			cost := currentCost + hop.Cost
			if c, ok := m.cost[to]; !ok || cost < c {
				hop.Cost = cost
				m.cost[to] = cost
				m.prev[to] = hop
				m.visited[to] = m.visited[to] || false
			}
		}
		m.visited[smallest] = true
	}
	return m, nil
}

func (s *RoutePlanner) GetRouteTo(search Search, dest string) (domain.FullRoute, error) {
	d, ok := search.prev[dest]
	if !ok {
		return domain.FullRoute{}, domain.ErrNoRoute
	}

	route := []domain.Route{d}
	for {
		current := route[len(route)-1]
		d, ok := search.prev[current.From]
		if !ok {
			break
		}
		if _, ok := s.snapshots[current.From]; ok {
			break
		}
		route = append(route, d)
	}
	slices.Reverse(route)
	return domain.NewFullRoute(route), nil
}

func useTracker(name string, tracker domain.Tracker, filter domain.RouteFilter) bool {
	if filter.InviteForumsOnly != nil && *filter.InviteForumsOnly {
		if !tracker.HasUnlock(domain.InviteForumsUnlock) {
			return false
		}
	}

	return !slices.Contains(filter.AvoidTrackers, name)
}

func containsExcludedRequirements(req domain.Requirements, filter domain.RouteFilter) bool {
	return slices.ContainsFunc(filter.ExcludeMetrics, req.Needs)
}

func GetRouteProgression(snapshot domain.Snapshot, route domain.Route) (domain.RouteProgression, error) {
	isManualOnly := false
	isMet := true
	eval := NewRequirementEvaluatorSnapshot(snapshot)
	progress, err := eval.EvaluateRequirement(route.Invite.Metrics)
	if err != nil {
		slog.Error("error when getting route progression", "error", err)
		return domain.RouteProgression{}, err
	}
	if !progress.IsMet {
		isMet = false
		p, err := eval.EvaluateRequirement(route.Invite.Metrics.RemoveManual())
		if err != nil {
			return domain.RouteProgression{}, err
		}
		if p.IsMet {
			isManualOnly = true
		}
	}

	groupProgress, err := GetGroupProgression(snapshot, route.ReqGroups)
	if err != nil {
		return domain.RouteProgression{}, err
	}

	groupMet := false
	eligibleGroups := []domain.GroupProgression{}
	for _, g := range groupProgress {
		if g.IsMet {
			groupMet = true
			groupProgress = []domain.GroupProgression{g}
			break
		}
		if g.IsEligible {
			eligibleGroups = append(eligibleGroups, g)
		}
	}
	if !groupMet && len(eligibleGroups) > 0 {
		groupProgress = eligibleGroups
	}

	if len(route.ReqGroups) == 0 {
		groupMet = true
	}
	if !groupMet {
		isMet = false
		isManualOnly = false
	}
	return domain.RouteProgression{
		Progress:         progress,
		GroupProgression: groupProgress,
		IsMet:            isMet,
		IsOnlyManual:     isManualOnly,
	}, nil
}

func GetGroupProgression(snapshot domain.Snapshot, groups []domain.UserGroup) ([]domain.GroupProgression, error) {
	tracker := snapshot.Tracker
	currentGroup, cgErr := tracker.CurrentGroup()

	eval := NewRequirementEvaluatorSnapshot(snapshot)
	groupProgress := []domain.GroupProgression{}
	for _, g := range groups {
		if cgErr == nil {
			target, err := tracker.Definition.FindGroup(g.Name)
			if err == nil && domain.IsGroupEqualOrBetter(target, currentGroup) {
				groupProgress = append(groupProgress, domain.GroupProgression{
					UserGroup:   g,
					Progression: domain.Progression{IsMet: true},
				})
				continue
			}
		}

		progress, err := eval.EvaluateRequirement(g.Requirements)
		if err != nil {
			slog.Error("error when getting group progression", "error", err)
			continue
		}
		isEligible := progress.IsMet
		progress.IsMet = false
		groupProgression := domain.GroupProgression{Progression: progress, UserGroup: g, IsEligible: isEligible}
		groupProgress = append(groupProgress, groupProgression)
	}
	return groupProgress, nil
}

func GetMilestoneProgression(snapshot domain.Snapshot, milestones []domain.Milestone) []domain.MilestoneProgression {
	milestoneProgress := []domain.MilestoneProgression{}
	eval := NewRequirementEvaluatorSnapshot(snapshot)
	for _, m := range milestones {
		progress, err := eval.EvaluateRequirement(m.Requirements)
		if err != nil {
			slog.Error("error when getting milestone progression", "error", err)
			continue
		}
		milestoneProgression := domain.MilestoneProgression{Progression: progress, Milestone: m}
		milestoneProgress = append(milestoneProgress, milestoneProgression)
	}
	return milestoneProgress
}
