// Package prowlarr is a client for the Prowlarr API.
package prowlarr

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/redact"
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
	return p.do(ctx, http.MethodPut, "/api/v1/indexer/bulk", requestBody, nil)
}

func (p *Prowlarr) GetIndexer(ctx context.Context, indexerID int64) (*domain.Indexer, error) {
	var indexer domain.Indexer
	err := p.do(ctx, http.MethodGet, fmt.Sprintf("/api/v1/indexer/%d", indexerID), nil, &indexer)
	if errors.Is(err, errStatusNotFound) {
		return nil, fmt.Errorf("indexer not found: %w", domain.ErrNotFound)
	}
	if err != nil {
		return nil, err
	}
	return &indexer, nil
}

func (p *Prowlarr) GetIndexers(ctx context.Context) ([]domain.Indexer, error) {
	var indexers []domain.Indexer
	if err := p.do(ctx, http.MethodGet, "/api/v1/indexer", nil, &indexers); err != nil {
		return nil, err
	}
	return indexers, nil
}

func (p *Prowlarr) GetIndexersFromTrackerID(ctx context.Context, indexerIDs []int64) (domain.IndexerWithFailedIDs, error) {
	indexers := domain.IndexerWithFailedIDs{Indexers: []*domain.Indexer{}, MissingIDs: []int64{}}
	if len(indexerIDs) == 0 {
		return indexers, nil
	}

	all, err := p.GetIndexers(ctx)
	if err != nil {
		return domain.IndexerWithFailedIDs{}, fmt.Errorf("%w: %w", err, domain.ErrIntegrationFailed)
	}

	byID := make(map[int64]*domain.Indexer, len(all))
	for i := range all {
		byID[all[i].ID] = &all[i]
	}

	for _, pID := range indexerIDs {
		indexer, ok := byID[pID]
		if !ok {
			indexers.MissingIDs = append(indexers.MissingIDs, pID)
			continue
		}
		indexers.Indexers = append(indexers.Indexers, indexer)
	}
	return indexers, nil
}

func (p *Prowlarr) GetIndexersWithCredentials(ctx context.Context) ([]domain.IndexerWithCredentials, error) {
	var indexers []domain.IndexerWithCredentials
	if err := p.do(ctx, http.MethodGet, "/api/v1/indexer", nil, &indexers); err != nil {
		return nil, err
	}
	return indexers, nil
}

func (p *Prowlarr) GetSyncProfiles(ctx context.Context) ([]domain.SyncProfile, error) {
	var profiles []domain.SyncProfile
	if err := p.do(ctx, http.MethodGet, "/api/v1/appprofile", nil, &profiles); err != nil {
		return nil, err
	}
	return profiles, nil
}

func (p *Prowlarr) Version(ctx context.Context, url, apiKey string) (string, error) {
	if p.isUnconfigured() {
		return "", domain.ErrNotConfigured
	}

	var v struct {
		AppName string `json:"appName"`
		Version string `json:"version"`
	}
	if err := p.send(ctx, url, apiKey, http.MethodGet, "/api/v1/system/status", nil, &v); err != nil {
		return "", err
	}
	if v.AppName != "Prowlarr" {
		return "", fmt.Errorf("not a prowlarr status response: %w", domain.ErrResponseUnrecognised)
	}
	return v.Version, nil
}

func (p *Prowlarr) do(ctx context.Context, method, path string, body, out any) error {
	p.mu.RLock()
	baseURL, apiKey := p.url, p.apiKey
	p.mu.RUnlock()

	if baseURL == "" || apiKey == "" {
		return domain.ErrNotConfigured
	}
	return p.send(ctx, baseURL, apiKey, method, path, body, out)
}

func (p *Prowlarr) send(ctx context.Context, baseURL, apiKey, method, path string, body, out any) error {
	var reqBody io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reqBody = bytes.NewReader(b)
	}

	req, err := http.NewRequestWithContext(ctx, method, baseURL+path, reqBody)
	if err != nil {
		return err
	}
	req.Header.Add("Content-Type", "application/json")
	req.Header.Add("X-Api-Key", apiKey)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("%w: %s", domain.ErrUpstreamUnreachable, redact.URLs(err))
	}
	defer resp.Body.Close()

	if err := checkStatus(resp); err != nil {
		return err
	}

	if out == nil {
		return nil
	}
	if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
		return fmt.Errorf("decoding prowlarr response: %s: %w", err, domain.ErrResponseUnrecognised)
	}
	return nil
}

var errStatusNotFound = fmt.Errorf("not found: %w", domain.ErrBadRequest)

func checkStatus(resp *http.Response) error {
	switch {
	case resp.StatusCode >= 200 && resp.StatusCode < 300:
		return nil
	case resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden:
		return domain.ErrInvalidCredentials
	case resp.StatusCode >= 400 && resp.StatusCode < 500:
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		reason := redact.URLs(errors.New(refusalReason(resp.StatusCode, body)))
		if resp.StatusCode == http.StatusNotFound {
			return fmt.Errorf("prowlarr rejected the request: %s: %w", reason, errStatusNotFound)
		}
		return fmt.Errorf("prowlarr rejected the request: %s: %w", reason, domain.ErrBadRequest)
	default:
		return fmt.Errorf("%w: status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}
}

func refusalReason(status int, body []byte) string {
	var failures []struct {
		ErrorMessage string `json:"errorMessage"`
	}
	if json.Unmarshal(body, &failures) == nil {
		var msgs []string
		for _, f := range failures {
			if f.ErrorMessage != "" {
				msgs = append(msgs, f.ErrorMessage)
			}
		}
		if len(msgs) > 0 {
			return strings.Join(msgs, "; ")
		}
	}

	var errObj struct {
		Message string `json:"message"`
	}
	if json.Unmarshal(body, &errObj) == nil && errObj.Message != "" {
		return errObj.Message
	}

	if text := strings.TrimSpace(string(body)); text != "" {
		return text
	}
	return fmt.Sprintf("%d %s", status, http.StatusText(status))
}
