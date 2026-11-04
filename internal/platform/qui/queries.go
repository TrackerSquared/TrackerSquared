package qui

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"time"
)

type instance struct {
	ID int `json:"id"`
}

type trackerTransfers struct {
	PolledAt        time.Time `json:"-"`
	Upload          int64     `json:"uploaded"`
	Download        int64     `json:"downloaded"`
	UploadSession   int64     `json:"uploadedSession"`
	DownloadSession int64     `json:"downloadSession"`
	TotalSize       int64     `json:"totalSize"`
	Count           int       `json:"count"`
}

func (t trackerTransfers) toTrackerData() domain.TrackerData {
	return domain.TrackerData{
		PolledAt: t.PolledAt,
		Upload:   (*units.ByteSize)(&t.Upload),
		Download: (*units.ByteSize)(&t.Download),
		Seedsize: (*units.Seedsize)(&t.TotalSize),
		Seeding:  &t.Count,
	}
}

func (t trackerTransfers) addTo(otherT *trackerTransfers) {
	if t.PolledAt.After(otherT.PolledAt) {
		otherT.PolledAt = t.PolledAt
	}
	otherT.Upload += t.Upload
	otherT.Download += t.Download
	otherT.UploadSession += t.UploadSession
	otherT.DownloadSession += t.DownloadSession
	otherT.TotalSize += t.TotalSize
	otherT.Count += t.Count
}
