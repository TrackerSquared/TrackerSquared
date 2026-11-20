package domain

import (
	"context"
)

type TrackerGetter interface {
	GetTrackers(ctx context.Context) ([]*Tracker, []*Credentials, error)
	GetSyncProfiles(ctx context.Context) ([]SyncProfile, error)
	GetIndexers(ctx context.Context) ([]Indexer, error)
	GetIndexersFromTrackerID(ctx context.Context, indexerIDs []int64) (IndexerWithFailedIDs, error)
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

type IndexerWithFailedIDs struct {
	Indexers   []*Indexer `json:"indexers"`
	MissingIDs []int64    `json:"missing_ids"`
}

type ProwlarrRepository interface {
	GetByTrackerSlug(ctx context.Context, trackerSlug string) (*TrackerProwlarrIds, error)
	Get(ctx context.Context) (map[string]*TrackerProwlarrIds, error)
	Create(ctx context.Context, prowlarrIDs *TrackerProwlarrIds) error
	Delete(ctx context.Context, trackerSlug string) error
}

type TrackerProwlarrIds struct {
	TrackerSlug string  `json:"tracker_slug"`
	ProwlarrIDs []int64 `json:"prowlarr_ids"`
}
