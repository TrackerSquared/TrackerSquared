package domain

import (
	"context"
	"fmt"
	"math"
	"time"
)

type DataPoint struct {
	TrackerSlug   string     `json:"tracker_slug"`
	Timestamp     time.Time  `json:"timestamp"`
	DataSource    DataSource `json:"source"`
	Upload        *int64     `json:"upload"`
	Download      *int64     `json:"download"`
	BonusPoints   *float64   `json:"bonus_points"`
	Seeding       *int       `json:"seeding"`
	Seedsize      *int64     `json:"seedsize"`
	Uploads       *int       `json:"uploads"`
	Snatched      *int       `json:"snatched"`
	Tokens        *int       `json:"tokens"`
	RequiredRatio *float64   `json:"required_ratio"`
	AvgSeedtime   *int64     `json:"average_seedtime"`
}

func (d *DataPoint) Ratio() *float64 {
	if d == nil || d.Upload == nil || d.Download == nil || *d.Download == 0 {
		return nil
	}
	r := float64(*d.Upload) / float64(*d.Download)
	return &r
}

func (d *DataPoint) Buffer(bufferRatio float64) *int64 {
	if d == nil || d.Upload == nil || d.Download == nil {
		return nil
	}
	if bufferRatio == 0 {
		return nil
	}
	buffer := math.Round(float64(*d.Upload) / bufferRatio) - float64(*d.Download)
	return new(int64(buffer))
}

func (d *DataPoint) ToUniqueStr() string {
	return d.TrackerSlug + d.Timestamp.UTC().Format(time.RFC3339) + string(d.DataSource)
}

func (d *DataPoint) Apply(dp DataPoint) {
	if d.Upload == nil {
		d.Upload = dp.Upload
	}
	if d.Download == nil {
		d.Download = dp.Download
	}
	if d.BonusPoints == nil {
		d.BonusPoints = dp.BonusPoints
	}
	if d.Seeding == nil {
		d.Seeding = dp.Seeding
	}
	if d.Seedsize == nil {
		d.Seedsize = dp.Seedsize
	}
	if d.Uploads == nil {
		d.Uploads = dp.Uploads
	}
	if d.Snatched == nil {
		d.Snatched = dp.Snatched
	}
	if d.Tokens == nil {
		d.Tokens = dp.Tokens
	}
	if d.RequiredRatio == nil {
		d.RequiredRatio = dp.RequiredRatio
	}
	if d.AvgSeedtime == nil {
		d.AvgSeedtime = dp.AvgSeedtime
	}
}

func DiffNullable[T Number](val1, val2 *T) *T {
	if val1 == nil || val2 == nil {
		return nil
	}
	res := *val1 - *val2
	return &res
}

func (d *DataPoint) DeltaNil(sub DataPoint) DataPoint {
	delta := DataPoint{
		Upload:        DiffNullable(d.Upload, sub.Upload),
		Download:      DiffNullable(d.Download, sub.Download),
		BonusPoints:   DiffNullable(d.BonusPoints, sub.BonusPoints),
		Seeding:       DiffNullable(d.Seeding, sub.Seeding),
		Seedsize:      DiffNullable(d.Seedsize, sub.Seedsize),
		Uploads:       DiffNullable(d.Uploads, sub.Uploads),
		Snatched:      DiffNullable(d.Snatched, sub.Snatched),
		Tokens:        DiffNullable(d.Tokens, sub.Tokens),
		RequiredRatio: DiffNullable(d.RequiredRatio, sub.RequiredRatio),
		AvgSeedtime:   DiffNullable(d.AvgSeedtime, sub.AvgSeedtime),
	}
	return delta
}

func Diff[T Number](val1, val2 *T) *T {
	if val1 == nil {
		return nil
	}
	if val2 == nil {
		return val1
	}
	res := *val1 - *val2
	return &res
}

func (d *DataPoint) Delta(sub DataPoint) DataPoint {
	delta := DataPoint{
		Upload:        Diff(d.Upload, sub.Upload),
		Download:      Diff(d.Download, sub.Download),
		BonusPoints:   Diff(d.BonusPoints, sub.BonusPoints),
		Seeding:       Diff(d.Seeding, sub.Seeding),
		Seedsize:      Diff(d.Seedsize, sub.Seedsize),
		Uploads:       Diff(d.Uploads, sub.Uploads),
		Snatched:      Diff(d.Snatched, sub.Snatched),
		Tokens:        Diff(d.Tokens, sub.Tokens),
		RequiredRatio: Diff(d.RequiredRatio, sub.RequiredRatio),
		AvgSeedtime:   Diff(d.AvgSeedtime, sub.AvgSeedtime),
	}
	return delta
}

type DataPointRepository interface {
	GetByPK(ctx context.Context, trackerSlug string, time time.Time, source DataSource) (*DataPoint, error)
	List(ctx context.Context, filter DataPointFilter) ([]*DataPoint, error)
	GetBackfilledDataPoint(ctx context.Context, trackerSlug string, filter DataPointFilter) (*DataPoint, error)
	Create(ctx context.Context, dp *DataPoint) error
	Delete(ctx context.Context, trackerSlug string, time time.Time, source DataSource) error
	Update(ctx context.Context, dp *DataPoint) error
	Count(ctx context.Context, filter DataPointFilter) (int, error)
	GetTrackerLastSync(ctx context.Context, trackerSlug string) (map[DataSource]time.Time, error)
	GetTrackersLastSync(ctx context.Context) (map[string]map[DataSource]time.Time, error)
	BulkClearFields(ctx context.Context, points []DataPoint, fields []string) (int, error)
	BulkSetSource(ctx context.Context, points []DataPoint, source DataSource) (int, error)
	BulkDelete(ctx context.Context, points []DataPoint) (int, error)
}

func CheckValidTimePeriod(resolution string) error {
	switch resolution {
	case "raw", "1h", "6h", "1d", "1w", "1m", "all":
	default:
		return fmt.Errorf("invalid resolution")
	}
	return nil
}

var DataFields = map[string]bool{
	"upload":           true,
	"download":         true,
	"bonus_points":     true,
	"seeding":          true,
	"seedsize":         true,
	"uploads":          true,
	"snatched":         true,
	"tokens":           true,
	"required_ratio":   true,
	"average_seedtime": true,
}

func CheckFieldValid(fields []string) error {
	for _, field := range fields {
		if _, isOk := DataFields[field]; !isOk {
			return fmt.Errorf("incorrect field %s: %w", field, ErrBadRequest)
		}
	}
	return nil
}

type DataPointFilter struct {
	From          time.Time
	To            time.Time
	Resolution    string
	Limit         int
	Offset        int
	Order         string
	DataSource    DataSource
	ContainsField []string
	MissingField  []string
	TrackerSlug   *string
}

func NewDataPointFilter() DataPointFilter {
	return DataPointFilter{
		Order: "DESC",
		To:    time.Now().UTC(),
	}
}

func (f *DataPointFilter) Validate() error {
	if !f.From.IsZero() && !f.To.IsZero() && f.From.Sub(f.To) > 0 {
		return fmt.Errorf("from must be before to")
	}
	err := CheckValidTimePeriod(f.Resolution)
	if err != nil {
		return err
	}
	if f.Order != "DESC" && f.Order != "ASC" {
		return fmt.Errorf("incorrect order string")
	}
	if f.DataSource != "" && f.DataSource != APISource && f.DataSource != QuiSource && f.DataSource != UserscriptSource {
		return fmt.Errorf("incorrect source value")
	}
	if err := CheckFieldValid(f.ContainsField); err != nil {
		return err
	}
	if err := CheckFieldValid(f.MissingField); err != nil {
		return err
	}
	if f.Offset < 0 {
		return fmt.Errorf("offset must be > 0, got %d: %w", f.Offset, ErrBadRequest)
	}
	if f.Limit < 0 {
		return fmt.Errorf("offset and limit must be > 0, got %d: %w", f.Limit, ErrBadRequest)
	}
	if f.Offset > 0 && f.Limit == 0 {
		return fmt.Errorf("offset must be occumpanied by limit: %w", ErrBadRequest)
	}
	return nil
}

func ResolutionAutoToPeriod(from time.Time, to time.Time) string {
	duration := to.Sub(from) / time.Hour
	if duration <= 24 {
		return "raw"
	}
	if duration <= 24*7 {
		return "6h"
	}
	if duration <= 24*30 {
		return "1d"
	}
	if duration <= 24*180 {
		return "1w"
	}
	if duration <= 24*365*2 {
		return "1m"
	}
	return "1m"
}

func (d *DataPoint) PK() DataPK {
	return DataPK{
		TrackerSlug: d.TrackerSlug,
		Timestamp:   d.Timestamp,
		DataSource:  d.DataSource,
	}
}

type DataPK struct {
	TrackerSlug string     `json:"tracker_slug"`
	Timestamp   time.Time  `json:"timestamp"`
	DataSource  DataSource `json:"source"`
}

func ToDataPoints(dpks []DataPK) []DataPoint {
	dps := make([]DataPoint, len(dpks))
	for i, d := range dpks {
		dps[i] = DataPoint{
			TrackerSlug: d.TrackerSlug,
			Timestamp:   d.Timestamp,
			DataSource:  d.DataSource,
		}
	}
	return dps
}
