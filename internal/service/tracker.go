package service

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/tracker"
)

type TrackerService struct {
	repo           domain.TrackerRepository
	credRepo       domain.CredentialRepository
	registry       domain.DefinitionRegistry
	jobsService    *JobsService
	sourcesRepo    domain.SourcesRepository
	automationRepo domain.AutomationRepository
	transactor     domain.Transactor
}

func NewTrackerService(
	repo domain.TrackerRepository,
	credRepo domain.CredentialRepository,
	registry *tracker.Registry,
	jobsService *JobsService,
	sourcesRepo domain.SourcesRepository,
	automationRepo domain.AutomationRepository,
	transactor domain.Transactor,
) *TrackerService {
	return &TrackerService{
		repo:           repo,
		credRepo:       credRepo,
		registry:       registry,
		jobsService:    jobsService,
		sourcesRepo:    sourcesRepo,
		automationRepo: automationRepo,
		transactor:     transactor,
	}
}

func (s *TrackerService) GetTracker(ctx context.Context, slug string) (*domain.Tracker, error) {
	tracker, err := s.repo.GetBySlug(ctx, slug)
	if err != nil {
		return nil, err
	}
	s.attachDefinition(tracker)
	return tracker, nil
}

func (s *TrackerService) attachDefinition(tracker *domain.Tracker) {
	if def, isPresent := s.registry.Find(tracker.Slug); isPresent {
		tracker.Definition = *def
	}
}

func (s *TrackerService) AddTracker(ctx context.Context, tracker *domain.Tracker) error {
	if err := tracker.Validate(); err != nil {
		return fmt.Errorf("%w: %w", domain.ErrBadRequest, err)
	}
	if tracker.Join.From != nil {
		if err := s.checkJoinCycle(ctx, tracker); err != nil {
			return err
		}
	}
	def, ok := s.registry.Find(tracker.Slug)
	if !ok {
		return fmt.Errorf("tracker does not have a corresponding matching definition: %w", domain.ErrDefinitionNotFound)
	}
	tracker.Definition = *def
	return s.repo.Create(ctx, tracker)
}

func (s *TrackerService) UpdateTracker(ctx context.Context, tracker *domain.Tracker) error {
	if err := tracker.Validate(); err != nil {
		return fmt.Errorf("%w: %w", domain.ErrBadRequest, err)
	}
	oldTracker, err := s.repo.GetBySlug(ctx, tracker.Slug)
	if err != nil {
		return err
	}
	if tracker.Join.From != nil && (oldTracker.Join.From == nil || *oldTracker.Join.From != *tracker.Join.From) {
		if err := s.checkJoinCycle(ctx, tracker); err != nil {
			return err
		}
	}
	err = s.repo.Update(ctx, tracker)
	if err != nil {
		return err
	}
	if oldTracker.IsActive != tracker.IsActive {
		sources, err := s.sourcesRepo.ListByTracker(ctx, tracker.Slug)
		if err != nil {
			return err
		}
		err = s.jobsService.RemoveTrackerSyncJobs(ctx, tracker.Slug)
		if err != nil {
			return err
		}
		if tracker.IsActive {
			for _, source := range sources {
				s.jobsService.AddSyncJob(ctx, tracker.Slug, *source)
			}
		}
	}
	return nil
}

func (s *TrackerService) checkJoinCycle(ctx context.Context, tracker *domain.Tracker) error {
	trackers, err := s.repo.List(ctx)
	if err != nil {
		return err
	}
	joinedFrom := make(map[string]string, len(trackers)+1)
	for _, t := range trackers {
		if t.Join.From != nil {
			joinedFrom[t.Slug] = *t.Join.From
		}
	}
	joinedFrom[tracker.Slug] = *tracker.Join.From
	slug := *tracker.Join.From
	for range len(joinedFrom) {
		if slug == tracker.Slug {
			return fmt.Errorf("%w: joining %s from %s would create a cycle", domain.ErrBadRequest, tracker.Slug, *tracker.Join.From)
		}
		next, ok := joinedFrom[slug]
		if !ok {
			return nil
		}
		slug = next
	}
	return nil
}

func (s *TrackerService) UpdateLastSync(ctx context.Context, trackerSlug string, timestamp time.Time) error {
	tracker, err := s.GetTracker(ctx, trackerSlug)
	if err != nil {
		return err
	}
	err = s.repo.UpdateLastSync(ctx, tracker.Slug, timestamp)
	if err != nil {
		return err
	}
	tracker.LastSync = timestamp
	return nil
}

func (s *TrackerService) ListTrackers(ctx context.Context) ([]*domain.Tracker, error) {
	trackers, err := s.repo.List(ctx)
	if err != nil {
		return nil, err
	}
	for _, tracker := range trackers {
		s.attachDefinition(tracker)
	}
	return trackers, nil
}

func (s *TrackerService) ListBySlugs(ctx context.Context, slugs []string) ([]*domain.Tracker, error) {
	trackers, err := s.repo.ListBySlugs(ctx, slugs)
	if err != nil {
		return nil, err
	}
	for _, tracker := range trackers {
		s.attachDefinition(tracker)
	}
	return trackers, nil
}

func (s *TrackerService) DeleteTracker(ctx context.Context, slug string) error {
	return s.transactor.WithinTx(ctx, func(ctx context.Context) error {
		if err := s.repo.Delete(ctx, slug); err != nil {
			return err
		}
		if err := s.jobsService.RemoveUsingPayload(ctx, "tracker_slug", slug); err != nil {
			return err
		}
		return s.removeAutomationActionsFor(ctx, slug)
	})
}

func (s *TrackerService) removeAutomationActionsFor(ctx context.Context, slug string) error {
	automations, err := s.automationRepo.Get(ctx)
	if err != nil {
		return err
	}
	for _, automation := range automations {
		kept := domain.Actions{}
		changed := false
		for _, action := range automation.Actions {
			if raw, ok := action.Payload["tracker_slugs"]; ok {
				slugs := strings.Split(raw, ",")
				remaining := slices.DeleteFunc(slices.Clone(slugs), func(s string) bool { return s == slug })
				if len(remaining) == len(slugs) {
					kept = append(kept, action)
					continue
				}
				changed = true
				if len(remaining) > 0 {
					action.Payload["tracker_slugs"] = strings.Join(remaining, ",")
					kept = append(kept, action)
				}
				continue
			}
			if action.Payload["tracker_slug"] == slug {
				changed = true
				continue
			}
			kept = append(kept, action)
		}
		if !changed {
			continue
		}
		automation.Actions = kept
		if err := s.automationRepo.Update(ctx, automation); err != nil {
			return err
		}
	}
	return nil
}
