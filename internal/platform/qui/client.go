package qui

import (
	"context"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type Client struct {
	qui        *Qui
	quiTracker domain.QuiTracker
}

func NewClient(qui *Qui, quiTracker domain.QuiTracker) *Client {
	return &Client{
		qui:        qui,
		quiTracker: quiTracker,
	}
}

func (c *Client) FetchStats(ctx context.Context) (*domain.TrackerData, error) {
	transfers, err := c.qui.GetTrackerTransfers(ctx)
	if err != nil {
		return nil, err
	}
	combined := trackerTransfers{}
	found := 0
	for _, u := range c.quiTracker.TrackerUrls {
		if t, isOk := transfers[u]; isOk {
			t.addTo(&combined)
			found += 1
		}
	}
	if found != len(c.quiTracker.TrackerUrls) {
		return nil, fmt.Errorf("tracker url(s) not found, found: %d, wanted: %d: %w", found, len(c.quiTracker.TrackerUrls), domain.ErrNotFound)
	}
	data := combined.toTrackerData()
	data.KeepFields(c.quiTracker.SyncMetrics...)
	data.DataSource = domain.QuiSource
	return &data, nil
}
