package handler

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"time"
)

type DataPointDTO struct {
	DataSource    domain.DataSource `json:"source"`
	Timestamp     *time.Time        `json:"timestamp"`
	Upload        *units.ByteSize   `json:"upload"`
	Download      *units.ByteSize   `json:"download"`
	BonusPoints   *float64          `json:"bonus_points"`
	Seeding       *int              `json:"seeding"`
	Seedsize      *units.Seedsize   `json:"seedsize"`
	Uploads       *int              `json:"uploads"`
	Snatched      *int              `json:"snatched"`
	Tokens        *int              `json:"tokens"`
	RequiredRatio *float64          `json:"required_ratio"`
	AvgSeedtime   *units.Duration   `json:"average_seedtime"`
}

func (d DataPointDTO) ToDataPoint() domain.DataPoint {
	if d.Timestamp == nil {
		d.Timestamp = new(time.Now().UTC())
	}
	return domain.DataPoint{
		Timestamp:     *d.Timestamp,
		Upload:        (*int64)(d.Upload),
		Download:      (*int64)(d.Download),
		BonusPoints:   d.BonusPoints,
		Seeding:       d.Seeding,
		Seedsize:      (*int64)(d.Seedsize),
		Uploads:       d.Uploads,
		Snatched:      d.Snatched,
		Tokens:        d.Tokens,
		RequiredRatio: d.RequiredRatio,
		AvgSeedtime:   (*int64)(d.AvgSeedtime),
		DataSource:    d.DataSource,
	}
}

type IngestedStatus string

const (
	IngestedSuccess IngestedStatus = "success"
	IngestedError   IngestedStatus = "error"
)

type IngestedData struct {
	Status     IngestedStatus    `json:"status"`
	DataSource domain.DataSource `json:"source"`

	TrackerData *domain.TrackerData `json:"data"`

	Failure *domain.IngestionFailure `json:"failure"`
}

type BulkAction string

func (a BulkAction) IsValidAction() bool {
	return a == ClearFields || a == Delete || a == ChangeSource
}

const (
	ClearFields  BulkAction = "clear_fields"
	Delete       BulkAction = "delete"
	ChangeSource BulkAction = "change_source"
)

type BulkUpdateReqest struct {
	Action BulkAction         `json:"action"`
	Points []domain.DataPK    `json:"points"`
	Source *domain.DataSource `json:"source,omitempty"`
	Fields []string           `json:"fields,omitempty"`
}
