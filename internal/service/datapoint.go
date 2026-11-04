package service

import (
	"context"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"log/slog"
	"time"
)

type DataPointService struct {
	dataPointRepo       domain.DataPointRepository
	trackers            *TrackerService
	evaluator           *EvaluatorService
	customMetricService *CustomMetricService
	settings            *SettingService
	sourcesService      *SourcesService
	transactor          domain.Transactor
}

func NewDataPointService(
	repo domain.DataPointRepository,
	trackers *TrackerService,
	evaluator *EvaluatorService,
	customMetricService *CustomMetricService,
	settings *SettingService,
	sourcesService *SourcesService,
	transactor domain.Transactor,
) *DataPointService {
	return &DataPointService{
		dataPointRepo:       repo,
		trackers:            trackers,
		evaluator:           evaluator,
		customMetricService: customMetricService,
		settings:            settings,
		sourcesService:      sourcesService,
		transactor:          transactor,
	}
}

func (s *DataPointService) updateTrackerLatestSync(ctx context.Context, trackerID int64) error {
	latestDP, err := s.dataPointRepo.List(ctx, domain.DataPointFilter{
		Resolution: "raw",
		Limit:      1,
		Order:      "DESC",
		TrackerID:  &trackerID,
	})
	if err != nil {
		return err
	}
	var latestSync time.Time
	if len(latestDP) > 0 {
		latestSync = latestDP[0].Timestamp
	}
	slog.Debug("updating tracker latest sync", "latest_sync", latestSync.Format(time.DateTime))
	return s.trackers.UpdateLastSync(ctx, trackerID, latestSync)
}

func (s *DataPointService) ListTrackerDataPoints(ctx context.Context, trackerID int64, filter domain.DataPointFilter) ([]*domain.DataPoint, error) {
	filter.TrackerID = &trackerID
	dataPoints, err := s.dataPointRepo.List(ctx, filter)
	if err != nil {
		return nil, err
	}
	return dataPoints, nil
}

func (s *DataPointService) AddDataPoint(ctx context.Context, dataPoint *domain.DataPoint) error {
	if dataPoint.Timestamp.IsZero() {
		dataPoint.Timestamp = time.Now().UTC()
	}
	err := s.dataPointRepo.Create(ctx, dataPoint)
	if err != nil {
		return err
	}
	return s.updateTrackerLatestSync(ctx, dataPoint.TrackerID)
}

func (s *DataPointService) AddDataPointToTrackerID(ctx context.Context, dataPoint *domain.DataPoint, trackerID int64) error {
	dataPoint.TrackerID = trackerID
	if dataPoint.Timestamp.IsZero() {
		dataPoint.Timestamp = time.Now().UTC()
	}
	err := s.dataPointRepo.Create(ctx, dataPoint)
	if err != nil {
		return err
	}
	return s.updateTrackerLatestSync(ctx, dataPoint.TrackerID)
}

func (s *DataPointService) DeleteDataPointByTime(ctx context.Context, tracker *domain.Tracker, dpTime time.Time, source domain.DataSource) error {
	err := s.dataPointRepo.Delete(ctx, tracker.ID, dpTime, source)
	if err != nil {
		return err
	}
	if !dpTime.Equal(tracker.LastSync) {
		return nil
	}

	err = s.updateTrackerLatestSync(ctx, tracker.ID)
	if err != nil {
		return err
	}
	return nil
}

func (s *DataPointService) GetDataPoint(ctx context.Context, trackerID int64, timestamp time.Time, source domain.DataSource) (*domain.DataPoint, error) {
	dp, err := s.dataPointRepo.GetByPK(ctx, trackerID, timestamp, source)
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

func (s *DataPointService) UpdateDataPoint(ctx context.Context, dataPoint *domain.DataPoint, trackerID int64, timestamp time.Time, source domain.DataSource) error {
	dataPoint.TrackerID = trackerID
	dataPoint.Timestamp = timestamp
	dataPoint.DataSource = source
	err := s.dataPointRepo.Update(ctx, dataPoint)
	if err != nil {
		return err
	}
	return nil
}

func (s *DataPointService) CountDataPoints(ctx context.Context, filter domain.DataPointFilter) (int, error) {
	return s.dataPointRepo.Count(ctx, filter)
}

func (s *DataPointService) GetLatestRangeTrackerDataPoint(ctx context.Context, trackerID int64, timeFilter domain.DataPointFilter) (*domain.DataPoint, *domain.DataPoint, error) {
	filter := domain.DataPointFilter{
		From:       timeFilter.From,
		To:         timeFilter.To,
		Resolution: "raw",
		Limit:      1,
		Order:      "DESC",
		TrackerID:  &trackerID,
	}

	current, err := s.dataPointRepo.GetBackfilledDataPoint(ctx, trackerID, filter)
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
	previous, err := s.dataPointRepo.GetBackfilledDataPoint(ctx, trackerID, filter)
	if err == nil {
		return current, previous, nil
	}

	filter.From = filter.To
	filter.To = timeFilter.To
	filter.Order = "ASC"
	previous, err = s.dataPointRepo.GetBackfilledDataPoint(ctx, trackerID, filter)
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
		sources, _ := allSources[tracker.ID]
		customMetrics, _ := allMetrics[tracker.ID]
		current, previous, err := s.GetLatestRangeTrackerDataPoint(ctx, tracker.ID, filter)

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

func (s *DataPointService) ListStats(ctx context.Context, trackerID int64, filter domain.DataPointFilter) (*domain.TrackerWithStats, error) {
	tracker, err := s.trackers.GetTrackerByID(ctx, trackerID)
	if err != nil {
		return nil, err
	}
	customMetrics, err := s.customMetricService.GetTrackerMetrics(ctx, trackerID)
	if err != nil {
		return nil, err
	}
	sources, err := s.sourcesService.ListTrackerSources(ctx, trackerID)
	if err != nil {
		return nil, err
	}

	current, previous, err := s.GetLatestRangeTrackerDataPoint(ctx, trackerID, filter)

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
	err := s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		c, err := s.dataPointRepo.BulkClearFields(ctx, points, fields)
		if err != nil {
			return err
		}
		count = c

		trackerIDs := map[int64]bool{}
		for _, p := range points {
			trackerIDs[p.TrackerID] = true
		}

		for tID := range trackerIDs {
			err := s.updateTrackerLatestSync(ctx, tID)
			if err != nil {
				slog.Warn("failed to update tracker latest sync", "tracker_id", tID, "error", err)
				return err
			}
		}
		return nil
	})
	return count, err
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
	return count, err
}

func (s *DataPointService) BulkDelete(ctx context.Context, points []domain.DataPoint) (int, error) {
	var count int
	err := s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		c, err := s.dataPointRepo.BulkDelete(ctx, points)
		if err != nil {
			return err
		}
		count = c

		trackerIDs := map[int64]bool{}
		for _, p := range points {
			trackerIDs[p.TrackerID] = true
		}

		for tID := range trackerIDs {
			err := s.updateTrackerLatestSync(ctx, tID)
			if err != nil {
				slog.Warn("failed to update tracker latest sync", "tracker_id", tID, "error", err)
				return err
			}
		}
		return nil
	})
	return count, err
}
