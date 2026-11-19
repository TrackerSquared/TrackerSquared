package domain

import (
	"context"
)

type QuiRepository interface {
	GetByTrackerSlug(ctx context.Context, trackerSlug string) (*QuiTracker, error)
	Create(ctx context.Context, quiTracker QuiTracker) error
	Update(ctx context.Context, quiTracker QuiTracker) error
	Delete(ctx context.Context, trackerSlug string) error
}

type QuiTracker struct {
	TrackerSlug string   `json:"tracker_slug"`
	TrackerUrls []string `json:"tracker_urls"`
	SyncMetrics []string `json:"sync_metrics"`
}

var ValidSyncMetrics = map[string]bool{
	"upload":   true,
	"download": true,
	"seedsize": true,
	"seeding":  true,
}
