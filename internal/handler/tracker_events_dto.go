package handler

import (
	"fmt"
	"net/url"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type TrackerEventRequest struct {
	Kind     domain.TrackerEventKind `json:"kind"`
	StartsAt time.Time               `json:"starts_at"`
	EndsAt   time.Time               `json:"ends_at"`
}

func (r *TrackerEventRequest) toTrackerEvent() *domain.TrackerEvent {
	return &domain.TrackerEvent{
		Kind:     r.Kind,
		StartsAt: r.StartsAt,
		EndsAt:   r.EndsAt,
	}
}

func parseTriggerEvents(query url.Values) (bool, error) {
	switch query.Get("trigger_events") {
	case "true":
		return true, nil
	case "false":
		return false, nil
	case "":
		return false, fmt.Errorf("trigger_events is required: %w", domain.ErrBadRequest)
	default:
		return false, fmt.Errorf("trigger_events must be true or false: %w", domain.ErrBadRequest)
	}
}
