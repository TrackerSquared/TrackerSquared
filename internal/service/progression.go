package service

import (
	"context"
	"errors"
	"fmt"
	"log/slog"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type ProgressionService struct {
	trackers      *TrackerService
	dataRepo      domain.DataPointRepository
	customService *CustomMetricService
}

func NewProgressionService(
	trackers *TrackerService,
	dataRepo domain.DataPointRepository,
	customService *CustomMetricService,
) *ProgressionService {
	return &ProgressionService{
		trackers:      trackers,
		dataRepo:      dataRepo,
		customService: customService,
	}
}

func (s *ProgressionService) GetTrackerProgression(ctx context.Context, tracker *domain.Tracker) ([]domain.GroupProgression, error) {
	latestDataPoint, err := s.dataRepo.GetBackfilledDataPoint(ctx, tracker.Slug, domain.DataPointFilter{Order: "DESC"})
	if err != nil && !errors.Is(err, domain.ErrNotFound) {
		return nil, err
	}
	customMetrics, err := s.customService.GetTrackerMetrics(ctx, tracker.Slug)
	if err != nil {
		return nil, err
	}

	progression := []domain.GroupProgression{}
	groups := tracker.Definition.UserGroups
	reqEvaluator := NewRequirementEvaluator(tracker, latestDataPoint, customMetrics)
	for _, group := range groups {
		progress, err := reqEvaluator.EvaluateRequirement(group.Requirements)
		if err != nil {
			return nil, err
		}
		progression = append(progression, domain.GroupProgression{
			UserGroup:   group,
			Progression: progress,
		})
	}
	return progression, nil
}

func (s *ProgressionService) GetRequirementProgression(ctx context.Context, tracker *domain.Tracker, req domain.Requirements) (domain.Progression, error) {
	latestDataPoint, err := s.dataRepo.GetBackfilledDataPoint(ctx, tracker.Slug, domain.DataPointFilter{Order: "DESC"})
	if err != nil && !errors.Is(err, domain.ErrNotFound) {
		return domain.Progression{}, err
	}
	customMetrics, err := s.customService.GetTrackerMetrics(ctx, tracker.Slug)
	if err != nil {
		return domain.Progression{}, err
	}

	reqEvaluator := NewRequirementEvaluator(tracker, latestDataPoint, customMetrics)
	progress, err := reqEvaluator.EvaluateRequirement(req)
	if err != nil {
		return domain.Progression{}, err
	}
	return progress, nil
}

func (s *ProgressionService) GetSnapshots(ctx context.Context) (map[string]domain.Snapshot, error) {
	trackers, err := s.trackers.ListTrackers(ctx)
	if err != nil {
		return nil, err
	}

	snapshots := make(map[string]domain.Snapshot, len(trackers))
	for _, t := range trackers {
		if !t.IsActive {
			continue
		}
		latestDataPoint, err := s.dataRepo.GetBackfilledDataPoint(ctx, t.Slug, domain.DataPointFilter{Order: "DESC"})
		if err != nil && !errors.Is(err, domain.ErrNotFound) {
			slog.Debug("failed to get tracker datapoint", "tracker", t.Name)
			return nil, fmt.Errorf("failed to get backfiled datapoint %s: %w", t.Name, err)
		}
		customMetrics, err := s.customService.GetTrackerMetrics(ctx, t.Slug)
		if err != nil {
			slog.Debug("failed to get tracker custom metrics", "tracker", t.Name)
			return nil, fmt.Errorf("failed to get tracker custom metrics %s: %w", t.Name, err)
		}
		snapshots[t.Definition.Name] = domain.Snapshot{
			Tracker:       t,
			DataPoint:     latestDataPoint,
			CustomMetrics: customMetrics,
		}
	}

	return snapshots, nil
}
