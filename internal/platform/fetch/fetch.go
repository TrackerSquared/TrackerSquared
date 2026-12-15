// Package fetch downloads remote resources over HTTP, using ETags to skip
// downloads when the resource has not changed since the last fetch.
package fetch

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type Fetcher[T any] interface {
	Fetch(ctx context.Context) (bool, error)
	ForceFetch(ctx context.Context) (bool, error)
	Get(ctx context.Context) (T, error)
}

type RemoteData struct {
	ETag string
	Data []byte
}

func FetchIfChanged(ctx context.Context, reqURL, ETag string) (RemoteData, bool, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return RemoteData{}, false, err
	}

	if ETag != "" {
		req.Header.Add("If-None-Match", ETag)
	}

	c := http.Client{
		Timeout: 60 * time.Second,
	}

	resp, err := c.Do(req)
	if err != nil {
		return RemoteData{}, false, fmt.Errorf("%w: %w", domain.ErrUpstreamUnreachable, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		return RemoteData{}, false, fmt.Errorf("%w: response rejected with status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}
	if resp.StatusCode == http.StatusNotModified {
		return RemoteData{}, false, nil
	} else if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return RemoteData{}, false, fmt.Errorf("%w: status %d", domain.ErrUpstreamUnreachable, resp.StatusCode)
	}
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return RemoteData{}, false, err
	}

	return RemoteData{
		ETag: resp.Header.Get("etag"),
		Data: data,
	}, true, nil
}
