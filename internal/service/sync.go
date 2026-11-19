package service

import (
	"context"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"log/slog"
	"slices"
	"sync"
	"time"
)

type SyncService struct {
	trackerService   *TrackerService
	dataPointService *DataPointService
	factory          *ClientFactory
	ingestionService *IngestionService
	sourceRepo       domain.SourcesRepository
	credsService     *CredentialService
}

func NewSyncService(
	trackerService *TrackerService,
	dataPointService *DataPointService,
	factory *ClientFactory,
	ingestionService *IngestionService,
	sourceRepo domain.SourcesRepository,
	credsService *CredentialService,
) *SyncService {
	return &SyncService{
		trackerService:   trackerService,
		dataPointService: dataPointService,
		factory:          factory,
		ingestionService: ingestionService,
		sourceRepo:       sourceRepo,
		credsService:     credsService,
	}
}

func (s *SyncService) fetchTrackerSource(ctx context.Context, tracker *domain.Tracker, dataSource domain.DataSource) (*domain.TrackerData, error) {
	var client domain.StatsFetcher
	switch dataSource {
	case domain.APISource:
		creds, err := s.credsService.GetCredentials(ctx, tracker.Slug)
		if err != nil {
			slog.Warn("failed to get creds for api", "error", err)
			if errors.Is(err, domain.ErrNotFound) {
				return nil, domain.ErrMissingCredentials
			}
			return nil, err
		}
		client, err = s.factory.GetTrackerClient(tracker, creds)
		if err != nil {
			slog.Warn("failed to get tracker client", "error", err)
			return nil, err
		}
	case domain.QuiSource:
		quiClient, err := s.factory.GetQuiClient(ctx, tracker.Slug)
		if err != nil {
			slog.Warn("failed to get qui client")
			return nil, err
		}
		client = quiClient
	default:
		return nil, domain.ErrNotConfigured
	}

	stats, err := client.FetchStats(ctx)
	if err != nil {
		slog.Warn("failed to fetch stats from client", "client", client, "error", err)
		return nil, err
	}
	return stats, nil
}

func (s *SyncService) SyncTrackerStats(ctx context.Context, trackerSlug string, source domain.DataSource) error {
	tracker, err := s.trackerService.GetTracker(ctx, trackerSlug)
	if err != nil {
		return err
	}
	if !tracker.IsActive {
		slog.Debug("skipped sync, tracker disbaled", "tracker", tracker)
		return domain.ErrDisabled
	}
	sources, err := s.sourceRepo.ListByTracker(ctx, tracker.Slug)
	if err != nil {
		return err
	}
	isSourceActive := slices.ContainsFunc(sources, func(src *domain.Source) bool {
		return src.Source == source
	})
	if !isSourceActive {
		return domain.ErrNotConfigured
	}

	stats, err := s.fetchTrackerSource(ctx, tracker, source)
	if err != nil {
		return err
	}

	err = s.ingestionService.IngestData(ctx, stats, tracker)
	if err != nil {
		return err
	}
	return nil
}

func (s *SyncService) SyncTrackers(trackers []*domain.Tracker, sources map[string][]*domain.Source) <-chan domain.SyncResult {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute*2)
	resultChan := make(chan domain.SyncResult, len(trackers)*3)
	var wg sync.WaitGroup
	for _, tracker := range trackers {
		srcs, isOk := sources[tracker.Slug]
		if !isOk {
			resultChan <- domain.SyncResult{TrackerSlug: tracker.Slug, Status: domain.SyncSkipped}
			continue
		}
		if !tracker.IsActive {
			resultChan <- domain.SyncResult{TrackerSlug: tracker.Slug, Status: domain.SyncSkipped}
			continue
		}

		for _, source := range domain.ToDataSource(srcs) {
			if source == domain.UserscriptSource {
				resultChan <- domain.SyncResult{TrackerSlug: tracker.Slug, Source: &source, Status: domain.SyncSkipped}
				continue
			}
			wg.Go(func() {
				stats, err := s.fetchTrackerSource(ctx, tracker, source)
				if err != nil {
					slog.Error("failed to fetch tracker", "tracker_slug", tracker.Slug, "error", err)
					resultChan <- domain.SyncResult{TrackerSlug: tracker.Slug, Source: &source, Status: domain.SyncError, ErrorMessage: new("request failed")}
					return
				}
				err = s.ingestionService.IngestData(ctx, stats, tracker)
				if err != nil {
					slog.Error("failed to ingest data", "tracker_slug", tracker.Slug, "error", err)
					resultChan <- domain.SyncResult{TrackerSlug: tracker.Slug, Source: &source, Status: domain.SyncError, ErrorMessage: new("ingestion failed")}
					return
				}
				resultChan <- domain.SyncResult{TrackerSlug: tracker.Slug, Source: &source, Status: domain.SyncOk}
			})
		}
	}
	go func() {
		wg.Wait()
		close(resultChan)
		cancel()
	}()
	return resultChan
}
