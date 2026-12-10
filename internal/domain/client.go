package domain

import (
	"context"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"time"
)

type TrackerData struct {
	DataSource    DataSource                                   `json:"source"`
	PolledAt      time.Time                                    `json:"polled_at"`
	Upload        *units.ByteSize                              `json:"upload"`
	Download      *units.ByteSize                              `json:"download"`
	BonusPoints   *float64                                     `json:"bonus_points"`
	Seeding       *int                                         `json:"seeding"`
	Seedsize      *units.Seedsize                              `json:"seedsize"`
	Uploads       *int                                         `json:"uploads"`
	Snatched      *int                                         `json:"snatched"`
	Tokens        *int                                         `json:"tokens"`
	RequiredRatio *float64                                     `json:"required_ratio"`
	AvgSeedtime   *units.Duration                              `json:"average_seedtime"`
	UserGroup     *string                                      `json:"user_group"`
	JoinDate      *time.Time                                   `json:"join_date"`
	CustomMetrics map[string]any                               `json:"custom_metrics"`
	TrackerEvents map[TrackerEventKind]TrackerEventObservation `json:"tracker_events"`
}

func (d *TrackerData) String() string {
	return fmt.Sprintf("uploaded = %v, downloaded = %v, bp = %v, group = %v, seeding = %v, time = %v", d.Upload, d.Download, *d.BonusPoints, *d.UserGroup, *d.Seeding, d.PolledAt)
}

func (d *TrackerData) ToDataPoint() (*DataPoint, error) {
	return &DataPoint{
		Timestamp:     d.PolledAt,
		DataSource:    d.DataSource,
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
	}, nil
}

func (d *TrackerData) Merge(data TrackerData) {
	if data.Upload != nil {
		d.Upload = data.Upload
	}
	if data.Download != nil {
		d.Download = data.Download
	}
	if data.BonusPoints != nil {
		d.BonusPoints = data.BonusPoints
	}
	if data.UserGroup != nil {
		d.UserGroup = data.UserGroup
	}
	if data.Seeding != nil {
		d.Seeding = data.Seeding
	}
	if data.Seedsize != nil {
		d.Seedsize = data.Seedsize
	}
	if data.Uploads != nil {
		d.Uploads = data.Uploads
	}
	if data.Snatched != nil {
		d.Snatched = data.Snatched
	}
	if data.Tokens != nil {
		d.Tokens = data.Tokens
	}
	if data.RequiredRatio != nil {
		d.RequiredRatio = data.RequiredRatio
	}
	if data.AvgSeedtime != nil {
		d.AvgSeedtime = data.AvgSeedtime
	}
	if !data.PolledAt.IsZero() {
		d.PolledAt = data.PolledAt
	}
	if data.JoinDate != nil {
		d.JoinDate = data.JoinDate
	}
	for k, v := range data.CustomMetrics {
		if d.CustomMetrics == nil {
			d.CustomMetrics = map[string]any{}
		}
		d.CustomMetrics[k] = v
	}
	for k, v := range data.TrackerEvents {
		if d.TrackerEvents == nil {
			d.TrackerEvents = map[TrackerEventKind]TrackerEventObservation{}
		}
		d.TrackerEvents[k] = v
	}
}

func (d *TrackerData) ValidateTrackerEvents() error {
	for kind, observation := range d.TrackerEvents {
		if !kind.Validate() {
			return fmt.Errorf("unknown event kind %q: %w", kind, ErrBadRequest)
		}
		if err := observation.Validate(d.PolledAt); err != nil {
			return fmt.Errorf("%s: %w", kind, err)
		}
	}
	return nil
}

func (d *TrackerData) IsEmpty() bool {
	return d.Upload == nil && d.Download == nil && d.BonusPoints == nil &&
		d.Seeding == nil && d.Seedsize == nil && d.Uploads == nil &&
		d.Snatched == nil && d.Tokens == nil && d.RequiredRatio == nil &&
		d.AvgSeedtime == nil && d.UserGroup == nil && d.JoinDate == nil &&
		len(d.CustomMetrics) == 0 && len(d.TrackerEvents) == 0
}

func (d *TrackerData) KeepFields(fields ...string) {
	data := TrackerData{
		PolledAt:   d.PolledAt,
		UserGroup:  d.UserGroup,
		DataSource: d.DataSource,
	}
	for _, field := range fields {
		switch field {
		case "upload":
			data.Upload = d.Upload
		case "download":
			data.Download = d.Download
		case "bonus_points":
			data.BonusPoints = d.BonusPoints
		case "seeding":
			data.Seeding = d.Seeding
		case "seedsize":
			data.Seedsize = d.Seedsize
		case "uploads":
			data.Uploads = d.Uploads
		case "snatched":
			data.Snatched = d.Snatched
		case "tokens":
			data.Tokens = d.Tokens
		case "required_ratio":
			data.RequiredRatio = d.RequiredRatio
		case "average_seedtime":
			data.AvgSeedtime = d.AvgSeedtime
		case "join_date":
			data.JoinDate = d.JoinDate
		}
	}
	*d = data
}

type StatsFetcher interface {
	FetchStats(ctx context.Context) (*TrackerData, []ResponseWarning, error)
}

type Actioner interface {
	PerformAction(ctx context.Context, action *ActionDef, creds *Credentials) error
}

type IngestionFailure struct {
	SessionID string `json:"failure_session_id"`
	Stage     string `json:"failure_stage"`
	Message   string `json:"failure_message"`
}
