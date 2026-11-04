package service

import (
	"context"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/qui"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/tracker"
	"net/http"
	"time"
)

type ClientFactory struct {
	registry   *tracker.Registry
	httpClient *http.Client
	quiService *QuiService
}

func NewClientFactory(
	registry *tracker.Registry,
	limit time.Duration,
	quiService *QuiService,
) *ClientFactory {
	return &ClientFactory{
		registry: registry,
		httpClient: &http.Client{
			Transport: NewRateLimitedTransport(limit),
			Timeout:   30 * time.Second,
		},
		quiService: quiService,
	}
}

func (f *ClientFactory) GetTrackerClient(t *domain.Tracker, creds *domain.Credentials) (*tracker.Client, error) {
	if creds.IsZero() {
		return nil, fmt.Errorf("missing credentials %w", domain.ErrNotConfigured)
	}
	if def, found := f.registry.Find(t.URL, t.Slug); found && len(def.GetSteps()) > 0 {
		return tracker.NewClient(f.httpClient, t.URL, def, creds), nil
	}
	return nil, domain.ErrTrackerNotDefined
}

func (f *ClientFactory) GetQuiClient(ctx context.Context, trackerID int64) (domain.StatsFetcher, error) {
	quiTracker, err := f.quiService.GetTrackerQui(ctx, trackerID)
	if err != nil {
		return nil, err
	} else if quiTracker != nil {
		return qui.NewClient(f.quiService.GetQui(), *quiTracker), nil
	}
	return nil, fmt.Errorf("couldn't get qui")
}
