// Package prowlarr is a client for the Prowlarr API.
package prowlarr

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type Prowlarr struct {
	url        string
	apiKey     string
	httpClient *http.Client
	mu         sync.RWMutex
}

func NewProwlarr(url string, apiKey string) *Prowlarr {
	return &Prowlarr{
		url:        url,
		apiKey:     apiKey,
		httpClient: &http.Client{Timeout: 10 * time.Second},
	}
}

func (p *Prowlarr) NewCredentials(url, apiKey string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.url = url
	p.apiKey = apiKey
}

func (p *Prowlarr) isUnconfigured() bool {
	p.mu.RLock()
	defer p.mu.RUnlock()
	return p.url == "" || p.apiKey == ""
}

func (p *Prowlarr) SendBulkRequest(ctx context.Context, requestBody BulkRequestBody) error {
	if p.isUnconfigured() {
		return domain.ErrNotConfigured
	}
	p.mu.RLock()
	defer p.mu.RUnlock()
	reqURL := p.url + "/api/v1/indexer/bulk"

	body, err := json.Marshal(requestBody)
	if err != nil {
		return err
	}

	slog.Info("sending request to prowlarr", "body", body)
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, reqURL, bytes.NewReader(body))
	if err != nil {
		return err
	}

	req.Header.Add("Content-Type", "application/json")
	req.Header.Add("X-Api-Key", p.apiKey)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		slog.Error("credentials rejected by prowlarr")
		return domain.ErrInvalidCredentials
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		slog.Error("unexpected response code", "status", resp.StatusCode)
		return fmt.Errorf("%w: status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}

	return nil
}

func (p *Prowlarr) GetIndexer(ctx context.Context, indexerID int64) (*domain.Indexer, error) {
	if p.isUnconfigured() {
		return nil, domain.ErrNotConfigured
	}
	p.mu.RLock()
	defer p.mu.RUnlock()
	reqURL := fmt.Sprintf("%s/api/v1/indexer/%d", p.url, indexerID)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return nil, err
	}

	req.Header.Add("Content-Type", "application/json")
	req.Header.Add("X-Api-Key", p.apiKey)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		slog.Error("credentials rejected by prowlarr")
		return nil, domain.ErrInvalidCredentials
	}
	if resp.StatusCode == http.StatusNotFound {
		slog.Error("indexer not found", "indexer_id", indexerID)
		return nil, fmt.Errorf("indexer not found: %w", domain.ErrNotFound)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		slog.Error("unexpected response code", "error", err)
		return nil, fmt.Errorf("%w: status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}

	var indexer domain.Indexer
	if err := json.NewDecoder(resp.Body).Decode(&indexer); err != nil {
		return nil, err
	}

	return &indexer, nil
}

func (p *Prowlarr) GetIndexers(ctx context.Context) ([]domain.Indexer, error) {
	if p.isUnconfigured() {
		return nil, domain.ErrNotConfigured
	}
	p.mu.RLock()
	defer p.mu.RUnlock()
	reqURL := p.url + "/api/v1/indexer"

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return nil, err
	}

	req.Header.Add("Content-Type", "application/json")
	req.Header.Add("X-Api-Key", p.apiKey)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		slog.Error("could not query prowlarr", "error", err)
		return nil, domain.ErrUpstreamUnreachable
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		slog.Error("credentials rejected by prowlarr")
		return nil, domain.ErrInvalidCredentials
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		slog.Error("unexpected response code", "error", err)
		return nil, fmt.Errorf("%w: status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}

	var indexers []domain.Indexer
	if err := json.NewDecoder(resp.Body).Decode(&indexers); err != nil {
		return nil, err
	}
	return indexers, nil
}

func (p *Prowlarr) GetIndexersFromTrackerID(ctx context.Context, indexerIDs []int64) (domain.IndexerWithFailedIDs, error) {
	indexers := domain.IndexerWithFailedIDs{Indexers: []*domain.Indexer{}, MissingIDs: []int64{}}
	for _, pID := range indexerIDs {
		indexer, err := p.GetIndexer(ctx, pID)
		if err != nil {
			if errors.Is(err, domain.ErrNotFound) {
				indexers.MissingIDs = append(indexers.MissingIDs, pID)
				continue
			}
			slog.Warn("failed to get prowlarr indexer", "indexer_id", pID, "error", err)
			return domain.IndexerWithFailedIDs{}, fmt.Errorf("%w: %w", err, domain.ErrIntegrationFailed)
		}
		indexers.Indexers = append(indexers.Indexers, indexer)
	}
	return indexers, nil
}

func (p *Prowlarr) GetTrackers(ctx context.Context) ([]*domain.Tracker, []*domain.Credentials, error) {
	if p.isUnconfigured() {
		return nil, nil, domain.ErrNotConfigured
	}
	p.mu.RLock()
	defer p.mu.RUnlock()
	reqURL := p.url + "/api/v1/indexer"

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return nil, nil, err
	}

	req.Header.Add("Content-Type", "application/json")
	req.Header.Add("X-Api-Key", p.apiKey)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		slog.Error("could not query prowlarr", "error", err)
		return nil, nil, domain.ErrUpstreamUnreachable
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		slog.Error("credentials rejected by prowlarr")
		return nil, nil, domain.ErrInvalidCredentials
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		slog.Error("unexpected response code", "error", err)
		return nil, nil, fmt.Errorf("%w: status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}

	var trackersResp []indexerResponse
	if err := json.NewDecoder(resp.Body).Decode(&trackersResp); err != nil {
		return nil, nil, err
	}

	var trackers []*domain.Tracker
	var creds []*domain.Credentials

	for _, tResp := range trackersResp {
		t, c := parseTracker(tResp)
		if t.Name == "" {
			slog.Debug("missing tracker name", "tResp", tResp)
			continue
		}
		if t.URL == "" {
			slog.Debug("missing tracker url", "name", t.Name, "tResp", tResp)
			continue
		}
		if c.APIKey == "" {
			slog.Debug("missing tracker api key", "name", t.Name, "tResp", tResp)
			continue
		}
		trackers = append(trackers, t)
		creds = append(creds, c)
	}
	return trackers, creds, nil
}

func (p *Prowlarr) GetSyncProfiles(ctx context.Context) ([]domain.SyncProfile, error) {
	if p.isUnconfigured() {
		return nil, domain.ErrNotConfigured
	}
	p.mu.RLock()
	defer p.mu.RUnlock()
	reqURL := p.url + "/api/v1/appprofile"

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return nil, err
	}

	req.Header.Add("Content-Type", "application/json")
	req.Header.Add("X-Api-Key", p.apiKey)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		slog.Error("could not query prowlarr", "error", err)
		return nil, domain.ErrUpstreamUnreachable
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		slog.Error("credentials rejected by prowlarr")
		return nil, domain.ErrInvalidCredentials
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		slog.Error("unexpected response code", "error", err)
		return nil, fmt.Errorf("%w: status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}

	var profiles []domain.SyncProfile
	if err := json.NewDecoder(resp.Body).Decode(&profiles); err != nil {
		return nil, err
	}
	return profiles, nil
}
