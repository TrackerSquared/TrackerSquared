package domain

import (
	"context"
	"encoding/json"
	"log/slog"
)

type TrackerGetter interface {
	GetTrackers(ctx context.Context) ([]*Tracker, []*Credentials, error)
	GetSyncProfiles(ctx context.Context) ([]SyncProfile, error)
	GetIndexers(ctx context.Context) ([]Indexer, error)
	GetIndexersFromTrackerID(ctx context.Context, indexerIDs []int64) (IndexerWithFailedIDs, error)
}

// TODO: BREAKING replace indexer and sync profile with camel case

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
	URLs         []string `json:"indexerUrls"`
	BaseURL      string   `json:"base_url"`
	AppProfileID int      `json:"appProfileId"`
	Priority     int      `json:"priority"`
}

type IndexerWithCredentials struct {
	Indexer
	Credentials Credentials `json:"-"`
}

func (i *IndexerWithCredentials) UnmarshalJSON(data []byte) error {
	var indexerResponse struct {
		Indexer
		Fields []struct {
			Name  string `json:"name"`
			Value any    `json:"value"`
		} `json:"fields"`
	}
	if err := json.Unmarshal(data, &indexerResponse); err != nil {
		return err
	}
	*i = IndexerWithCredentials{
		Indexer: indexerResponse.Indexer,
	}
	for _, f := range indexerResponse.Fields {
		switch f.Name {
		case "apikey":
			v, ok := f.Value.(string)
			if !ok {
				slog.Warn("failed to convert value for field", "field", f.Name)
			}
			i.Credentials.APIKey = v
		case "baseUrl":
			v, ok := f.Value.(string)
			if !ok {
				slog.Warn("failed to convert value for field", "field", f.Name)
			}
			i.BaseURL = v
		}
	}
	return nil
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

type ImportCandidate struct {
	ProwlarrID  int64              `json:"prowlarr_id"`
	Name        string             `json:"name"`
	URL         string             `json:"url"`
	Slug        *string            `json:"slug"`
	Enabled     bool               `json:"enabled"`
	Credentials CredentialsPresent `json:"credentials_present"`
}
