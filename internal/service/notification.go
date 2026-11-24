package service

import (
	"context"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"log/slog"
	"strconv"
)

type NotificationService struct {
	notificationRepo   domain.NotificationRepository
	notifier           domain.Shoutrrr
	notificationBroker *EventBroker[domain.Notification]
}

func NewNotificationService(
	notificationRepo domain.NotificationRepository,
	notifier domain.Shoutrrr,
	notificationBroker *EventBroker[domain.Notification],
) *NotificationService {
	return &NotificationService{
		notificationRepo:   notificationRepo,
		notifier:           notifier,
		notificationBroker: notificationBroker,
	}
}

func (s *NotificationService) GetActionType() domain.ActionType {
	return domain.NotifAction
}

func (s *NotificationService) Execute(ctx context.Context, action *domain.Action) error {
	if action.Type != domain.NotifAction {
		return fmt.Errorf("incorrect automation passed")
	}

	switch action.Target {
	case domain.SendNotif:
		messageType, isOk := action.Payload["type"]
		if !isOk {
			return domain.ErrBadRequest
		}
		title, isOk := action.Payload["title"]
		if !isOk {
			return domain.ErrBadRequest
		}
		message, isOk := action.Payload["message"]
		if !isOk {
			return domain.ErrBadRequest
		}
		notification := &domain.Notification{
			Type:    domain.NotificationType(messageType),
			Title:   title,
			Message: message,
		}
		return s.DispatchNotification(ctx, notification)
	case domain.DeleteNotif:
		notifIDStr, isOk := action.Payload["notification_id"]
		if !isOk {
			return domain.ErrBadRequest
		}
		notifID, err := strconv.ParseInt(notifIDStr, 10, 64)
		if err != nil {
			return domain.ErrBadRequest
		}
		return s.notificationRepo.Delete(ctx, notifID)
	default:
		return domain.ErrBadRequest
	}
}

func (s *NotificationService) Validate(ctx context.Context, action *domain.Action) error {
	if action.Type != domain.NotifAction {
		return domain.ErrBadAction
	}
	switch action.Target {
	case domain.SendNotif:
		_, ok := action.Payload["type"]
		_, ok2 := action.Payload["title"]
		_, ok3 := action.Payload["message"]
		if !ok || !ok2 || !ok3 {
			return domain.ErrBadAction
		}
	case domain.DeleteNotif:
		_, ok := action.Payload["notification_id"]
		if !ok {
			return domain.ErrBadAction
		}
	default:
		return domain.ErrBadAction
	}
	return nil
}

func (s *NotificationService) DispatchNotification(ctx context.Context, notification *domain.Notification) error {
	err := s.notificationRepo.Create(ctx, notification)
	if err != nil {
		if errors.Is(err, domain.ErrNotificationDuplication) {
			return nil
		}
		slog.Error("failed to create notification", "error", err)
		return err
	}
	s.notifier.Send(notification)
	s.notificationBroker.Broadcast(notification)
	return nil
}
