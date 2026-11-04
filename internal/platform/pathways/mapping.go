// Package pathways WIP
package pathways

import (
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

var ErrParse = errors.New("failed to parse input")

type response struct {
	TrackerInfo       map[string]domain.Info          `json:"trackerInfo"`
	UnlockInviteClass map[string]unlockInvite         `json:"unlockInviteClass"`
	RouteInfo         map[string]map[string]routeInfo `json:"routeInfo"`
}

type unlockInvite struct {
	Days         int    `json:"days"`
	Requirements string `json:"requirements"`
}

func (i unlockInvite) parseGroups() []domain.UserGroup {
	preprocessed := getPreprocessingRewrite(i.Requirements)
	groups := strings.Split(preprocessed, ";")
	multiGroup := regexp.MustCompile(fmt.Sprintf(`(%s*)\+?:`, getGroupsRegexInner()))
	groupsDivded := []string{}
	for _, g := range groups {
		matches := multiGroup.FindAllStringSubmatchIndex(g, -1)
		if len(matches) > 1 {
			for i := range matches {
				if i == len(matches)-1 {
					groupsDivded = append(groupsDivded, g[matches[i][0]:])
				} else {
					groupsDivded = append(groupsDivded, g[matches[i][0]:matches[i+1][0]])
				}
			}
		} else {
			groupsDivded = append(groupsDivded, g)
		}
	}

	userGroups := []domain.UserGroup{}
	for _, g := range groupsDivded {
		preprocessed := getPreprocessingRewrite(g)
		if preprocessed == "Invite forum access" {
			report.Counts.NoReqsForForumSpecified += 1
			continue
		}
		groupData := strings.Split(preprocessed, ":")
		if len(groupData) != 2 {
			report.AddIssue(dataNotMatchingStructure, fmt.Sprintf("wanted: 2, got: %d", len(groupData)))
			continue
		}
		group := domain.UserGroup{
			Name: getGroupName(groupData[0]),
		}

		requirements := parseRequirements(groupData[1])
		group.Requirements = *requirements

		userGroups = append(userGroups, group)
	}
	return userGroups
}

func (i *unlockInvite) UnmarshalJSON(data []byte) error {
	var vals []json.RawMessage
	if err := json.Unmarshal(data, &vals); err != nil {
		return err
	}
	if len(vals) != 2 {
		return ErrParse
	}
	unlock := unlockInvite{}
	if err := json.Unmarshal(vals[0], &unlock.Days); err != nil {
		return fmt.Errorf("failed to unpack days:%w: %w", ErrParse, err)
	}
	if err := json.Unmarshal(vals[1], &unlock.Requirements); err != nil {
		return fmt.Errorf("failed to unpack requirements:%w: %w", ErrParse, err)
	}
	*i = unlock
	return nil
}

type routeInfo struct {
	Days         *int                `json:"days"`
	Requirements string              `json:"reqs"`
	Active       domain.ActiveInvite `json:"active"`
	Updated      string              `json:"updated"`
}

func (r *response) ToInvites() domain.Invites {
	report.NewReport()
	invites := map[string]*domain.TrackersInvites{}
	for k, v := range r.TrackerInfo {
		name := getTrackerName(k)
		tracker := domain.TrackersInvites{}
		tracker.Info = v
		invites[name] = &tracker
		report.Counts.Trackers += 1
	}
	for _, v := range r.RouteInfo {
		for k, route := range v {
			to := getTrackerName(k)
			_, ok := invites[to]
			if ok {
				continue
			}
			if route.Requirements == "Removed" || route.Requirements == "Abandoned" {
				continue
			}
			tracker := domain.TrackersInvites{}
			invites[to] = &tracker
			report.Counts.Trackers += 1
		}
	}

	for k, v := range r.UnlockInviteClass {
		name := getTrackerName(k)
		report.OpenTracker(name)

		i, ok := invites[name]
		if !ok {
			report.AddIssue(noTrackerInfo, fmt.Sprintf("skipped invite class for: %s", k))
			continue
		}
		i.InviteGroups = v.parseGroups()
		report.CloseTracker()
	}
	for k, v := range r.RouteInfo {
		from := getTrackerName(k)
		report.OpenTracker(from)

		tracker, ok := invites[from]
		if !ok {
			report.AddIssue(noTrackerInfo, fmt.Sprintf("skipped routes for: %s", from))
			continue
		}
		inviteRequirementsParse(tracker, v)
		report.CloseTracker()
	}

	report.Sort()
	i := domain.NewInvites()
	i.Trackers = invites
	return i
}

func inviteRequirementsParse(tracker *domain.TrackersInvites, routes map[string]routeInfo) {
	tracker.Invites = map[string]domain.Invite{}
	for k, info := range routes {
		to := getTrackerName(k)
		report.OpenRoute(to)
		invite := domain.Invite{
			Active:  info.Active,
			Updated: info.Updated,
			Text:    info.Requirements,
		}

		if info.Requirements == "Invite forum access" || info.Requirements == "None" {
			invite.InviteForums = true
			tracker.Invites[to] = invite
			report.Counts.InviteForumAccess += 1
			report.CloseRoute()
			continue
		}
		if info.Requirements == "Removed" || info.Requirements == "Abandoned" {
			report.Counts.InactiveSkipped += 1
			report.CloseRoute()
			continue
		}
		preprocessed := getPreprocessingRewrite(info.Requirements)
		reqs := parseRequirements(preprocessed)
		invite.Metrics = *reqs
		report.Counts.Routes += 1
		report.CloseRoute()

		tracker.Invites[to] = invite
	}

}
