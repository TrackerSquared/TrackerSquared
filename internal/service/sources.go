package service

import (
	"context"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"log/slog"
	"time"
)

type SourcesService struct {
	sourcesRepo      domain.SourcesRepository
	dataRepo         domain.DataPointRepository
	settingService   *SettingService
	jobsService      *JobsService
	trackers         domain.TrackerFinder
	minSyncFrequency time.Duration
}

func NewSourcesService(
	sourcesRepo domain.SourcesRepository,
	dataRepo domain.DataPointRepository,
	settingService *SettingService,
	jobsService *JobsService,
	trackers domain.TrackerFinder,
	minSyncFrequency time.Duration,
) *SourcesService {
	return &SourcesService{
		sourcesRepo:      sourcesRepo,
		dataRepo:         dataRepo,
		settingService:   settingService,
		jobsService:      jobsService,
		trackers:         trackers,
		minSyncFrequency: minSyncFrequency,
	}
}

func (s *SourcesService) ListTrackerSources(ctx context.Context, trackerSlug string) ([]*domain.Source, error) {
	sources, err := s.sourcesRepo.ListByTracker(ctx, trackerSlug)
	if err != nil {
		return nil, err
	}
	lastSync, err := s.dataRepo.GetTrackerLastSync(ctx, trackerSlug)
	if err != nil {
		return nil, err
	}
	generalSettings, err := s.settingService.GetGeneralSettings(ctx)
	if err != nil {
		return nil, err
	}
	for _, source := range sources {
		time, isOk := lastSync[source.Source]
		if isOk {
			source.LastSync = &time
		}
		s.updateSourceStatus(source, generalSettings)
	}
	return sources, nil
}

func (s *SourcesService) ListTrackersSources(ctx context.Context) (map[string][]*domain.Source, error) {
	trackersSources, err := s.sourcesRepo.List(ctx)
	if err != nil {
		return nil, err
	}
	allLastSync, err := s.dataRepo.GetTrackersLastSync(ctx)
	if err != nil {
		return nil, err
	}
	generalSettings, err := s.settingService.GetGeneralSettings(ctx)
	if err != nil {
		return nil, err
	}
	for trackerSlug, sources := range trackersSources {
		lastSync, isOk := allLastSync[trackerSlug]
		if !isOk {
			slog.Debug("tracker missing source data", "tracker_slug", trackerSlug)
			continue
		}
		for _, source := range sources {
			time, isOk := lastSync[source.Source]
			if isOk {
				source.LastSync = &time
			}
			s.updateSourceStatus(source, generalSettings)
		}
	}
	return trackersSources, nil
}

func (s *SourcesService) updateSourceStatus(source *domain.Source, generalSettings *domain.GeneralSettings) {
	if source.LastSync == nil {
		source.Status = domain.SourceNew
	} else if source.Source.Validate() {
		if time.Now().UTC().After(source.LastSync.Add(s.syncWindow(source, generalSettings, generalSettings.APIFailureCountWarning))) {
			source.Status = domain.SourceStale
		} else {
			source.Status = domain.SourceOk
		}
	} else {
		slog.Error("unknown source type when setting status", "source", source.Source)
	}
}

func (s *SourcesService) syncWindow(source *domain.Source, generalSettings *domain.GeneralSettings, syncs int) time.Duration {
	if source.Source == domain.UserscriptSource {
		return generalSettings.UserscriptWarningTime.ToDuration()
	}
	return max(time.Duration(source.Frequency)*time.Second, s.minSyncFrequency) * time.Duration(syncs)
}

func (s *SourcesService) EventEndWindow(ctx context.Context, source *domain.Source) (time.Duration, error) {
	generalSettings, err := s.settingService.GetGeneralSettings(ctx)
	if err != nil {
		return 0, err
	}
	return s.syncWindow(source, generalSettings, max(generalSettings.APIFailureCountWarning, 2)), nil
}

func (s *SourcesService) EnableSource(ctx context.Context, trackerSlug string, source domain.DataSource, frequency int64) error {
	tracker, err := s.trackers.GetTracker(ctx, trackerSlug)
	if err != nil {
		return err
	}
	err = s.sourcesRepo.EnableSource(ctx, trackerSlug, source, frequency)
	if err != nil {
		return err
	}
	if !tracker.IsActive {
		return nil
	}
	return s.jobsService.AddSyncJob(ctx, trackerSlug, domain.Source{Source: source, Frequency: units.Duration(frequency)})
}

func (s *SourcesService) DisableSource(ctx context.Context, trackerSlug string, source domain.DataSource) error {
	err := s.sourcesRepo.DisableSource(ctx, trackerSlug, source)
	if err != nil {
		return err
	}
	return s.jobsService.RemoveSyncJob(ctx, trackerSlug, source)
}

func (s *SourcesService) Update(ctx context.Context, trackerSlug string, source domain.DataSource, frequency int64) error {
	tracker, err := s.trackers.GetTracker(ctx, trackerSlug)
	if err != nil {
		return err
	}
	err = s.sourcesRepo.Update(ctx, trackerSlug, source, frequency)
	if err != nil {
		return err
	}
	err = s.jobsService.RemoveSyncJob(ctx, trackerSlug, source)
	if err != nil {
		return err
	}
	if !tracker.IsActive {
		return nil
	}
	return s.jobsService.AddSyncJob(ctx, trackerSlug, domain.Source{Source: source, Frequency: units.Duration(frequency)})
}
