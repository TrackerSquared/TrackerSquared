package service

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/tracker"
)

type TrackerService struct {
	repo        domain.TrackerRepository
	credRepo    domain.CredentialRepository
	registry    domain.DefinitionRegistry
	jobsService *JobsService
	sourcesRepo domain.SourcesRepository
}

func NewTrackerService(
	repo domain.TrackerRepository,
	credRepo domain.CredentialRepository,
	registry *tracker.Registry,
	jobsService *JobsService,
	sourcesRepo domain.SourcesRepository,
) *TrackerService {
	return &TrackerService{
		repo:        repo,
		credRepo:    credRepo,
		registry:    registry,
		jobsService: jobsService,
		sourcesRepo: sourcesRepo,
	}
}

func (s *TrackerService) GetID(ctx context.Context, slug string) (int64, error) {
	tracker, err := s.GetTracker(ctx, slug)
	if err != nil {
		return 0, err
	}
	return tracker.ID, nil
}

func (s *TrackerService) GetIDsFromSlugs(ctx context.Context, slugs []string) ([]int64, error) {
	trackerIDs := make([]int64, len(slugs))
	for i, slug := range slugs {
		trackerID, err := s.GetID(ctx, slug)
		if err != nil {
			return nil, err
		}
		trackerIDs[i] = trackerID
	}
	return trackerIDs, nil
}

func (s *TrackerService) GetTracker(ctx context.Context, slug string) (*domain.Tracker, error) {
	tracker, err := s.repo.GetBySlug(ctx, slug)
	if err != nil {
		return nil, err
	}
	def, isPresent := s.registry.Find(tracker.URL, tracker.Slug)
	if isPresent {
		tracker.Definition = *def
	}
	return tracker, nil
}

func (s *TrackerService) GetTrackerByID(ctx context.Context, trackerID int64) (*domain.Tracker, error) {
	tracker, err := s.repo.GetByID(ctx, trackerID)
	if err != nil {
		return nil, err
	}
	def, isPresent := s.registry.Find(tracker.URL, tracker.Slug)
	if isPresent {
		tracker.Definition = *def
	}
	return tracker, nil
}

func (s *TrackerService) AddTracker(ctx context.Context, tracker *domain.Tracker) error {
	def, ok := s.registry.Find("", tracker.Slug)
	if !ok {
		return fmt.Errorf("tracker does not have a corrosponding matching definition: %w", domain.ErrDefinitionNotFound)
	}
	tracker.Definition = *def
	err := s.repo.Create(ctx, tracker)
	if err != nil {
		return err
	}
	return nil
}

func (s *TrackerService) UpdateTracker(ctx context.Context, tracker *domain.Tracker) error {
	oldTracker, err := s.repo.GetByID(ctx, tracker.ID)
	if err != nil {
		return err
	}
	err = s.repo.Update(ctx, tracker)
	if err != nil {
		return err
	}
	if oldTracker.IsActive != tracker.IsActive {
		sources, err := s.sourcesRepo.ListByTracker(ctx, tracker.ID)
		if err != nil {
			return err
		}
		err = s.jobsService.RemoveTrackerSyncJobs(ctx, tracker.ID)
		if err != nil {
			return err
		}
		if tracker.IsActive {
			for _, source := range sources {
				s.jobsService.AddSyncJob(ctx, tracker.ID, *source)
			}
		}
	}
	return nil
}

func (s *TrackerService) UpdateLastSync(ctx context.Context, trackerID int64, timestamp time.Time) error {
	tracker, err := s.GetTrackerByID(ctx, trackerID)
	if err != nil {
		return err
	}
	err = s.repo.UpdateLastSync(ctx, tracker.ID, timestamp)
	if err != nil {
		return err
	}
	tracker.LastSync = timestamp
	return nil
}

func (s *TrackerService) ListTrackers(ctx context.Context) ([]*domain.Tracker, error) {
	trackers, err := s.repo.List(ctx)
	for _, tracker := range trackers {
		def, isPresent := s.registry.Find(tracker.URL, tracker.Slug)
		if isPresent {
			tracker.Definition = *def
		}
	}
	if err != nil {
		return nil, err
	}
	return trackers, nil
}

func (s *TrackerService) ListByIDs(ctx context.Context, ids []int64) ([]*domain.Tracker, error) {
	trackers, err := s.repo.ListByIDs(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, tracker := range trackers {
		def, isPresent := s.registry.Find(tracker.URL, tracker.Slug)
		if isPresent {
			tracker.Definition = *def
		}
	}
	return trackers, nil
}

func (s *TrackerService) DeleteTracker(ctx context.Context, slug string) error {
	tracker, err := s.GetTracker(ctx, slug)
	if err != nil {
		return err
	}
	err = s.repo.Delete(ctx, tracker.ID)
	if err != nil {
		return err
	}
	return s.jobsService.RemoveUsingPayload(ctx, "tracker_id", strconv.FormatInt(tracker.ID, 10))
}
