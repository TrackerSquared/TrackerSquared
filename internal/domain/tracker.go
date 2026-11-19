package domain

import (
	"context"
	"fmt"
	"regexp"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

type TrackerFinder interface {
	GetTracker(ctx context.Context, trackerID string) (*Tracker, error)
	GetTrackerByID(ctx context.Context, trackerID int64) (*Tracker, error)
	GetID(ctx context.Context, trackerID string) (int64, error)
	GetIDsFromSlugs(ctx context.Context, slugs []string) ([]int64, error)
}

type Tracker struct {
	ID         int64       `json:"id"`
	Name       string      `json:"name"`
	URL        string      `json:"url"`
	Slug       string      `json:"slug"`
	JoinDate   *time.Time  `json:"join_date"`
	IsActive   bool        `json:"is_active"`
	LastSync   time.Time   `json:"last_sync"`
	GroupEvent *GroupEvent `json:"last_group_event,omitempty"`
	Definition Definition  `json:"definition"`
}

var ValidSlugRegex = regexp.MustCompile(`^[a-z0-9_-]{1,64}$`)

func (t *Tracker) Validate() error {
	if t.Name == "" || t.URL == "" {
		return fmt.Errorf("name and url must not be blank")
	}
	if t.Slug == "" {
		return fmt.Errorf("slug must not be blank")
	}
	if !ValidSlugRegex.MatchString(t.Slug) {
		return fmt.Errorf("malformed slug")
	}
	if t.Slug == "new" {
		return fmt.Errorf("slug cannot equal new")
	}
	return nil
}

func (t *Tracker) CurrentGroup() (UserGroup, error) {
	if t.GroupEvent == nil {
		return UserGroup{}, ErrNotFound
	}
	to := t.GroupEvent.ToGroup
	return t.Definition.FindGroup(to)
}

func (t *Tracker) HasUnlock(unlock UnlockType) bool {
	current, err := t.CurrentGroup()
	if err != nil {
		return false
	}
	for _, g := range GetLowestUnlockPerTrack(unlock, t.Definition.UserGroups) {
		if IsGroupEqualOrBetter(g, current) {
			return true
		}
	}
	return false
}

type Stats struct {
	Upload        *int64   `json:"upload"`
	Download      *int64   `json:"download"`
	BonusPoints   *float64 `json:"bonus_points"`
	Seeding       *int     `json:"seeding"`
	Seedsize      *int64   `json:"seedsize"`
	Uploads       *int     `json:"uploads"`
	Snatched      *int     `json:"snatched"`
	Tokens        *int     `json:"tokens"`
	RequiredRatio *float64 `json:"required_ratio"`
	AvgSeedtime   *int64   `json:"average_seedtime"`
}

type TrackerStats struct {
	TrackerID   int64         `json:"tracker_id"`
	Duration    time.Duration `json:"duration"`
	PeriodStart time.Time     `json:"start"`
	PeriodEnd   time.Time     `json:"end"`
	Current     Stats         `json:"current"`
	Previous    Stats         `json:"previous"`
	Delta       Stats         `json:"delta"`
}

type TrackerWithStats struct {
	Tracker       *Tracker       `json:"tracker"`
	Stats         *TrackerStats  `json:"stats"`
	CustomMetrics map[string]any `json:"custom_metrics,omitempty"`
	Sources       []*Source      `json:"sources"`
}

type Number interface {
	int | int64 | float64 | units.ByteSize | units.Duration | units.Seedsize
}

func (d *DataPoint) ToStats() Stats {
	return Stats{
		Upload:        d.Upload,
		Download:      d.Download,
		BonusPoints:   d.BonusPoints,
		Seeding:       d.Seeding,
		Seedsize:      d.Seedsize,
		Uploads:       d.Uploads,
		Snatched:      d.Snatched,
		Tokens:        d.Tokens,
		RequiredRatio: d.RequiredRatio,
		AvgSeedtime:   d.AvgSeedtime,
	}
}

func ToStats(current *DataPoint, previous *DataPoint, duration time.Duration) *TrackerStats {
	if previous == nil {
		previous = current
	}
	delta := current.DeltaNil(*previous)
	return &TrackerStats{
		TrackerID:   current.TrackerID,
		Duration:    duration,
		PeriodStart: previous.Timestamp,
		PeriodEnd:   current.Timestamp,
		Current:     current.ToStats(),
		Previous:    previous.ToStats(),
		Delta:       delta.ToStats(),
	}
}

type TrackerRepository interface {
	GetByID(ctx context.Context, id int64) (*Tracker, error)
	GetBySlug(ctx context.Context, slug string) (*Tracker, error)
	Create(ctx context.Context, tracker *Tracker) error
	Update(ctx context.Context, tracker *Tracker) error
	UpdateLastSync(ctx context.Context, trackerID int64, lastSync time.Time) error
	List(ctx context.Context) ([]*Tracker, error)
	ListByIDs(ctx context.Context, ids []int64) ([]*Tracker, error)
	Delete(ctx context.Context, id int64) error
}
