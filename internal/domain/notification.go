package domain

import (
	"context"
	"time"
)

type NotificationStyle string

const (
	PrimaryStyle   NotificationStyle = "primary"
	SecondaryStyle NotificationStyle = "secondary"
	DangerStyle    NotificationStyle = "danger"
)

type NotificationAction struct {
	Label  string            `json:"label"`
	Style  NotificationStyle `json:"style"`
	Action Action            `json:"action,omitzero"`
	Link   string            `json:"link,omitempty"`
}

type NotificationType string

const (
	TargetMet  NotificationType = "target_met"
	TargetLost NotificationType = "target_lost"

	InfoNotif    NotificationType = "info"
	WarningNotif NotificationType = "warning"
	AlertNotif   NotificationType = "alert"
)

type Notification struct {
	ID             int64                `json:"id"`
	TrackerSlug    *string              `json:"tracker_slug,omitempty"`
	Type           NotificationType     `json:"type"`
	Title          string               `json:"title"`
	Message        string               `json:"message"`
	Actions        []NotificationAction `json:"actions"`
	IsRead         bool                 `json:"is_read"`
	CreatedAt      time.Time            `json:"created_at"`
	DuplicationKey *string              `json:"-"`
}

type Shoutrrr interface {
	Send(notification *Notification)
}

type Notifier interface {
	DispatchNotification(ctx context.Context, notification *Notification) error
}

type NotificationRepository interface {
	GetNotification(ctx context.Context, id int64) (*Notification, error)
	GetAll(ctx context.Context) ([]*Notification, error)
	GetUnread(ctx context.Context) ([]*Notification, error)
	Create(ctx context.Context, notification *Notification) error
	SetIsRead(ctx context.Context, notificationID int64, isRead bool) error
	Delete(ctx context.Context, id int64) error
}
