package domain

type PathwayTracker struct {
	Name            string `json:"name"`
	Info            Info   `json:"info"`
	IsMember        bool   `json:"is_member"`
	HasInviteForums bool   `json:"has_invite_forums"`
	RoutesOutCount  int    `json:"num_routes_out"`
	RoutesInCount   int    `json:"num_routes_in"`
}

type PathwayTrackerWithRoutes struct {
	Name             string             `json:"name"`
	Info             Info               `json:"info"`
	IsMember         bool               `json:"is_member"`
	HasInviteForums  bool               `json:"has_invite_forums"`
	InviteGroups     []UserGroup        `json:"invite_groups"`
	InviteMilestones []Milestone        `json:"invite_milestones,omitempty"`
	Progression      *InviteProgression `json:"invite_progression,omitempty"`
	RoutesOut        []Route            `json:"routes_out"`
	RoutesIn         []Route            `json:"routes_in"`
}

type InviteProgression struct {
	Groups     []GroupProgression     `json:"groups"`
	Milestones []MilestoneProgression `json:"milestones"`
}

type RouteNode struct {
	Name   string   `json:"name"`
	Routes []*Route `json:"routes"`
}

type Route struct {
	From      string            `json:"from"`
	To        string            `json:"to"`
	Invite    Invite            `json:"invite"`
	Cost      float64           `json:"cost"`
	ReqGroups []UserGroup       `json:"required_groups"`
	Progress  *RouteProgression `json:"progress"`
}

type RouteProgression struct {
	Progress         Progression        `json:"progress"`
	GroupProgression []GroupProgression `json:"group_progression"`
	IsMet            bool               `json:"is_met"`
	IsOnlyManual     bool               `json:"is_manual_only"`
}

func (r *RouteProgression) GroupsRemaining() []UserGroup {
	groups := make([]UserGroup, len(r.GroupProgression))
	for i, g := range r.GroupProgression {
		groups[i] = UserGroup{
			Requirements: g.Remaining,
		}
	}
	return groups
}

type FullRoute struct {
	Routes    []Route `json:"routes"`
	TotalCost float64 `json:"total_cost"`
}

func NewFullRoute(routes []Route) FullRoute {
	return FullRoute{
		Routes:    routes,
		TotalCost: routes[len(routes)-1].Cost,
	}
}

func (r *FullRoute) Contains(t map[string]Snapshot) bool {
	for _, route := range r.Routes {
		_, ok := t[route.To]
		if ok {
			return true
		}
	}
	return false
}

type RouteFilter struct {
	ExcludeMetrics   []string
	ActiveOnly       *bool
	InviteForumsOnly *bool
	AvoidTrackers    []string
}
