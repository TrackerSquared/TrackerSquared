package domain

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"time"

	"gopkg.in/yaml.v3"
)

type MetricType string

const (
	IntMT   MetricType = "int"
	FloatMT MetricType = "float"
	ByteMT  MetricType = "bytes"
)

type CustomMetricDef struct {
	Type MetricType `json:"type" yaml:"type"`
	Name string     `json:"name,omitempty" yaml:"name,omitempty"`
	Icon string     `json:"icon,omitempty" yaml:"icon,omitempty"`
}

func (c *CustomMetricDef) UnmarshalYAML(value *yaml.Node) error {
	switch value.Kind {
	case yaml.ScalarNode:
		var metricType MetricType
		if err := value.Decode(&metricType); err != nil {
			return err
		}
		*c = CustomMetricDef{Type: metricType}
		return nil
	case yaml.MappingNode:
		for i := 0; i < len(value.Content); i += 2 {
			if key := value.Content[i].Value; key != "type" && key != "name" && key != "icon" {
				return fmt.Errorf("line %d: field %s not found in custom metric", value.Content[i].Line, key)
			}
		}
		type plain CustomMetricDef
		var p plain
		if err := value.Decode(&p); err != nil {
			return err
		}
		*c = CustomMetricDef(p)
		return nil
	default:
		return fmt.Errorf("cannot unmarshal YAML node kind %v into CustomMetricDef", value.Kind)
	}
}

func (c *CustomMetricDef) UnmarshalJSON(data []byte) error {
	var metricType MetricType
	if err := json.Unmarshal(data, &metricType); err == nil {
		*c = CustomMetricDef{Type: metricType}
		return nil
	}
	type plain CustomMetricDef
	var p plain
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&p); err != nil {
		return fmt.Errorf("cannot unmarshal JSON %s into CustomMetricDef: %w", string(data), err)
	}
	*c = CustomMetricDef(p)
	return nil
}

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
