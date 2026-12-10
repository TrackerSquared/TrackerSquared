package domain

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
)

type Metric string

const (
	Ratio       Metric = "ratio"
	Buffer      Metric = "buffer"
	BonusPoints Metric = "bonus_points"
	Tokens      Metric = "tokens"
	TriggerTime Metric = "trigger_time"
	Time        Metric = "time"

	EventChangeMetric Metric = "tracker_event_change"
	EventStateMetric  Metric = "tracker_event_state"
)

var ValidMetrics = map[Metric]bool{
	"ratio":        true,
	"buffer":       true,
	"bonus_points": true,
	"tokens":       true,
	"trigger_time": true,
	"time":         true,
}

type Operator string

func (o Operator) IsNumerical() bool {
	return o == Eq || o == LtEq || o == Lt || o == Gt || o == GtEq || o == NotEq
}

var ValidOperators = map[Operator]bool{
	"==":     true,
	"<=":     true,
	"<":      true,
	">":      true,
	">=":     true,
	"!=":     true,
	"AND":    true,
	"OR":     true,
	"NOT":    true,
	"TRUE":   true,
	"change": true,

	"event_started": true,
	"event_ended":   true,
	"event_active":  true,
	"has_freeleech": true,
}

const (
	Eq     Operator = "=="
	LtEq   Operator = "<="
	Lt     Operator = "<"
	Gt     Operator = ">"
	GtEq   Operator = ">="
	NotEq  Operator = "!="
	And    Operator = "AND"
	Or     Operator = "OR"
	Not    Operator = "NOT"
	True   Operator = "TRUE"
	Change Operator = "change"

	EventStarted Operator = "event_started"
	EventEnded   Operator = "event_ended"
	EventActive  Operator = "event_active"
	HasFreeleech Operator = "has_freeleech"
)

type Trigger struct {
	Operator Operator `json:"operator,omitempty"`
	Triggers Triggers `json:"triggers,omitempty"`
	Metric   Metric   `json:"metric,omitempty"`
	Amount   *string  `json:"amount,omitempty"`

	Kind TrackerEventKind `json:"kind,omitempty"`
}

func (t Trigger) Value() (driver.Value, error) {
	bytes, err := json.Marshal(t)
	if err != nil {
		return nil, err
	}
	return string(bytes), nil
}

func (t *Trigger) Scan(src any) error {
	if src == nil {
		*t = Trigger{}
		return nil
	}
	var data []byte
	switch v := src.(type) {
	case []byte:
		data = v
	case string:
		data = []byte(v)
	default:
		return fmt.Errorf("unsupported type for Triggers: %T", src)
	}

	return json.Unmarshal(data, t)
}

func (t Trigger) ToNode() (TriggerNode, error) {
	switch t.Operator {
	case EventStarted, EventEnded:
		return newEventChangeNode(t)
	case EventActive:
		return newEventActiveNode(t)
	case HasFreeleech:
		return newHasFreeleechNode(t)
	}
	if t.Kind != "" {
		return nil, fmt.Errorf("kind is only allowed on tracker event nodes: %w", ErrBadAutomation)
	}
	if t.Metric == TriggerTime || t.Metric == Time {
		return newTimeNode(t)
	}
	switch t.Operator {
	case And:
		return newAndNode(t)
	case Or:
		return newOrNode(t)
	case Not:
		return newNotNode(t)
	case True:
		return newTrueNode(t)
	case Change:
		return newChangeNode(t)
	case Eq, LtEq, Lt, Gt, GtEq, NotEq:
		return newNumericalNode(t)
	default:
		return nil, ErrBadAutomation
	}
}
