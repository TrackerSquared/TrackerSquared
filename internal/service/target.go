package service

import (
	"cmp"
	"context"
	"fmt"
	"log/slog"
	"slices"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type TargetService struct {
	targetRepo         domain.TargetsRepository
	progressionService *ProgressionService
	trackerFinder      domain.TrackerFinder
	notifier           domain.Notifier
}

func NewTargetService(
	targetRepo domain.TargetsRepository,
	progressionService *ProgressionService,
	trackerFinder domain.TrackerFinder,
	notifier domain.Notifier,
) *TargetService {
	return &TargetService{
		targetRepo:         targetRepo,
		progressionService: progressionService,
		trackerFinder:      trackerFinder,
		notifier:           notifier,
	}
}

func (s *TargetService) GetTrackerTargets(ctx context.Context, trackerSlug string) ([]domain.TargetProgression, error) {
	targets, err := s.targetRepo.ListByTracker(ctx, trackerSlug)
	if err != nil {
		return nil, err
	}
	progression := []domain.TargetProgression{}
	for _, target := range targets {
		progress, err := s.getTarget(ctx, target)
		if err != nil {
			return nil, err
		}
		progression = append(progression, progress)
	}
	return progression, nil
}

func (s *TargetService) GetTargets(ctx context.Context) ([]domain.TargetProgression, error) {
	targets, err := s.targetRepo.List(ctx)
	if err != nil {
		return nil, err
	}
	progression := []domain.TargetProgression{}
	for _, target := range targets {
		progress, err := s.getTarget(ctx, target)
		if err != nil {
			return nil, err
		}
		progression = append(progression, progress)
	}
	return progression, nil
}

func (s *TargetService) getTarget(ctx context.Context, target *domain.Target) (domain.TargetProgression, error) {
	tracker, err := s.trackerFinder.GetTracker(ctx, target.TrackerSlug)
	if err != nil {
		return domain.TargetProgression{}, err
	}
	switch target.TargetType {
	case domain.UserGroupTarget:
		groupProgression, err := s.getGroupProgression(ctx, tracker, target.TargetRef)
		if err != nil {
			return domain.TargetProgression{}, err
		}
		target.IsCompleted = groupProgression.IsMet
		return domain.TargetProgression{
			Target:           *target,
			GroupProgression: []domain.GroupProgression{groupProgression},
		}, nil
	case domain.MilestoneTarget:
		milestone, err := tracker.Definition.FindMilestone(target.TargetRef)
		if err != nil {
			return domain.TargetProgression{}, err
		}
		progress, err := s.progressionService.GetRequirementProgression(ctx, tracker, milestone.Requirements)
		if err != nil {
			return domain.TargetProgression{}, err
		}
		target.IsCompleted = progress.IsMet
		return domain.TargetProgression{
			Target:               *target,
			MilestoneProgression: []domain.MilestoneProgression{{Progression: progress, Milestone: milestone}},
		}, nil
	case domain.UnlockTarget:
		lowestGroups := domain.GetLowestUnlockPerTrack(domain.UnlockType(target.TargetRef), tracker.Definition.UserGroups)
		target.IsCompleted = false

		groupProgression := []domain.GroupProgression{}
		for _, group := range lowestGroups {
			progress, err := s.progressionService.GetRequirementProgression(ctx, tracker, group.Requirements)
			if err != nil {
				return domain.TargetProgression{}, err
			}
			if progress.IsMet {
				target.IsCompleted = true
			}
			groupProgress := domain.GroupProgression{UserGroup: group, Progression: progress}
			groupProgression = append(groupProgression, groupProgress)
		}
		targetProgression := domain.TargetProgression{
			Target:           *target,
			GroupProgression: groupProgression,
		}
		slices.SortFunc(targetProgression.GroupProgression, func(a, b domain.GroupProgression) int {
			return cmp.Or(
				cmp.Compare(boolToInt(b.IsMet), boolToInt(a.IsMet)),
				cmp.Compare(a.Tier, b.Tier),
				cmp.Compare(a.Name, b.Name),
			)
		})
		return targetProgression, nil
	case domain.MetricTarget:
		return domain.TargetProgression{}, fmt.Errorf("incorrect target type")
	default:
		return domain.TargetProgression{}, fmt.Errorf("incorrect target type")
	}
}

func (s *TargetService) GetTarget(ctx context.Context, targetID int64) (domain.TargetProgression, error) {
	target, err := s.targetRepo.GetTarget(ctx, targetID)
	if err != nil {
		return domain.TargetProgression{}, err
	}
	return s.getTarget(ctx, target)
}

func (s *TargetService) checkTarget(ctx context.Context, target *domain.Target) (bool, error) {
	oldTarget := *target
	_, err := s.getTarget(ctx, target)
	if err != nil {
		return false, err
	}
	if target.IsCompleted != oldTarget.IsCompleted {
		err := s.setTargetCompletion(ctx, target, target.IsCompleted)
		if err != nil {
			return false, err
		}
		return true, nil
	}
	return false, nil
}

func (s *TargetService) CheckTargets(ctx context.Context) ([]domain.Target, error) {
	targets, err := s.targetRepo.List(ctx)
	if err != nil {
		return nil, err
	}
	changedTargets := []domain.Target{}
	for _, target := range targets {
		changed, err := s.checkTarget(ctx, target)
		if err != nil {
			slog.Error("failed to check target", "target_id", target.ID, "tracker_slug", target.TrackerSlug, "error", err)
			continue
		}
		if changed {
			changedTargets = append(changedTargets, *target)
		}
	}
	return changedTargets, nil
}

func (s *TargetService) CheckTrackerTargets(ctx context.Context, trackerSlug string) ([]domain.Target, error) {
	targets, err := s.targetRepo.ListByTracker(ctx, trackerSlug)
	if err != nil {
		return nil, err
	}
	changedTargets := []domain.Target{}
	for _, target := range targets {
		changed, err := s.checkTarget(ctx, target)
		if err != nil {
			slog.Error("failed to check target", "target_id", target.ID, "tracker_slug", target.TrackerSlug, "error", err)
			continue
		}
		if changed {
			changedTargets = append(changedTargets, *target)
		}
	}
	return changedTargets, nil
}

func (s *TargetService) setTargetCompletion(ctx context.Context, target *domain.Target, isCompleted bool) error {
	tracker, err := s.trackerFinder.GetTracker(ctx, target.TrackerSlug)
	if err != nil {
		return err
	}
	err = s.targetRepo.SetTargetCompletion(ctx, target, isCompleted)
	if err != nil {
		return err
	}
	target.IsCompleted = isCompleted
	if isCompleted {
		return s.notifier.DispatchNotification(ctx, &domain.Notification{
			TrackerSlug: &target.TrackerSlug,
			Type:        domain.TargetMet,
			Title:       "Target Completed!",
			Message:     fmt.Sprintf("Target met for %s", tracker.Name),
		})
	}
	return s.notifier.DispatchNotification(ctx, &domain.Notification{
		TrackerSlug: &target.TrackerSlug,
		Type:        domain.TargetLost,
		Title:       "Target Lost!",
		Message:     fmt.Sprintf("Target no longer met for %s", tracker.Name),
	})
}

func (s *TargetService) getGroupProgression(ctx context.Context, tracker *domain.Tracker, groupName string) (domain.GroupProgression, error) {
	group, err := tracker.Definition.FindGroup(groupName)
	if err != nil {
		return domain.GroupProgression{}, err
	}
	progress, err := s.progressionService.GetRequirementProgression(ctx, tracker, group.Requirements)
	if err != nil {
		return domain.GroupProgression{}, err
	}
	return domain.GroupProgression{Progression: progress, UserGroup: group}, nil
}

func (s *TargetService) Create(ctx context.Context, target *domain.Target) error {
	tracker, err := s.trackerFinder.GetTracker(ctx, target.TrackerSlug)
	if err != nil {
		return err
	}
	err = checkValidTargetRef(tracker, target)
	if err != nil {
		return err
	}
	err = s.targetRepo.Create(ctx, target)
	if err != nil {
		return err
	}
	if _, err := s.checkTarget(ctx, target); err != nil {
		slog.Warn("failed to check target after creation", "target_id", target.ID, "tracker_slug", target.TrackerSlug, "error", err)
	}
	return nil
}

func (s *TargetService) Update(ctx context.Context, target *domain.Target) error {
	t, err := s.GetTarget(ctx, target.ID)
	if err != nil {
		return err
	}
	if target.TrackerSlug != "" && target.TrackerSlug != t.TrackerSlug {
		return fmt.Errorf("tracker slug does not match, got: %q, want %q: %w", target.TrackerSlug, t.TrackerSlug, domain.ErrBadRequest)
	}
	tracker, err := s.trackerFinder.GetTracker(ctx, t.TrackerSlug)
	if err != nil {
		return err
	}
	err = checkValidTargetRef(tracker, target)
	if err != nil {
		return err
	}
	err = s.targetRepo.Update(ctx, target)
	if err != nil {
		return err
	}
	stored, err := s.targetRepo.GetTarget(ctx, target.ID)
	if err != nil {
		slog.Warn("failed to load target after update", "target_id", target.ID, "error", err)
		return nil
	}
	if _, err := s.checkTarget(ctx, stored); err != nil {
		slog.Warn("failed to check target after update", "target_id", stored.ID, "tracker_slug", stored.TrackerSlug, "error", err)
	}
	return nil
}

func checkValidTargetRef(tracker *domain.Tracker, target *domain.Target) error {
	switch target.TargetType {
	case domain.UserGroupTarget:
		_, err := tracker.Definition.FindGroup(target.TargetRef)
		if err != nil {
			return domain.ErrBadRequest
		}
	case domain.MilestoneTarget:
		_, err := tracker.Definition.FindMilestone(target.TargetRef)
		if err != nil {
			return domain.ErrBadRequest
		}
	case domain.UnlockTarget:
		found := false
		for _, g := range tracker.Definition.UserGroups {
			unlock := domain.FindUnlock(domain.UnlockType(target.TargetRef), g.Unlocks)
			if unlock != nil {
				found = true
			}
		}
		if !found {
			return fmt.Errorf("unknown unlock %s: %w", target.TargetRef, domain.ErrBadRequest)
		}
	}
	return nil
}
