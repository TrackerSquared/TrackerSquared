// Package qui reads per-tracker transfer statistics from qui, a web UI for
// qBittorrent.
package qui

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

const cacheTime = time.Minute * 15

type Qui struct {
	url        string
	apiKey     string
	httpClient *http.Client
	clientMu   sync.RWMutex
	cacheMu    sync.RWMutex
	cache      dataCache
	credCount  int
}

type dataCache struct {
	UpdatedAt time.Time
	Data      map[string]trackerTransfers
}

func NewQui(url string, apiKey string) *Qui {
	return &Qui{
		url:        url,
		apiKey:     apiKey,
		httpClient: &http.Client{Timeout: 10 * time.Second},
	}
}

func (p *Qui) NewCredentials(url, apiKey string) {
	p.cacheMu.Lock()
	p.cache.Data = nil
	p.cache.UpdatedAt = time.Time{}
	p.credCount += 1

	p.clientMu.Lock()
	defer p.clientMu.Unlock()
	p.url = url
	p.apiKey = apiKey

	p.cacheMu.Unlock()
}

func (p *Qui) creds() (string, string, error) {
	p.clientMu.RLock()
	defer p.clientMu.RUnlock()
	if p.url == "" || p.apiKey == "" {
		return "", "", fmt.Errorf("qui missing credentials: %w", domain.ErrNotConfigured)
	}
	return p.url, p.apiKey, nil
}

func (p *Qui) GetTrackerURLs(ctx context.Context) (map[string][]string, error) {
	url, apiKey, err := p.creds()
	if err != nil {
		return nil, err
	}

	reqURL := fmt.Sprintf("%s/api/tracker-customizations", url)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return nil, err
	}

	req.Header.Add("Content-Type", "application/json")
	req.Header.Add("X-Api-Key", apiKey)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		slog.Error("credentials rejected by Qui")
		return nil, domain.ErrInvalidCredentials
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		slog.Error("unexpected response code", "error", err)
		return nil, fmt.Errorf("%w: status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}

	var data []struct {
		ID              int      `json:"id"`
		Name            string   `json:"displayName"`
		Domains         []string `json:"domains"`
		IncludedInStats []string `json:"includedInStats"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&data); err != nil {
		return nil, err
	}

	urls := map[string][]string{}
	for _, d := range data {
		if len(d.Domains) < 1 {
			continue
		}
		urls[d.Name] = d.Domains
	}

	return urls, nil
}

func (p *Qui) getInstanceTransfers(ctx context.Context, instanceID int) (map[string]trackerTransfers, error) {
	url, apiKey, err := p.creds()
	if err != nil {
		return nil, err
	}

	reqURL := fmt.Sprintf("%s/api/instances/%d/torrents?page=0&limit=1&sort=added_on&order=desc", url, instanceID)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return nil, err
	}

	req.Header.Add("Content-Type", "application/json")
	req.Header.Add("X-Api-Key", apiKey)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		slog.Error("credentials rejected by Qui")
		return nil, domain.ErrInvalidCredentials
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		slog.Error("unexpected response code", "error", err)
		return nil, fmt.Errorf("%w: status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}

	var data struct {
		Counts struct {
			Data map[string]trackerTransfers `json:"trackerTransfers"`
		} `json:"counts"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&data); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	transfers := make(map[string]trackerTransfers, len(data.Counts.Data))
	for k, v := range data.Counts.Data {
		v.PolledAt = now
		transfers[k] = v
	}
	return transfers, nil
}

func (p *Qui) GetTrackerTransfers(ctx context.Context) (map[string]trackerTransfers, error) {
	p.cacheMu.RLock()
	credCounter := p.credCount
	if time.Now().UTC().Before(p.cache.UpdatedAt.Add(cacheTime)) {
		defer p.cacheMu.RUnlock()
		return p.cache.Data, nil
	}
	p.cacheMu.RUnlock()
	instances, err := p.GetInstances(ctx)
	if err != nil {
		return nil, err
	}

	transfers := map[string]trackerTransfers{}
	for _, i := range instances {
		data, err := p.getInstanceTransfers(ctx, i)
		if err != nil {
			return nil, err
		}
		for k, v := range data {
			if transfer, isOk := transfers[k]; isOk {
				v.addTo(&transfer)
				transfers[k] = transfer
			} else {
				transfers[k] = v
			}
		}
	}

	p.cacheMu.Lock()
	currentCredCount := p.credCount
	if currentCredCount != credCounter {
		p.cacheMu.Unlock()
		return p.GetTrackerTransfers(ctx)
	}
	p.cache.Data = transfers
	p.cache.UpdatedAt = time.Now().UTC()
	p.cacheMu.Unlock()

	return transfers, nil
}

func (p *Qui) GetInstances(ctx context.Context) ([]int, error) {
	url, apiKey, err := p.creds()
	if err != nil {
		return nil, err
	}
	reqURL := url + "/api/instances"

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return nil, err
	}

	req.Header.Add("Content-Type", "application/json")
	req.Header.Add("X-Api-Key", apiKey)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		slog.Error("credentials rejected by Qui")
		return nil, domain.ErrInvalidCredentials
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		slog.Error("unexpected response code", "error", err)
		return nil, fmt.Errorf("%w: status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}

	var instances []instance
	if err := json.NewDecoder(resp.Body).Decode(&instances); err != nil {
		return nil, err
	}
	var instanceIDs []int
	for _, i := range instances {
		instanceIDs = append(instanceIDs, i.ID)
	}
	return instanceIDs, nil
}

func (p *Qui) Test(ctx context.Context) error {
	url, apiKey, err := p.creds()
	if err != nil {
		return err
	}
	reqURL := url + "/api/version"

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return err
	}

	req.Header.Add("Content-Type", "application/json")
	req.Header.Add("X-Api-Key", apiKey)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return domain.ErrUpstreamUnreachable
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		slog.Error("credentials rejected by Qui")
		return domain.ErrInvalidCredentials
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		slog.Error("unexpected response code", "error", err)
		return fmt.Errorf("%w: status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}
	return nil
}
