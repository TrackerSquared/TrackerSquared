package service

import (
	"context"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"log/slog"
	"strconv"
	"time"
)

type CustomMetricService struct {
	customRepo domain.CustomMetricRepository
}

func NewCustomMetricService(
	customRepo domain.CustomMetricRepository,
) *CustomMetricService {
	return &CustomMetricService{
		customRepo: customRepo,
	}
}

func (s *CustomMetricService) Upsert(ctx context.Context, trackerSlug string, key string, val any, metrics map[string]domain.MetricType) error {
	if metrics == nil {
		slog.Error("tracker has no custom metrics")
		return fmt.Errorf("tracker has no custom metrics")
	}

	metricType, isOk := metrics[key]
	if !isOk {
		slog.Error("metric does not exist in tracker definition")
		return fmt.Errorf("metric does not exist in tracker definition: %w", domain.ErrMetricNotSupported)
	}

	str, err := s.toString(val, metricType)
	if err != nil {
		slog.Warn("failed to convert metric to string", "key", key, "val", val, "error", err)
		return err
	}
	metric := domain.CustomMetric{
		TrackerSlug: trackerSlug,
		Key:         key,
		Value:       str,
		Type:        metricType,
		UpdatedAt:   time.Now().UTC(),
	}
	_, err = s.customRepo.Upsert(ctx, &metric)
	return err
}

func (s *CustomMetricService) GetTrackerMetrics(ctx context.Context, trackerSlug string) (map[string]any, error) {
	metrics, err := s.customRepo.GetByTracker(ctx, trackerSlug)
	if err != nil {
		return nil, err
	}
	metricsMap := make(map[string]any)
	for _, m := range metrics {
		if m == nil {
			continue
		}
		val, err := s.parseFromString(*m)
		if err != nil {
			slog.Warn("failed to parse from string", "key", m.Key, "value", m.Value)
			continue
		}
		metricsMap[m.Key] = val
	}
	return metricsMap, nil
}

func (s *CustomMetricService) Get(ctx context.Context) (map[string]map[string]any, error) {
	metrics, err := s.customRepo.Get(ctx)
	if err != nil {
		return nil, err
	}
	metricsMap := make(map[string]map[string]any)
	for k, metrics := range metrics {
		for _, m := range metrics {
			if m == nil {
				continue
			}
			val, err := s.parseFromString(*m)
			if err != nil {
				slog.Warn("failed to parse from string", "key", m.Key, "value", m.Value)
				continue
			}
			tMetrics, isOk := metricsMap[k]
			if !isOk {
				tMetrics = make(map[string]any)
				metricsMap[k] = tMetrics
			}
			tMetrics[m.Key] = val
		}
	}
	return metricsMap, nil
}

func (s *CustomMetricService) toString(val any, metricType domain.MetricType) (string, error) {
	switch metricType {
	case domain.IntMT:
		switch v := val.(type) {
		case int:
			return strconv.Itoa(v), nil
		case float64:
			return strconv.Itoa(int(v)), nil
		default:
			return "", fmt.Errorf("failed to parse int, type: %T: %w", val, domain.ErrNonMatchingMetric)
		}
	case domain.FloatMT:
		f, isOk := val.(float64)
		if !isOk {
			return "", fmt.Errorf("failed to parse float, type: %T: %w", val, domain.ErrNonMatchingMetric)
		}
		return strconv.FormatFloat(f, 'f', -1, 64), nil
	case domain.ByteMT:
		switch v := val.(type) {
		case units.ByteSize:
			return strconv.FormatInt(int64(v), 10), nil
		case int64:
			return strconv.FormatInt(v, 10), nil
		case float64:
			return strconv.FormatInt(int64(v), 10), nil
		default:
			return "", fmt.Errorf("failed to parse byte, type: %T: %w", val, domain.ErrNonMatchingMetric)
		}
	default:
		return "", domain.ErrMetricNotSupported
	}
}

func (s *CustomMetricService) parseFromString(m domain.CustomMetric) (any, error) {
	switch m.Type {
	case domain.IntMT:
		return strconv.Atoi(m.Value)
	case domain.FloatMT:
		return strconv.ParseFloat(m.Value, 64)
	case domain.ByteMT:
		return strconv.ParseInt(m.Value, 10, 64)
	default:
		return "", domain.ErrMetricNotSupported
	}
}
