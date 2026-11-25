package domain

type BrokerCloser interface {
	Close()
}

type DataEvent struct {
	Trackers []string `json:"trackers,omitempty"`
}

func NewDataEvent(tracker string) *DataEvent {
	return &DataEvent{Trackers: []string{tracker}}
}
