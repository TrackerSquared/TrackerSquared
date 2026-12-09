package domain

type EventType string

const (
	DataEvent         EventType = "data"
	NotificationEvent EventType = "notification"
	TrackerEventEvent EventType = "tracker_events"
)

type Event struct {
	Type         EventType     `json:"type"`
	Trackers     []string      `json:"trackers,omitempty"`
	Notification *Notification `json:"notification,omitempty"`
}

func NewDataEvent(tracker string) *Event {
	return &Event{Type: DataEvent, Trackers: []string{tracker}}
}

func NewTrackerEventEvent(tracker string) *Event {
	return &Event{Type: TrackerEventEvent, Trackers: []string{tracker}}
}

func NewNotificationEvent(notification *Notification) *Event {
	return &Event{Type: NotificationEvent, Notification: notification}
}
