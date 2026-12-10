package domain

import (
	"fmt"
	"strconv"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

type Env interface {
	Metric(Metric) (any, error)
	GetEnv(time.Time) (Env, error)
	TrackerEvents() (TrackerEventSnapshot, error)
}

func NewEnv(data DataPoint, bufferRatio float64, t time.Time, getData func(time.Time) (DataPoint, error)) Env {
	return &dataPointEnv{
		data:        data,
		bufferRatio: bufferRatio,
		time:        t,
		getData:     getData,
	}
}

func NewEmptyEnv() Env {
	return &dataPointEnv{
		data:        DataPoint{},
		bufferRatio: 1.0,
		time:        time.Time{},
		getData:     func(t time.Time) (DataPoint, error) { return DataPoint{}, ErrNotFound },
	}
}

type dataPointEnv struct {
	data        DataPoint
	bufferRatio float64
	time        time.Time
	getData     func(time.Time) (DataPoint, error)
}

func (e *dataPointEnv) GetEnv(t time.Time) (Env, error) {
	data, err := e.getData(t)
	if err != nil {
		return nil, err
	}
	return &dataPointEnv{
		data:        data,
		bufferRatio: e.bufferRatio,
		time:        e.time,
		getData:     e.getData,
	}, nil
}

func (e *dataPointEnv) TrackerEvents() (TrackerEventSnapshot, error) {
	return TrackerEventSnapshot{}, ErrMissingAutomationData
}

func (e *dataPointEnv) Metric(m Metric) (any, error) {
	switch m {
	case Ratio:
		if e.data.Upload == nil || e.data.Download == nil {
			return nil, ErrMissingAutomationData
		}
		if *e.data.Download == 0 {
			return 0, nil
		}
		return float64(*e.data.Upload) / float64(*e.data.Download), nil
	case Buffer:
		buffer := e.data.Buffer(e.bufferRatio)
		if buffer == nil {
			return false, ErrMissingAutomationData
		}

		return *buffer, nil
	case BonusPoints:
		if e.data.BonusPoints == nil {
			return false, ErrMissingAutomationData
		}
		return *e.data.BonusPoints, nil
	case Tokens:
		if e.data.Tokens == nil {
			return false, ErrMissingAutomationData
		}
		return *e.data.Tokens, nil
	case TriggerTime:
		if e.time.IsZero() {
			return false, ErrMissingAutomationData
		}
		return e.time, nil
	case Time:
		return e.data.Timestamp, nil
	default:
		return false, ErrMetricNotSupported
	}
}

type TrackerEventChange struct {
	Event TrackerEvent
	From  TrackerEventState
}

type TrackerEventSnapshot struct {
	Change           *TrackerEventChange
	Active           []TrackerEvent
	HasFreeleechPerk bool
}

type trackerEventEnv struct {
	Env
	events TrackerEventSnapshot
}

func WithTrackerEvents(base Env, events TrackerEventSnapshot) Env {
	return &trackerEventEnv{
		Env:    base,
		events: events,
	}
}

func (e *trackerEventEnv) GetEnv(t time.Time) (Env, error) {
	base, err := e.Env.GetEnv(t)
	if err != nil {
		return nil, err
	}
	return WithTrackerEvents(base, e.events), nil
}

func (e *trackerEventEnv) TrackerEvents() (TrackerEventSnapshot, error) {
	return e.events, nil
}

type changeEnv struct {
	newData Env
	oldData Env
}

func newChangeEnv(e Env, t time.Duration) (*changeEnv, error) {
	dpT, err := e.Metric(Time)
	if err != nil {
		return nil, err
	}
	oldDpTime := dpT.(time.Time)
	oldEnv, err := e.GetEnv(oldDpTime.Add(-t))
	if err != nil {
		return nil, err
	}
	return &changeEnv{
		newData: e,
		oldData: oldEnv,
	}, nil
}

func (e *changeEnv) GetEnv(t time.Time) (Env, error) {
	return e.newData.GetEnv(t)
}

func (e *changeEnv) TrackerEvents() (TrackerEventSnapshot, error) {
	return e.newData.TrackerEvents()
}

func (e *changeEnv) Metric(m Metric) (any, error) {
	val1, err := e.newData.Metric(m)
	if err != nil {
		return nil, err
	}
	v2, err := e.oldData.Metric(m)
	if err != nil {
		return nil, err
	}
	switch newV := val1.(type) {
	case int64:
		return diff(newV, v2)
	case int:
		return diff(newV, v2)
	case float64:
		return diff(newV, v2)
	case time.Time:
		return val1, nil
	default:
		return nil, ErrMetricNotSupported
	}
}

func diff[T Number](newVal T, oldVal any) (any, error) {
	old, isOk := oldVal.(T)
	if !isOk {
		return nil, ErrIncorrectAutomationType
	}
	return newVal - old, nil
}

type TriggerNode interface {
	ToTrigger() Trigger
	IncludesMetric(Metric) (bool, any)
	Check(env Env) (bool, error)
}

type andNode struct {
	childNodes []TriggerNode
}

func newAndNode(trigger Trigger) (TriggerNode, error) {
	if trigger.Operator != And {
		return nil, ErrBadAutomation
	}
	if trigger.Metric != "" {
		return nil, ErrBadAutomation
	}
	node := &andNode{make([]TriggerNode, len(trigger.Triggers))}
	for i, trigger := range trigger.Triggers {
		n, err := trigger.ToNode()
		if err != nil {
			return nil, err
		}
		node.childNodes[i] = n
	}
	return node, nil
}

func (n *andNode) ToTrigger() Trigger {
	childTriggers := make([]Trigger, len(n.childNodes))
	for i, child := range n.childNodes {
		childTriggers[i] = child.ToTrigger()
	}
	return Trigger{
		Operator: And,
		Triggers: childTriggers,
	}
}

func (n *andNode) IncludesMetric(m Metric) (bool, any) {
	for _, c := range n.childNodes {
		if includes, v := c.IncludesMetric(m); includes {
			return true, v
		}
	}
	return false, nil
}

func (n *andNode) Check(env Env) (bool, error) {
	for _, c := range n.childNodes {
		val, err := c.Check(env)
		if err != nil {
			return false, err
		}
		if !val {
			return false, nil
		}
	}
	return true, nil
}

type orNode struct {
	childNodes []TriggerNode
}

func newOrNode(trigger Trigger) (TriggerNode, error) {
	if trigger.Operator != Or {
		return nil, ErrBadAutomation
	}
	node := &orNode{make([]TriggerNode, len(trigger.Triggers))}
	for i, trigger := range trigger.Triggers {
		n, err := trigger.ToNode()
		if err != nil {
			return nil, err
		}
		node.childNodes[i] = n
	}
	return node, nil
}

func (n *orNode) ToTrigger() Trigger {
	childTriggers := make([]Trigger, len(n.childNodes))
	for i, child := range n.childNodes {
		childTriggers[i] = child.ToTrigger()
	}
	return Trigger{
		Operator: Or,
		Triggers: childTriggers,
	}
}

func (n *orNode) IncludesMetric(m Metric) (bool, any) {
	for _, c := range n.childNodes {
		if includes, v := c.IncludesMetric(m); includes {
			return true, v
		}
	}
	return false, nil
}

func (n *orNode) Check(env Env) (bool, error) {
	if len(n.childNodes) == 0 {
		return true, nil
	}
	for _, c := range n.childNodes {
		val, _ := c.Check(env)
		if val {
			return true, nil
		}
	}
	return false, nil
}

type notNode struct {
	childNode TriggerNode
}

func newNotNode(trigger Trigger) (TriggerNode, error) {
	if trigger.Operator != Not {
		return nil, ErrBadAutomation
	}
	if len(trigger.Triggers) != 1 {
		return nil, ErrBadAutomation
	}
	childNode, err := trigger.Triggers[0].ToNode()
	if err != nil {
		return nil, err
	}
	if includes, _ := childNode.IncludesMetric(EventChangeMetric); includes {
		return nil, fmt.Errorf("not node cannot include a tracker event start or end: %w", ErrBadAutomation)
	}
	return &notNode{childNode}, nil
}

func (n *notNode) ToTrigger() Trigger {
	return Trigger{
		Operator: Not,
		Triggers: []Trigger{n.childNode.ToTrigger()},
	}
}

func (n *notNode) IncludesMetric(m Metric) (bool, any) {
	return n.childNode.IncludesMetric(m)
}

func (n *notNode) Check(env Env) (bool, error) {
	val, err := n.childNode.Check(env)
	if err != nil {
		return false, err
	}
	return !val, nil
}

type trueNode struct{}

func newTrueNode(trigger Trigger) (TriggerNode, error) {
	if trigger.Operator != True {
		return nil, ErrBadAutomation
	}
	if len(trigger.Triggers) != 0 {
		return nil, ErrBadAutomation
	}
	return &trueNode{}, nil
}

func (n *trueNode) ToTrigger() Trigger {
	return Trigger{
		Operator: True,
	}
}

func (n *trueNode) IncludesMetric(m Metric) (bool, any) {
	return false, nil
}

func (n *trueNode) Check(env Env) (bool, error) {
	return true, nil
}

type changeNode struct {
	childNode   TriggerNode
	duration    time.Duration
	durationStr string
}

func newChangeNode(trigger Trigger) (TriggerNode, error) {
	if trigger.Operator != Change {
		return nil, fmt.Errorf("operator is not a change node: %w", ErrBadAutomation)
	}
	if len(trigger.Triggers) != 1 {
		return nil, fmt.Errorf("change node must have 1 child node: %w", ErrBadAutomation)
	}
	if trigger.Amount == nil {
		return nil, fmt.Errorf("missing amount field on change node: %w", ErrMissingAutomationData)
	}
	d, err := units.ParseDuration(*trigger.Amount)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", err, ErrBadAutomation)
	}
	childNode, err := trigger.Triggers[0].ToNode()
	if err != nil {
		return nil, err
	}
	if includes, _ := childNode.IncludesMetric(TriggerTime); includes {
		return nil, fmt.Errorf("change node cannot include trigger time: %w", ErrBadAutomation)
	}
	if includes, _ := childNode.IncludesMetric(EventChangeMetric); includes {
		return nil, fmt.Errorf("change node cannot include a tracker event start or end: %w", ErrBadAutomation)
	}
	if includes, _ := childNode.IncludesMetric(EventStateMetric); includes {
		return nil, fmt.Errorf("change node cannot include a tracker event condition: %w", ErrBadAutomation)
	}
	return &changeNode{
		childNode:   childNode,
		duration:    d,
		durationStr: *trigger.Amount,
	}, nil
}

func (n *changeNode) ToTrigger() Trigger {
	return Trigger{
		Operator: Change,
		Amount:   new(n.durationStr),
		Triggers: []Trigger{n.childNode.ToTrigger()},
	}
}

func (n *changeNode) IncludesMetric(m Metric) (bool, any) {
	return n.childNode.IncludesMetric(m)
}

func (n *changeNode) Check(env Env) (bool, error) {
	changeEnv, err := newChangeEnv(env, n.duration)
	if err != nil {
		return false, err
	}
	return n.childNode.Check(changeEnv)
}

type numericalNode struct {
	metric   Metric
	operator Operator
	check    float64
}

func newNumericalNode(trigger Trigger) (TriggerNode, error) {
	if !trigger.Operator.IsNumerical() {
		return nil, ErrBadAutomation
	}
	if len(trigger.Triggers) != 0 {
		return nil, ErrBadAutomation
	}
	if trigger.Amount == nil {
		return nil, ErrMissingAutomationData
	}
	if _, isOk := ValidMetrics[trigger.Metric]; !isOk {
		return nil, ErrMissingAutomationData
	}
	amount := *trigger.Amount
	v, err := strconv.ParseFloat(amount, 64)
	if err != nil {
		return nil, ErrIncorrectAutomationType
	}
	return &numericalNode{
		metric:   trigger.Metric,
		operator: trigger.Operator,
		check:    v,
	}, nil
}

func (n *numericalNode) ToTrigger() Trigger {
	return Trigger{
		Operator: n.operator,
		Metric:   n.metric,
		Amount:   new(strconv.FormatFloat(n.check, 'f', -1, 64)),
	}
}

func (n *numericalNode) IncludesMetric(m Metric) (bool, any) {
	return n.metric == m, nil
}

func (n *numericalNode) Check(env Env) (bool, error) {
	anyVal, err := env.Metric(n.metric)
	if err != nil {
		return false, err
	}
	val, isOk := toFloat64(anyVal)
	if !isOk {
		return false, fmt.Errorf("type of metric %T: %w", anyVal, ErrNonMatchingMetric)
	}

	return n.evaluate(val, n.operator)
}

func toFloat64(v any) (float64, bool) {
	switch n := v.(type) {
	case float64:
		return n, true
	case float32:
		return float64(n), true
	case int:
		return float64(n), true
	case int64:
		return float64(n), true
	case int32:
		return float64(n), true
	default:
		return 0, false
	}
}

func (n *numericalNode) evaluate(v1 float64, op Operator) (bool, error) {
	switch op {
	case Eq:
		return n.check == v1, nil
	case LtEq:
		return v1 <= n.check, nil
	case Lt:
		return v1 < n.check, nil
	case Gt:
		return v1 > n.check, nil
	case GtEq:
		return v1 >= n.check, nil
	case NotEq:
		return n.check != v1, nil
	default:
		return false, ErrUnexpectedOperator
	}
}

type timeNode struct {
	metric   Metric
	operator Operator
	check    time.Time
}

func newTimeNode(trigger Trigger) (TriggerNode, error) {
	if trigger.Metric != TriggerTime {
		return nil, fmt.Errorf("metric does not match trigger time: %w", ErrBadAutomation)
	}
	if !trigger.Operator.IsNumerical() {
		return nil, fmt.Errorf("invalid operator for time node: %w", ErrBadAutomation)
	}
	if len(trigger.Triggers) != 0 {
		return nil, fmt.Errorf("time node must have no child triggers: %w", ErrBadAutomation)
	}
	if trigger.Amount == nil {
		return nil, fmt.Errorf("time node missing amount: %w", ErrBadAutomation)
	}
	amount := *trigger.Amount
	v, err := time.Parse(time.RFC3339, amount)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrIncorrectAutomationType, err)
	}
	return &timeNode{
		metric:   trigger.Metric,
		operator: trigger.Operator,
		check:    v,
	}, nil
}

func (n *timeNode) ToTrigger() Trigger {
	return Trigger{
		Operator: n.operator,
		Metric:   n.metric,
		Amount:   new(n.check.Format(time.RFC3339)),
	}
}

func (n *timeNode) IncludesMetric(m Metric) (bool, any) {
	return n.metric == m, n.check
}

func (n *timeNode) Check(env Env) (bool, error) {
	anyVal, err := env.Metric(n.metric)
	if err != nil {
		return false, err
	}
	val, isOk := anyVal.(time.Time)
	if !isOk {
		return false, ErrNonMatchingMetric
	}

	return n.evaluateTime(val, n.operator)
}

func (n *timeNode) evaluateTime(v2 time.Time, op Operator) (bool, error) {
	switch op {
	case Eq:
		return v2.Equal(n.check), nil
	case NotEq:
		return !v2.Equal(n.check), nil
	case LtEq:
		return v2.Before(n.check) || v2.Equal(n.check), nil
	case Lt:
		return v2.Before(n.check), nil
	case Gt:
		return v2.After(n.check), nil
	case GtEq:
		return v2.After(n.check) || v2.Equal(n.check), nil
	default:
		return false, ErrUnexpectedOperator
	}
}

type eventChangeNode struct {
	operator Operator
	kind     TrackerEventKind
}

func newEventChangeNode(trigger Trigger) (TriggerNode, error) {
	if trigger.Operator != EventStarted && trigger.Operator != EventEnded {
		return nil, fmt.Errorf("operator is not a tracker event start or end: %w", ErrBadAutomation)
	}
	if trigger.Metric != "" || trigger.Amount != nil || len(trigger.Triggers) != 0 {
		return nil, fmt.Errorf("%s node only takes a kind: %w", trigger.Operator, ErrBadAutomation)
	}
	if trigger.Kind != AnyEventKind && !trigger.Kind.Validate() {
		return nil, fmt.Errorf("unknown event kind %q: %w", trigger.Kind, ErrBadAutomation)
	}
	return &eventChangeNode{
		operator: trigger.Operator,
		kind:     trigger.Kind,
	}, nil
}

func (n *eventChangeNode) ToTrigger() Trigger {
	return Trigger{
		Operator: n.operator,
		Kind:     n.kind,
	}
}

func (n *eventChangeNode) IncludesMetric(m Metric) (bool, any) {
	return m == EventChangeMetric, n.kind
}

func (n *eventChangeNode) Check(env Env) (bool, error) {
	events, err := env.TrackerEvents()
	if err != nil || events.Change == nil {
		return false, nil
	}
	change := events.Change
	if (n.kind != AnyEventKind && change.Event.Kind != n.kind) || change.From == change.Event.State {
		return false, nil
	}
	if n.operator == EventStarted {
		return change.Event.State == ActiveEventState, nil
	}
	return change.Event.State == EndedEventState, nil
}

type eventActiveNode struct {
	kind TrackerEventKind
}

func newEventActiveNode(trigger Trigger) (TriggerNode, error) {
	if trigger.Operator != EventActive {
		return nil, fmt.Errorf("operator is not a tracker event active node: %w", ErrBadAutomation)
	}
	if trigger.Metric != "" || trigger.Amount != nil || len(trigger.Triggers) != 0 {
		return nil, fmt.Errorf("%s node only takes a kind: %w", trigger.Operator, ErrBadAutomation)
	}
	if trigger.Kind != AnyEventKind && !trigger.Kind.Validate() {
		return nil, fmt.Errorf("unknown event kind %q: %w", trigger.Kind, ErrBadAutomation)
	}
	return &eventActiveNode{kind: trigger.Kind}, nil
}

func (n *eventActiveNode) ToTrigger() Trigger {
	return Trigger{
		Operator: EventActive,
		Kind:     n.kind,
	}
}

func (n *eventActiveNode) IncludesMetric(m Metric) (bool, any) {
	return m == EventStateMetric, n.kind
}

func (n *eventActiveNode) Check(env Env) (bool, error) {
	events, err := env.TrackerEvents()
	if err != nil {
		return false, err
	}
	for _, e := range events.Active {
		if (n.kind == AnyEventKind || e.Kind == n.kind) && e.State == ActiveEventState {
			return true, nil
		}
	}
	return false, nil
}

type hasFreeleechNode struct{}

func newHasFreeleechNode(trigger Trigger) (TriggerNode, error) {
	if trigger.Operator != HasFreeleech {
		return nil, fmt.Errorf("operator is not a has freeleech node: %w", ErrBadAutomation)
	}
	if trigger.Metric != "" || trigger.Amount != nil || trigger.Kind != "" || len(trigger.Triggers) != 0 {
		return nil, fmt.Errorf("%s node takes no fields: %w", trigger.Operator, ErrBadAutomation)
	}
	return &hasFreeleechNode{}, nil
}

func (n *hasFreeleechNode) ToTrigger() Trigger {
	return Trigger{
		Operator: HasFreeleech,
	}
}

func (n *hasFreeleechNode) IncludesMetric(m Metric) (bool, any) {
	return m == EventStateMetric, nil
}

func (n *hasFreeleechNode) Check(env Env) (bool, error) {
	events, err := env.TrackerEvents()
	if err != nil {
		return false, err
	}
	if events.HasFreeleechPerk {
		return true, nil
	}
	for _, e := range events.Active {
		if (e.Kind == FreeleechEvent || e.Kind == PersonalFreeleechEvent) && e.State == ActiveEventState {
			return true, nil
		}
	}
	return false, nil
}
