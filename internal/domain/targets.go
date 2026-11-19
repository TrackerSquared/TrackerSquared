package domain

import (
	"context"
	"time"
)

type TargetType string

const (
	UserGroupTarget TargetType = "user_group"
	MilestoneTarget TargetType = "milestone"
	UnlockTarget    TargetType = "unlock"
	MetricTarget    TargetType = "metric"
)

type Target struct {
	ID          int64      `json:"id"`
	TrackerSlug string     `json:"tracker_slug"`
	TargetType  TargetType `json:"target_type"`
	TargetRef   string     `json:"target_ref"`
	Operator    *string    `json:"operator,omitempty"`
	TargetValue *string    `json:"target_value"`
	IsCompleted bool       `json:"is_completed"`
	AchievedAt  *time.Time `json:"achieved_at,omitempty"`
	CreatedAt   time.Time  `json:"created_at"`
}

func (t Target) Validate() bool {
	if !(t.TargetType == UserGroupTarget || t.TargetType == MilestoneTarget || t.TargetType == UnlockTarget || t.TargetType == MetricTarget) {
		return false
	}
	if t.TargetType == MetricTarget && ((t.Operator == nil || *t.Operator == "") || (t.TargetValue == nil || *t.TargetValue == "")) {
		return false
	}
	return true
}

type TargetsRepository interface {
	GetTarget(ctx context.Context, id int64) (*Target, error)
	List(ctx context.Context) ([]*Target, error)
	ListByTracker(ctx context.Context, trackerSlug string) ([]*Target, error)
	Create(ctx context.Context, target *Target) error
	Update(ctx context.Context, target *Target) error
	SetTargetCompletion(ctx context.Context, target *Target, isCompleted bool) error
	Delete(ctx context.Context, id int64) error
}

type TargetProgression struct {
	Target               `json:",inline"`
	GroupProgression     []GroupProgression     `json:"group_progression,omitempty"`
	MilestoneProgression []MilestoneProgression `json:"milestone_progression,omitempty"`
}
