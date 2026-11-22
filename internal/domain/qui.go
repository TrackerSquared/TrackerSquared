package domain

import (
	"context"
)

const MinQuiVersion = "v1.36.0"

type QuiRepository interface {
	GetByTrackerSlug(ctx context.Context, trackerSlug string) (*QuiTracker, error)
	Create(ctx context.Context, quiTracker QuiTracker) error
	Update(ctx context.Context, quiTracker QuiTracker) error
	Delete(ctx context.Context, trackerSlug string) error
}

type QuiTracker struct {
	TrackerSlug string   `json:"tracker_slug"`
	GroupName   string   `json:"group_name"`
	SyncMetrics []string `json:"sync_metrics"`
}

var ValidSyncMetrics = map[string]bool{
	"seedsize": true,
	"seeding":  true,
}
