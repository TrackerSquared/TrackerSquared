package domain

import (
	"context"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"time"
)

type DataSource string

func (d DataSource) Validate() bool {
	return d == APISource || d == QuiSource || d == UserscriptSource
}

type SourceStatus string

const (
	APISource        DataSource = "api"
	QuiSource        DataSource = "qui"
	UserscriptSource DataSource = "userscript"

	SourceOk    SourceStatus = "ok"
	SourceStale SourceStatus = "stale"
	SourceError SourceStatus = "error"
	SourceNew   SourceStatus = "new"
)

type Source struct {
	Source    DataSource     `json:"source"`
	Frequency units.Duration `json:"frequency"`
	Status    SourceStatus   `json:"status"`
	LastSync  *time.Time     `json:"last_sync,omitempty"`
}

func ToDataSource(s []*Source) []DataSource {
	ds := make([]DataSource, len(s))
	for i, src := range s {
		ds[i] = src.Source
	}
	return ds
}

type SourcesRepository interface {
	List(ctx context.Context) (map[string][]*Source, error)
	ListByTracker(ctx context.Context, trackerSlug string) ([]*Source, error)
	EnableSource(ctx context.Context, trackerSlug string, source DataSource, frequency int64) error
	Update(ctx context.Context, trackerSlug string, source DataSource, frequency int64) error
	DisableSource(ctx context.Context, trackerSlug string, source DataSource) error
}

type SyncStatus string

const (
	SyncOk      SyncStatus = "ok"
	SyncError   SyncStatus = "error"
	SyncSkipped SyncStatus = "skipped"
)

type SyncResult struct {
	TrackerSlug  string      `json:"tracker_slug"`
	Source       *DataSource `json:"source,omitempty"`
	Status       SyncStatus  `json:"status"`
	ErrorMessage *string     `json:"error,omitempty"`
}
