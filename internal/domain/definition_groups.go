package domain

import (
	"cmp"
	"math"
	"slices"
	"strings"

	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

type Requirements struct {
	Upload      *units.ByteSize `json:"upload,omitempty" yaml:"upload,omitempty"`
	Download    *units.ByteSize `json:"download,omitempty" yaml:"download,omitempty"`
	Seedsize    *units.ByteSize `json:"seedsize,omitempty" yaml:"seedsize,omitempty"`
	Ratio       *float64        `json:"ratio,omitempty" yaml:"ratio,omitempty"`
	MaxRatio    *float64        `json:"max_ratio,omitempty" yaml:"maxRatio,omitempty"`
	AccountAge  *units.Duration `json:"account_age,omitempty" yaml:"accountAge,omitempty"`
	AvgSeedtime *units.Duration `json:"average_seedtime,omitempty" yaml:"seedtimeAvg,omitempty"`
	Uploads     *int            `json:"uploads,omitempty" yaml:"uploads,omitempty"`
	BonusPoints *float64        `json:"bonus_points,omitempty" yaml:"bonusPoints,omitempty"`
	Seeding     *int            `json:"seeding,omitempty" yaml:"seeding,omitempty"`
	Snatched    *int            `json:"snatched,omitempty" yaml:"snatched,omitempty"`
	UserGroup   *string         `json:"user_group,omitempty" yaml:"userGroup,omitempty"`

	Custom map[string]any `json:"custom,omitempty" yaml:"custom,omitempty"`
	AnyOf  []Requirements `json:"any_of,omitempty" yaml:"anyOf,omitempty"`
	AllOf  []Requirements `json:"all_of,omitempty" yaml:"allOf,omitempty"`
}

func (r *Requirements) IsZero() bool {
	if r.Upload == nil &&
		r.Download == nil &&
		r.Seedsize == nil &&
		r.Ratio == nil &&
		r.MaxRatio == nil &&
		r.AccountAge == nil &&
		r.AvgSeedtime == nil &&
		r.Uploads == nil &&
		r.BonusPoints == nil &&
		r.Seeding == nil &&
		r.Snatched == nil &&
		r.UserGroup == nil &&
		len(r.Custom) == 0 &&
		len(r.AnyOf) == 0 &&
		len(r.AllOf) == 0 {
		return true
	}
	return false
}

func (r Requirements) RemoveManual() Requirements {
	requirement := r
	requirement.Custom = map[string]any{}
	for k, v := range r.Custom {
		if strings.HasPrefix(k, "manual:") {
			continue
		}
		requirement.Custom[k] = v
	}
	anyOf := []Requirements{}
	for _, req := range r.AnyOf {
		anyOf = append(anyOf, req.RemoveManual())
	}
	requirement.AnyOf = anyOf
	allOf := []Requirements{}
	for _, req := range r.AllOf {
		allOf = append(allOf, req.RemoveManual())
	}
	requirement.AllOf = allOf
	return requirement
}

func (r *Requirements) Groups() []string {
	groups := []string{}
	if r.UserGroup != nil {
		groups = append(groups, *r.UserGroup)
	}
	for _, r := range r.AnyOf {
		groups = append(groups, r.Groups()...)
	}
	for _, r := range r.AllOf {
		groups = append(groups, r.Groups()...)
	}
	return groups
}

func (r Requirements) Cost() float64 {
	cost := 0.0
	if r.AccountAge != nil {
		cost = r.AccountAge.ToDuration().Hours()
	}
	for _, req := range r.AllOf {
		cost = max(cost, req.Cost())
	}

	minCost := math.Inf(1)
	for _, req := range r.AnyOf {
		minCost = min(req.Cost(), minCost)
	}
	if minCost != math.Inf(1) {
		cost = max(cost, minCost)
	}
	return cost
}

var needsKeys = map[string]struct{}{
	"upload":           {},
	"download":         {},
	"seedsize":         {},
	"ratio":            {},
	"max_ratio":        {},
	"account_age":      {},
	"average_seedtime": {},
	"uploads":          {},
	"bonus_points":     {},
	"seeding":          {},
	"snatched":         {},
	"user_group":       {},
	"manual":           {},
}

func IsMetricReqKey(m string) bool {
	_, ok := needsKeys[m]
	return ok
}

func (r *Requirements) Needs(key string) bool {
	checkInner := func() bool {
		for _, req := range r.AllOf {
			if req.Needs(key) {
				return true
			}
		}
		if len(r.AnyOf) == 0 {
			return false
		}
		for _, req := range r.AnyOf {
			if !req.Needs(key) {
				return false
			}
		}
		return true
	}
	switch key {
	case "upload":
		return r.Upload != nil || checkInner()
	case "download":
		return r.Download != nil || checkInner()
	case "seedsize":
		return r.Seedsize != nil || checkInner()
	case "ratio":
		return r.Ratio != nil || checkInner()
	case "max_ratio":
		return r.MaxRatio != nil || checkInner()
	case "account_age":
		return r.AccountAge != nil || checkInner()
	case "average_seedtime":
		return r.AvgSeedtime != nil || checkInner()
	case "uploads":
		return r.Uploads != nil || checkInner()
	case "bonus_points":
		return r.BonusPoints != nil || checkInner()
	case "seeding":
		return r.Seeding != nil || checkInner()
	case "snatched":
		return r.Snatched != nil || checkInner()
	case "user_group":
		return r.UserGroup != nil || checkInner()
	case "manual":
		for k := range r.Custom {
			if strings.HasPrefix(k, "manual:") {
				return true
			}
		}
		return checkInner()
	default:
		return false
	}
}

func Resolve(req Requirements, groups []UserGroup) Requirements {
	r := Requirements{}

	r.AllOf = append(r.AllOf, req)
	groupReq := Requirements{}
	for _, g := range groups {
		groupReq.AnyOf = append(groupReq.AnyOf, g.Requirements)
	}
	r.AllOf = append(r.AllOf, groupReq)

	return r
}

type UnlockType string

const (
	InviteForumsUnlock UnlockType = "inviteForums"
	FreeleechUnlock    UnlockType = "freeleech"
)

type Unlock struct {
	Type    UnlockType `json:"type" yaml:"type"`
	Count   *int       `json:"count,omitempty" yaml:"count,omitempty"`
	OneTime *bool      `json:"one_time,omitempty" yaml:"oneTime,omitempty"`
}

type UserGroup struct {
	ID           *string      `json:"id,omitempty" yaml:"id,omitempty"`
	Name         string       `json:"name" yaml:"name"`
	Tier         int          `json:"tier" yaml:"tier"`
	Type         *string      `json:"type,omitempty" yaml:"type,omitempty"`
	Note         *string      `json:"note,omitempty" yaml:"note,omitempty"`
	Track        *string      `json:"track,omitempty" yaml:"track,omitempty"`
	Requirements Requirements `json:"requirements" yaml:"requirements"`
	Demotion     Requirements `json:"demotion" yaml:"demotion"`
	Unlocks      []Unlock     `json:"unlocks,omitempty" yaml:"unlocks,omitempty"`
}

type Milestone struct {
	ID           *string      `json:"id" yaml:"id"`
	Name         string       `json:"name" yaml:"name"`
	Requirements Requirements `json:"requirements" yaml:"requirements"`
	Unlocks      []Unlock     `json:"unlocks" yaml:"unlocks"`
}

func FindUnlock(unlockName UnlockType, unlocks []Unlock) *Unlock {
	for _, unlock := range unlocks {
		if unlock.Type == unlockName {
			return &unlock
		}
	}
	return nil
}

func GetLowestUnlockPerTrack(unlockName UnlockType, groups []UserGroup) []UserGroup {
	var lowestGlobal *UserGroup
	trackLowest := map[string]UserGroup{}
	for _, group := range groups {
		unlock := FindUnlock(unlockName, group.Unlocks)
		if unlock == nil {
			continue
		}
		if group.Track == nil {
			if lowestGlobal == nil || group.Tier < lowestGlobal.Tier {
				lowestGlobal = new(group)
			}
		} else {
			existing, isOk := trackLowest[*group.Track]
			if !isOk || group.Tier < existing.Tier {
				trackLowest[*group.Track] = group
			}
		}
	}

	lowestGroups := []UserGroup{}
	if lowestGlobal != nil {
		lowestGroups = append(lowestGroups, *lowestGlobal)
	}
	for _, g := range trackLowest {
		lowestGroups = append(lowestGroups, g)
	}
	slices.SortFunc(lowestGroups, func(a, b UserGroup) int {
		return cmp.Compare(a.Name, b.Name)
	})
	return lowestGroups
}

func IsGroupEqualOrBetter(target UserGroup, actual UserGroup) bool {
	if target.Track == nil || *target.Track == "" {
		return actual.Tier >= target.Tier
	}

	if actual.Track == nil || *actual.Track != *target.Track {
		return false
	}

	return actual.Tier >= target.Tier
}

func FindGroupsWithUnlock(unlockName UnlockType, groups []UserGroup) []UserGroup {
	foundGroups := []UserGroup{}
	for _, g := range groups {
		for _, u := range g.Unlocks {
			if u.Type == unlockName {
				foundGroups = append(foundGroups, g)
				break
			}
		}
	}
	return foundGroups
}
