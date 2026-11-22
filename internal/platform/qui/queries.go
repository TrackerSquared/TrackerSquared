package qui

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"time"
)

type instance struct {
	ID int `json:"id"`
}

type trackerGroup struct {
	PolledAt  time.Time `json:"-"`
	Group     string    `json:"group"`
	TotalSize int64     `json:"size"`
	Count     int       `json:"torrents"`
}

func (t trackerGroup) toTrackerData() domain.TrackerData {
	return domain.TrackerData{
		PolledAt: t.PolledAt,
		Seedsize: (*units.Seedsize)(&t.TotalSize),
		Seeding:  &t.Count,
	}
}

func (t trackerGroup) addTo(otherT *trackerGroup) {
	if t.PolledAt.After(otherT.PolledAt) {
		otherT.PolledAt = t.PolledAt
	}
	otherT.TotalSize += t.TotalSize
	otherT.Count += t.Count
}
