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
	TrackerSlug string
	Key         string
	Value       string
	Type        MetricType
	UpdatedAt   time.Time
}

type CustomMetricRepository interface {
	GetByKey(ctx context.Context, key string, trackerSlug string) (*CustomMetric, error)
	GetByTracker(ctx context.Context, slug string) ([]*CustomMetric, error)
	Get(ctx context.Context) (map[string][]*CustomMetric, error)
	Upsert(ctx context.Context, metric *CustomMetric) (*CustomMetric, error)
	Delete(ctx context.Context, trackerSlug string, key string) error
}
