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

func (c *Client) FetchStats(ctx context.Context) (*domain.TrackerData, []domain.ResponseWarning, error) {
	groups, err := c.qui.GetGroups(ctx)
	if err != nil {
		return nil, nil, err
	}
	group, ok := groups[c.quiTracker.GroupName]
	if !ok {
		return nil, nil, fmt.Errorf("tracker group name (%s) not found, %w", c.quiTracker.GroupName, domain.ErrNotFound)
	}
	data := group.toTrackerData()
	data.KeepFields(c.quiTracker.SyncMetrics...)
	data.DataSource = domain.QuiSource
	return &data, nil, nil
}
