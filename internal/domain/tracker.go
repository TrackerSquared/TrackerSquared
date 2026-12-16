package domain

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
)

type TrackerFinder interface {
	GetTracker(ctx context.Context, slug string) (*Tracker, error)
}

type Tracker struct {
	Slug       string      `json:"slug"`
	Name       string      `json:"name"`
	URL        string      `json:"url"`
	JoinDate   *time.Time  `json:"join_date"`
	IsActive   bool        `json:"is_active"`
	LastSync   time.Time   `json:"last_sync"`
	CreatedAt  time.Time   `json:"created_at"`
	Join       Join        `json:"join"`
	GroupEvent *GroupEvent `json:"last_group_event,omitempty"`
	Definition Definition  `json:"definition"`
}

type JoinMethod string

const (
	InviteJoin      JoinMethod = "invite"
	RecruitmentJoin JoinMethod = "recruitment"
	InterviewJoin   JoinMethod = "interview"
	OpenSignupJoin  JoinMethod = "open_signup"
	OtherJoin       JoinMethod = "other"
)

func (m JoinMethod) Validate() bool {
	return m == InviteJoin || m == RecruitmentJoin || m == InterviewJoin || m == OpenSignupJoin || m == OtherJoin
}

type Join struct {
	Method *JoinMethod `json:"method"`
	From   *string     `json:"from"`
	Note   *string     `json:"note"`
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
	if t.Join.Method != nil && !t.Join.Method.Validate() {
		return fmt.Errorf("unknown join method %q", *t.Join.Method)
	}
	if t.Join.From != nil {
		if t.Join.Method == nil || (*t.Join.Method != InviteJoin && *t.Join.Method != RecruitmentJoin) {
			return fmt.Errorf("join from is only allowed with the invite or recruitment join method")
		}
		if !ValidSlugRegex.MatchString(*t.Join.From) {
			return fmt.Errorf("malformed join from slug")
		}
		if *t.Join.From == t.Slug {
			return fmt.Errorf("tracker cannot be joined from itself")
		}
	}
	if t.Join.Note != nil && *t.Join.Note == "" {
		return fmt.Errorf("join note must not be blank")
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

func (t *Tracker) MarshalJSON() ([]byte, error) {
	type tracker Tracker
	activeUnlocks := []UnlockType{}
	if current, err := t.CurrentGroup(); err == nil {
		for _, g := range t.Definition.UserGroups {
			if !IsGroupEqualOrBetter(g, current) {
				continue
			}
			for _, u := range g.Unlocks {
				if !slices.Contains(activeUnlocks, u.Type) {
					activeUnlocks = append(activeUnlocks, u.Type)
				}
			}
		}
	}
	slices.Sort(activeUnlocks)
	return json.Marshal(&struct {
		*tracker
		ActiveUnlocks []UnlockType `json:"active_unlocks"`
	}{
		tracker:       (*tracker)(t),
		ActiveUnlocks: activeUnlocks,
	})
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
		Duration:    duration,
		PeriodStart: previous.Timestamp,
		PeriodEnd:   current.Timestamp,
		Current:     current.ToStats(),
		Previous:    previous.ToStats(),
		Delta:       delta.ToStats(),
	}
}

type TrackerRepository interface {
	GetBySlug(ctx context.Context, slug string) (*Tracker, error)
	Create(ctx context.Context, tracker *Tracker) error
	Update(ctx context.Context, tracker *Tracker) error
	UpdateLastSync(ctx context.Context, slug string, lastSync time.Time) error
	List(ctx context.Context) ([]*Tracker, error)
	ListBySlugs(ctx context.Context, slugs []string) ([]*Tracker, error)
	Delete(ctx context.Context, slug string) error
}
