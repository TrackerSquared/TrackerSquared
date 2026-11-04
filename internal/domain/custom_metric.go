package domain

import (
	"context"
	"time"
)

type MetricType string

const (
	IntMT   MetricType = "int"
	FloatMT MetricType = "float"
	ByteMT  MetricType = "bytes"
)

type CustomMetric struct {
	TrackerID int64
	Key       string
	Value     string
	Type      MetricType
	UpdatedAt time.Time
}

type CustomMetricRepository interface {
	GetByKey(ctx context.Context, key string, trackerID int64) (*CustomMetric, error)
	GetByTracker(ctx context.Context, trackerID int64) ([]*CustomMetric, error)
	Get(ctx context.Context) (map[int64][]*CustomMetric, error)
	Upsert(ctx context.Context, metric *CustomMetric) (*CustomMetric, error)
	Delete(ctx context.Context, trackerID int64, key string) error
}
