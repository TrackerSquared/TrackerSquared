package domain

import (
	"context"
)

type TrackerGetter interface {
	GetTrackers(ctx context.Context) ([]*Tracker, []*Credentials, error)
	GetSyncProfiles(ctx context.Context) ([]SyncProfile, error)
	GetIndexers(ctx context.Context) ([]Indexer, error)
	GetIndexersFromTrackerID(ctx context.Context, indexerIDs []int64) ([]*Indexer, error)
}

type SyncProfile struct {
	ID                      int    `json:"id"`
	Name                    string `json:"name"`
	EnableRSS               bool   `json:"enableRss"`
	EnableAutomaticSearch   bool   `json:"enableAutomaticSearch"`
	EnableInteractiveSearch bool   `json:"enableInteractiveSearch"`
	MinimumSeeders          int    `json:"minimumSeeders"`
}

type Indexer struct {
	ID           int64    `json:"id"`
	Name         string   `json:"name"`
	Enable       bool     `json:"enable"`
	Urls         []string `json:"indexerUrls"`
	AppProfileID int      `json:"appProfileId"`
}

type ProwlarrRepository interface {
	GetByTrackerID(ctx context.Context, trackerID int64) (*TrackerProwlarrIds, error)
	Get(ctx context.Context) (map[int64]*TrackerProwlarrIds, error)
	Create(ctx context.Context, prowlarrIDs *TrackerProwlarrIds) error
	Delete(ctx context.Context, trackerID int64) error
}

type TrackerProwlarrIds struct {
	TrackerID   int64   `json:"tracker_id"`
	ProwlarrIDs []int64 `json:"prowlarr_ids"`
}
