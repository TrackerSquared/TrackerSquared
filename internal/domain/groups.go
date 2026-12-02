package domain

import (
	"context"
	"time"
)

type GroupEventType string

const (
	PromotionEvent GroupEventType = "promotion"
	DemotionEvent  GroupEventType = "demotion"
	InitialEvent   GroupEventType = "initial"
)

type GroupEvent struct {
	ID          int64          `json:"id"`
	TrackerSlug string         `json:"tracker_slug"`
	FromGroup   *string        `json:"from_group"`
	ToGroup     string         `json:"to_group"`
	EventType   GroupEventType `json:"event_type"`
	Timestamp   time.Time      `json:"timestamp"`
}

type UserGroupRepository interface {
	Get(ctx context.Context, id int64) (*GroupEvent, error)
	ListTrackerEvents(ctx context.Context, trackerSlug string) ([]*GroupEvent, error)
	List(ctx context.Context, from *time.Time, to *time.Time) ([]*GroupEvent, error)
	GetTrackerLatest(ctx context.Context, trackerSlug string) (*GroupEvent, error)
	Create(ctx context.Context, event *GroupEvent) error
	Delete(ctx context.Context, id int64) error
	Update(ctx context.Context, event *GroupEvent) error
}

type Snapshot struct {
	Tracker       *Tracker
	DataPoint     *DataPoint
	CustomMetrics map[string]any
	Taken         time.Time
}

type Progression struct {
	Remaining     Requirements `json:"remaining"`
	IsMet         bool         `json:"is_met"`
	FailedToCheck []string     `json:"failed_to_check,omitempty"`
}

type GroupProgression struct {
	UserGroup
	Progression
	IsEligible bool `json:"is_eligible,omitempty"`
}

type MilestoneProgression struct {
	Milestone
	Progression
}

func HasUnlock(groups []GroupProgression, milestones []MilestoneProgression, unlock UnlockType) bool {
	for _, g := range groups {
		if !g.IsMet {
			continue
		}
		if u := FindUnlock(unlock, g.Unlocks); u != nil {
			return true
		}
	}
	for _, m := range milestones {
		if !m.IsMet {
			continue
		}
		if u := FindUnlock(unlock, m.Unlocks); u != nil {
			return true
		}
	}
	return false
}

type NullableGroupEvent struct {
	ID          *int64
	TrackerSlug *string
	FromGroup   *string
	ToGroup     *string
	EventType   *GroupEventType
	Timestamp   *time.Time
}

func (n *NullableGroupEvent) ToGroupEvent() *GroupEvent {
	if n == nil || n.ID == nil || n.TrackerSlug == nil || n.ToGroup == nil || n.EventType == nil || n.Timestamp == nil {
		return nil
	}
	return &GroupEvent{
		ID:          *n.ID,
		TrackerSlug: *n.TrackerSlug,
		FromGroup:   n.FromGroup,
		ToGroup:     *n.ToGroup,
		EventType:   *n.EventType,
		Timestamp:   *n.Timestamp,
	}
}
