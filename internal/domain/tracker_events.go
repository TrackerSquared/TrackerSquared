package domain

import (
	"context"
	"fmt"
	"time"
)

type TrackerEventKind string

const (
	FreeleechEvent         TrackerEventKind = "freeleech"
	PersonalFreeleechEvent TrackerEventKind = "personal_freeleech"
	AnyEventKind           TrackerEventKind = "any"
)

func (k TrackerEventKind) Validate() bool {
	return k == FreeleechEvent || k == PersonalFreeleechEvent
}

type TrackerEventState string

const (
	ScheduledEventState TrackerEventState = "scheduled"
	ActiveEventState    TrackerEventState = "active"
	EndedEventState     TrackerEventState = "ended"
)

func (s TrackerEventState) Validate() bool {
	return s == ScheduledEventState || s == ActiveEventState || s == EndedEventState
}

type TrackerEvent struct {
	ID          int64             `json:"id"`
	TrackerSlug string            `json:"tracker_slug"`
	Kind        TrackerEventKind  `json:"kind"`
	State       TrackerEventState `json:"state"`
	StartsAt    time.Time         `json:"starts_at"`
	EndsAt      time.Time         `json:"ends_at"`
	CreatedAt   time.Time         `json:"created_at"`
	UpdatedAt   time.Time         `json:"updated_at"`
}

func (e *TrackerEvent) Validate() error {
	if e.TrackerSlug == "" {
		return fmt.Errorf("tracker slug must not be blank: %w", ErrBadRequest)
	}
	if !e.Kind.Validate() {
		return fmt.Errorf("unknown event kind %q: %w", e.Kind, ErrBadRequest)
	}
	if !e.State.Validate() {
		return fmt.Errorf("unknown event state %q: %w", e.State, ErrBadRequest)
	}
	if e.StartsAt.IsZero() || e.EndsAt.IsZero() {
		return fmt.Errorf("starts_at and ends_at are required: %w", ErrBadRequest)
	}
	if e.StartsAt.Nanosecond() != 0 || e.EndsAt.Nanosecond() != 0 {
		return fmt.Errorf("starts_at and ends_at must be whole seconds: %w", ErrBadRequest)
	}
	if !e.EndsAt.After(e.StartsAt) {
		return fmt.Errorf("ends_at must be after starts_at: %w", ErrBadRequest)
	}
	return nil
}

type TrackerEventObservationState string

const (
	NoneObserved   TrackerEventObservationState = "none"
	ActiveObserved TrackerEventObservationState = "active"
)

type TrackerEventObservation struct {
	State  TrackerEventObservationState `json:"state"`
	EndsAt *time.Time                   `json:"ends_at"`
}

func (o *TrackerEventObservation) Validate(polledAt time.Time) error {
	switch o.State {
	case NoneObserved:
		if o.EndsAt != nil {
			return fmt.Errorf("ends_at must not be set when state is %q: %w", o.State, ErrBadRequest)
		}
	case ActiveObserved:
		if o.EndsAt == nil || o.EndsAt.IsZero() {
			return fmt.Errorf("ends_at is required when state is %q: %w", o.State, ErrBadRequest)
		}
		if o.EndsAt.Nanosecond() != 0 {
			return fmt.Errorf("ends_at must be whole seconds: %w", ErrBadRequest)
		}
		if !o.EndsAt.After(polledAt) {
			return fmt.Errorf("ends_at must be after polled_at: %w", ErrBadRequest)
		}
	default:
		return fmt.Errorf("unknown observation state %q: %w", o.State, ErrBadRequest)
	}
	return nil
}

func (e *TrackerEvent) StateAt(now time.Time) TrackerEventState {
	if !now.Before(e.EndsAt) {
		return EndedEventState
	}
	if !now.Before(e.StartsAt) {
		return ActiveEventState
	}
	return ScheduledEventState
}

type TrackerEventsRepository interface {
	Get(ctx context.Context, id int64) (*TrackerEvent, error)
	List(ctx context.Context, from *time.Time, to *time.Time) ([]*TrackerEvent, error)
	ListByTracker(ctx context.Context, trackerSlug string, from *time.Time, to *time.Time) ([]*TrackerEvent, error)
	ListByState(ctx context.Context, state TrackerEventState) ([]*TrackerEvent, error)
	ListMergeable(ctx context.Context, trackerSlug string, kind TrackerEventKind, from time.Time, to time.Time) ([]*TrackerEvent, error)
	GetActive(ctx context.Context, trackerSlug string, kind TrackerEventKind) (*TrackerEvent, error)
	GetLatestEnded(ctx context.Context, trackerSlug string, kind TrackerEventKind) (*TrackerEvent, error)
	ListDueToStart(ctx context.Context, now time.Time) ([]*TrackerEvent, error)
	ListDueToEnd(ctx context.Context, now time.Time) ([]*TrackerEvent, error)
	Create(ctx context.Context, event *TrackerEvent) error
	Update(ctx context.Context, event *TrackerEvent) error
	UpdateState(ctx context.Context, id int64, from TrackerEventState, to TrackerEventState) (bool, error)
	Delete(ctx context.Context, id int64) error
}
