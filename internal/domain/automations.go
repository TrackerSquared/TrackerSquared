package domain

import (
	"context"
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"
)

type Triggers []Trigger
type Actions []Action

func (a Actions) Value() (driver.Value, error) {
	if a == nil {
		return "[]", nil
	}
	bytes, err := json.Marshal(a)
	if err != nil {
		return nil, err
	}
	return string(bytes), nil
}

func (a *Actions) Scan(src any) error {
	if src == nil {
		*a = Actions{}
		return nil
	}
	var data []byte
	switch v := src.(type) {
	case []byte:
		data = v
	case string:
		data = []byte(v)
	default:
		return fmt.Errorf("unsupported type for Actions: %T", src)
	}

	return json.Unmarshal(data, a)
}

type AutomationRepository interface {
	GetByTrackerID(ctx context.Context, trackerID int64) ([]*Automation, error)
	GetByAutomationID(ctx context.Context, automationID int64) (*Automation, error)
	Get(ctx context.Context) ([]*Automation, error)
	Create(ctx context.Context, automation *Automation) error
	Update(ctx context.Context, automation *Automation) error
	Delete(ctx context.Context, automationID int64) error
	LinkTrackerToAutomation(ctx context.Context, automationID int64, trackerIDs []int64) error
	UpdateTrackerLastTriggered(ctx context.Context, automationID int64, trackerID int64, lastTriggered time.Time) error
	UnlinkTrackerAndAutomation(ctx context.Context, automationID int64, trackerID int64) error
	UpdateAutomationLinks(ctx context.Context, automationID int64, trackerIDs []int64) error
}

type TrackerAutomations struct {
	TrackerID     int64     `json:"tracker_id"`
	AutomationID  int64     `json:"automation_id"`
	LastTriggered time.Time `json:"last_triggered"`
}

type Automation struct {
	ID              int64  `json:"id"`
	Name            string `json:"name"`
	IsEnabled       bool   `json:"is_enabled"`
	CooldownSeconds int    `json:"cooldown_seconds"`

	Trigger TriggerNode `json:"trigger"`
	Actions Actions     `json:"actions"`

	Trackers []TrackerAutomations `json:"trackers"`
}

func (a Automation) FindTrackerLastTriggered(trackerID int64) (*time.Time, error) {
	for _, t := range a.Trackers {
		if t.TrackerID == trackerID {
			return &t.LastTriggered, nil
		}
	}
	return nil, ErrNotFound
}

func (a *Automation) MarshalJSON() ([]byte, error) {
	return json.Marshal(&struct {
		ID              int64  `json:"id"`
		Name            string `json:"name"`
		IsEnabled       bool   `json:"is_enabled"`
		CooldownSeconds int    `json:"cooldown_seconds"`

		Trigger Trigger `json:"trigger"`
		Actions Actions `json:"actions"`

		Trackers []TrackerAutomations `json:"trackers"`
	}{
		ID:              a.ID,
		Name:            a.Name,
		IsEnabled:       a.IsEnabled,
		CooldownSeconds: a.CooldownSeconds,

		Trigger: a.Trigger.ToTrigger(),
		Actions: a.Actions,

		Trackers: a.Trackers,
	})
}

func (a *Automation) UnmarshalJSON(data []byte) error {
	var auto struct {
		ID              int64  `json:"id"`
		Name            string `json:"name"`
		IsEnabled       bool   `json:"is_enabled"`
		CooldownSeconds int    `json:"cooldown_seconds"`

		Trigger Trigger `json:"trigger"`
		Actions Actions `json:"actions"`

		Trackers []TrackerAutomations `json:"trackers"`
	}
	if err := json.Unmarshal(data, &auto); err != nil {
		return err
	}

	t, err := auto.Trigger.ToNode()
	if err != nil {
		return err
	}

	*a = Automation{
		ID: auto.ID,
		Name: auto.Name,
		IsEnabled: auto.IsEnabled,
		CooldownSeconds: auto.CooldownSeconds,

		Trigger: t,
		Actions: auto.Actions,

		Trackers: auto.Trackers,
	}
	return nil
}
