package service

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type DataPointService struct {
	dataPointRepo       domain.DataPointRepository
	trackers            *TrackerService
	evaluator           *EvaluatorService
	customMetricService *CustomMetricService
	settings            *SettingService
	sourcesService      *SourcesService
	transactor          domain.Transactor
	targetService       *TargetService
}

func NewDataPointService(
	repo domain.DataPointRepository,
	trackers *TrackerService,
	evaluator *EvaluatorService,
	customMetricService *CustomMetricService,
	settings *SettingService,
	sourcesService *SourcesService,
	transactor domain.Transactor,
	targetService *TargetService,
) *DataPointService {
	return &DataPointService{
		dataPointRepo:       repo,
		trackers:            trackers,
		evaluator:           evaluator,
		customMetricService: customMetricService,
		settings:            settings,
		sourcesService:      sourcesService,
		transactor:          transactor,
		targetService:       targetService,
	}
}

func (s *DataPointService) updateTrackerLatestSync(ctx context.Context, trackerSlug string) error {
	latestDP, err := s.dataPointRepo.List(ctx, domain.DataPointFilter{
		Resolution:  "raw",
		Limit:       1,
		Order:       "DESC",
		TrackerSlug: &trackerSlug,
	})
	if err != nil {
		return err
	}
	var latestSync time.Time
	if len(latestDP) > 0 {
		latestSync = latestDP[0].Timestamp
	}
	return s.trackers.UpdateLastSync(ctx, trackerSlug, latestSync)
}

func (s *DataPointService) ListTrackerDataPoints(ctx context.Context, trackerSlug string, filter domain.DataPointFilter) ([]*domain.DataPoint, error) {
	filter.TrackerSlug = &trackerSlug
	dataPoints, err := s.dataPointRepo.List(ctx, filter)
	if err != nil {
		return nil, err
	}
	return dataPoints, nil
}

func (s *DataPointService) AddDataPoint(ctx context.Context, dataPoint *domain.DataPoint) error {
	if err := s.addDataPoint(ctx, dataPoint); err != nil {
		return err
	}
	if _, err := s.targetService.CheckTrackerTargets(ctx, dataPoint.TrackerSlug); err != nil {
		return err
	}
	return nil
}

func (s *DataPointService) addDataPoint(ctx context.Context, dataPoint *domain.DataPoint) error {
	if dataPoint.Timestamp.IsZero() {
		dataPoint.Timestamp = time.Now().UTC()
	}
	err := s.dataPointRepo.Create(ctx, dataPoint)
	if err != nil {
		return err
	}
	err = s.updateTrackerLatestSync(ctx, dataPoint.TrackerSlug)
	if err != nil {
		return err
	}
	return nil
}

func (s *DataPointService) DeleteDataPointByTime(ctx context.Context, tracker *domain.Tracker, dpTime time.Time, source domain.DataSource) error {
	err := s.dataPointRepo.Delete(ctx, tracker.Slug, dpTime, source)
	if err != nil {
		return err
	}
	if !dpTime.Equal(tracker.LastSync) {
		return nil
	}

	err = s.updateTrackerLatestSync(ctx, tracker.Slug)
	if err != nil {
		return err
	}
	_, err = s.targetService.CheckTrackerTargets(ctx, tracker.Slug)
	if err != nil {
		return err
	}
	return nil
}

func (s *DataPointService) GetDataPoint(ctx context.Context, trackerSlug string, timestamp time.Time, source domain.DataSource) (*domain.DataPoint, error) {
	dp, err := s.dataPointRepo.GetByPK(ctx, trackerSlug, timestamp, source)
	if err != nil {
		return nil, err
	}
	return dp, nil
}

func (s *DataPointService) ListDataPoints(ctx context.Context, filter domain.DataPointFilter) ([]*domain.DataPoint, error) {
	dps, err := s.dataPointRepo.List(ctx, filter)
	if err != nil {
		return nil, err
	}
	return dps, nil
}

func (s *DataPointService) UpdateDataPoint(ctx context.Context, dataPoint *domain.DataPoint, trackerSlug string, timestamp time.Time, source domain.DataSource) error {
	dataPoint.TrackerSlug = trackerSlug
	dataPoint.Timestamp = timestamp
	dataPoint.DataSource = source
	err := s.dataPointRepo.Update(ctx, dataPoint)
	if err != nil {
		return err
	}
	_, err = s.targetService.CheckTrackerTargets(ctx, dataPoint.TrackerSlug)
	if err != nil {
		return err
	}
	return nil
}

func (s *DataPointService) CountDataPoints(ctx context.Context, filter domain.DataPointFilter) (int, error) {
	return s.dataPointRepo.Count(ctx, filter)
}

func (s *DataPointService) GetLatestRangeTrackerDataPoint(ctx context.Context, trackerSlug string, timeFilter domain.DataPointFilter) (*domain.DataPoint, *domain.DataPoint, error) {
	filter := domain.DataPointFilter{
		From:        timeFilter.From,
		To:          timeFilter.To,
		Resolution:  "raw",
		Limit:       1,
		Order:       "DESC",
		TrackerSlug: &trackerSlug,
	}

	current, err := s.dataPointRepo.GetBackfilledDataPoint(ctx, trackerSlug, filter)
	if err != nil {
		return nil, nil, err
	}

	if filter.From.IsZero() {
		filter.To = time.Time{}
		filter.Order = "ASC"
	} else {
		filter.To = filter.From
		filter.From = time.Time{}
	}
	previous, err := s.dataPointRepo.GetBackfilledDataPoint(ctx, trackerSlug, filter)
	if err == nil {
		return current, previous, nil
	}

	filter.From = filter.To
	filter.To = timeFilter.To
	filter.Order = "ASC"
	previous, err = s.dataPointRepo.GetBackfilledDataPoint(ctx, trackerSlug, filter)
	if err == nil {
		return current, previous, nil
	} else if errors.Is(err, domain.ErrNotFound) {
		return current, current, nil
	}
	return nil, nil, err
}

func (s *DataPointService) ListTrackerWithStats(ctx context.Context, filter domain.DataPointFilter) ([]*domain.TrackerWithStats, error) {
	trackers, err := s.trackers.ListTrackers(ctx)
	if err != nil {
		return nil, err
	}

	allSources, err := s.sourcesService.ListTrackersSources(ctx)
	if err != nil {
		return nil, err
	}

	allMetrics, err := s.customMetricService.Get(ctx)
	if err != nil {
		return nil, err
	}

	trackersWithStats := []*domain.TrackerWithStats{}
	for _, tracker := range trackers {
		sources, _ := allSources[tracker.Slug]
		customMetrics, _ := allMetrics[tracker.Slug]
		current, previous, err := s.GetLatestRangeTrackerDataPoint(ctx, tracker.Slug, filter)

		var stats *domain.TrackerStats
		if err != nil {
			if !errors.Is(err, domain.ErrNotFound) {
				return nil, err
			} else {
				stats = nil
			}
		} else {
			stats = domain.ToStats(current, previous, current.Timestamp.Sub(previous.Timestamp))
		}

		trackersWithStats = append(trackersWithStats, &domain.TrackerWithStats{
			Tracker:       tracker,
			Stats:         stats,
			CustomMetrics: customMetrics,
			Sources:       sources,
		})
	}
	return trackersWithStats, nil
}

func (s *DataPointService) ListStats(ctx context.Context, trackerSlug string, filter domain.DataPointFilter) (*domain.TrackerWithStats, error) {
	tracker, err := s.trackers.GetTracker(ctx, trackerSlug)
	if err != nil {
		return nil, err
	}
	customMetrics, err := s.customMetricService.GetTrackerMetrics(ctx, trackerSlug)
	if err != nil {
		return nil, err
	}
	sources, err := s.sourcesService.ListTrackerSources(ctx, trackerSlug)
	if err != nil {
		return nil, err
	}

	current, previous, err := s.GetLatestRangeTrackerDataPoint(ctx, trackerSlug, filter)

	var stats *domain.TrackerStats
	if err != nil {
		if !errors.Is(err, domain.ErrNotFound) {
			return nil, err
		} else {
			stats = nil
		}
	} else {
		stats = domain.ToStats(current, previous, current.Timestamp.Sub(previous.Timestamp))
	}

	return &domain.TrackerWithStats{
		Tracker:       tracker,
		Stats:         stats,
		CustomMetrics: customMetrics,
		Sources:       sources,
	}, nil
}

func (s *DataPointService) BulkClearFields(ctx context.Context, points []domain.DataPoint, fields []string) (int, error) {
	var count int
	trackerSlugs := map[string]struct{}{}
	for _, p := range points {
		trackerSlugs[p.TrackerSlug] = struct{}{}
	}

	err := s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		c, err := s.dataPointRepo.BulkClearFields(ctx, points, fields)
		if err != nil {
			return err
		}
		count = c

		for trackerSlug := range trackerSlugs {
			err := s.updateTrackerLatestSync(ctx, trackerSlug)
			if err != nil {
				slog.Warn("failed to update tracker latest sync", "tracker_slug", trackerSlug, "error", err)
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	for slug, _ := range trackerSlugs {
		_, err = s.targetService.CheckTrackerTargets(ctx, slug)
		if err != nil {
			slog.Error("failed to check tracker targets after bulk update", "error", err)
		}
	}
	return count, nil
}

func (s *DataPointService) BulkChangeSource(ctx context.Context, points []domain.DataPoint, source domain.DataSource) (int, error) {
	var count int
	err := s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		c, err := s.dataPointRepo.BulkSetSource(ctx, points, source)
		if err != nil {
			return err
		}
		count = c
		return nil
	})
	if err != nil {
		return 0, err
	}
	trackerSlugs := map[string]struct{}{}
	for _, p := range points {
		trackerSlugs[p.TrackerSlug] = struct{}{}
	}
	for slug, _ := range trackerSlugs {
		_, err = s.targetService.CheckTrackerTargets(ctx, slug)
		if err != nil {
			slog.Error("failed to check tracker targets after bulk update", "error", err)
		}
	}
	return count, nil
}

func (s *DataPointService) BulkDelete(ctx context.Context, points []domain.DataPoint) (int, error) {
	trackerSlugs := map[string]struct{}{}
	for _, p := range points {
		trackerSlugs[p.TrackerSlug] = struct{}{}
	}

	var count int
	err := s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		c, err := s.dataPointRepo.BulkDelete(ctx, points)
		if err != nil {
			return err
		}
		count = c

		for trackerSlug := range trackerSlugs {
			err := s.updateTrackerLatestSync(ctx, trackerSlug)
			if err != nil {
				slog.Warn("failed to update tracker latest sync", "tracker_slug", trackerSlug, "error", err)
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, err
	}
	for slug, _ := range trackerSlugs {
		_, err = s.targetService.CheckTrackerTargets(ctx, slug)
		if err != nil {
			slog.Error("failed to check tracker targets after bulk update", "error", err)
		}
	}
	return count, nil
}
