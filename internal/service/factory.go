package service

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/qui"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/tracker"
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
			CheckRedirect: func(req *http.Request, via []*http.Request) error {
				if len(via) >= 10 {
					return fmt.Errorf("stopped after 10 redirects")
				}
				if req.URL.Host != via[0].URL.Host {
					return fmt.Errorf("redirect from %s to %s blocked", via[0].URL.Host, req.URL.Host)
				}
				return nil
			},
		},
		quiService: quiService,
	}
}

func (f *ClientFactory) GetTrackerClient(t *domain.Tracker, creds *domain.Credentials) (*tracker.Client, error) {
	if creds.IsZero() {
		return nil, fmt.Errorf("missing credentials %w", domain.ErrNotConfigured)
	}
	if def, found := f.registry.Find(t.Slug); found && len(def.GetSteps()) > 0 {
		return tracker.NewClient(f.httpClient, t.URL, def, creds), nil
	}
	return nil, domain.ErrTrackerNotDefined
}

func (f *ClientFactory) NewPreviewClient(baseURL string, def *domain.Definition, creds *domain.Credentials) *tracker.Client {
	return tracker.NewClient(f.httpClient, baseURL, def, creds)
}

func (f *ClientFactory) GetQuiClient(ctx context.Context, trackerSlug string) (domain.StatsFetcher, error) {
	quiTracker, err := f.quiService.GetTrackerQui(ctx, trackerSlug)
	if err != nil {
		return nil, err
	} else if quiTracker != nil {
		return qui.NewClient(f.quiService.GetQui(), *quiTracker), nil
	}
	return nil, fmt.Errorf("couldn't get qui")
}
