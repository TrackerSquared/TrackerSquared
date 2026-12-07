package domain

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"
)

type ActionType string
type ActionTarget string

const (
	TrackerAction ActionType   = "tracker"
	SetJoinDate   ActionTarget = "set_join_date"

	ProwlarrAction   ActionType   = "prowlarr"
	SetIndexerActive ActionTarget = "set_indexer_active"
	SetTrackerActive ActionTarget = "set_tracker_active"
	SetSyncProfile   ActionTarget = "set_sync_profile"
	SetPriority      ActionTarget = "set_priority"

	NotifAction ActionType   = "notification"
	SendNotif   ActionTarget = "send"
	DeleteNotif ActionTarget = "delete"

	AutomationAction ActionType   = "automation"
	DeleteAutomation ActionTarget = "delete_automation"
)

type Action struct {
	Type    ActionType        `json:"action_type"`
	Target  ActionTarget      `json:"action_target"`
	Payload map[string]string `json:"action_payload"`
}

type ActionExecutor interface {
	Execute(ctx context.Context, action *Action) error
	Validate(ctx context.Context, action *Action) error
	GetActionType() ActionType
}

type ActionDispatcher interface {
	Dispatch(ctx context.Context, action *Action) error
}

func NewSetJoinDateFunction(trackerSlug string, joinDate time.Time) Action {
	return Action{
		Type:    TrackerAction,
		Target:  SetJoinDate,
		Payload: map[string]string{"tracker_slug": trackerSlug, "join_date": joinDate.Format(time.RFC3339)},
	}
}

func SplitPayloadList(raw string) ([]string, error) {
	items := strings.Split(raw, ",")
	if slices.Contains(items, "") {
		return nil, fmt.Errorf("empty item in list %q: %w", raw, ErrBadAction)
	}
	return items, nil
}
