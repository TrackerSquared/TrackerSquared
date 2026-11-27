package service

import (
	"context"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"log/slog"
	"time"
)

type GroupService struct {
	groupRepo domain.UserGroupRepository
}

func NewGroupService(
	groupRepo domain.UserGroupRepository,
) *GroupService {
	return &GroupService{
		groupRepo: groupRepo,
	}
}

func (s *GroupService) IngestGroup(ctx context.Context, groupName string, tracker *domain.Tracker, timestamp time.Time) (*domain.Notification, error) {
	toGroupDef, err := tracker.Definition.FindGroup(groupName)
	if err != nil {
		slog.Warn("skipping group event, unknown user group given", "group", groupName, "tracker_slug", tracker.Slug)
		return nil, nil
	}
	group, err := s.groupRepo.GetTrackerLatest(ctx, tracker.Slug)
	if errors.Is(err, domain.ErrNotFound) {
		return nil, s.groupRepo.Create(ctx, &domain.GroupEvent{
			TrackerSlug: tracker.Slug,
			ToGroup:     toGroupDef.Name,
			EventType:   domain.InitialEvent,
			Timestamp:   timestamp.UTC(),
		})
	} else if err != nil {
		return nil, err
	}
	if group.ToGroup == toGroupDef.Name {
		return nil, nil
	}

	fromGroupDef, err := tracker.Definition.FindGroup(group.ToGroup)
	if err != nil {
		slog.Warn("skipping group event, unknown user group given", "group", group.ToGroup, "tracker_slug", tracker.Slug)
		return nil, nil
	}

	event := domain.GroupEvent{
		TrackerSlug: tracker.Slug,
		ToGroup:     toGroupDef.Name,
		FromGroup:   &group.ToGroup,
		Timestamp:   timestamp.UTC(),
	}

	var notification *domain.Notification
	if fromGroupDef.Tier <= toGroupDef.Tier {
		event.EventType = domain.PromotionEvent
		notification = &domain.Notification{
			TrackerSlug: &tracker.Slug,
			Type:        domain.TargetMet,
			Title:       fmt.Sprintf("%s Promotion!", tracker.Name),
			Message:     fmt.Sprintf("Promoted from %s to %s!", group.ToGroup, toGroupDef.Name),
		}
	} else {
		event.EventType = domain.DemotionEvent
		notification = &domain.Notification{
			TrackerSlug: &tracker.Slug,
			Type:        domain.TargetLost,
			Title:       fmt.Sprintf("%s Demotion!", tracker.Name),
			Message:     fmt.Sprintf("Demoted from %s to %s!", group.ToGroup, toGroupDef.Name),
		}
	}

	err = s.groupRepo.Create(ctx, &event)
	if err != nil {
		return nil, err
	}
	return notification, nil
}
