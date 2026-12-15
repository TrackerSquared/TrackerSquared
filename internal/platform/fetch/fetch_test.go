package fetch

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// etagServer serves body with the given etag, answering 304 when the request's
// If-None-Match matches it. It records the If-None-Match header it last saw.
func etagServer(t *testing.T, etag string, body []byte, gotIfNoneMatch *string) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if gotIfNoneMatch != nil {
			*gotIfNoneMatch = r.Header.Get("If-None-Match")
		}
		w.Header().Set("ETag", etag)
		if r.Header.Get("If-None-Match") == etag {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		w.Write(body)
	}))
	t.Cleanup(srv.Close)
	return srv
}

func statusServer(t *testing.T, status int) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(status)
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestFetchIfChanged_NewContentReportsChanged(t *testing.T) {
	body := []byte(`{"hello":"world"}`)
	srv := etagServer(t, `"v2"`, body, nil)

	data, changed, err := FetchIfChanged(t.Context(), srv.URL, `"v1"`)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !changed {
		t.Errorf("changed = false, want true when the server returns new content")
	}
	if !bytes.Equal(data.Data, body) {
		t.Errorf("data = %q, want %q", data.Data, body)
	}
	if data.ETag != `"v2"` {
		t.Errorf("etag = %q, want %q", data.ETag, `"v2"`)
	}
}

func TestFetchIfChanged_NoEtagFetchesContent(t *testing.T) {
	body := []byte("first fetch")
	srv := etagServer(t, `"v1"`, body, nil)

	data, changed, err := FetchIfChanged(t.Context(), srv.URL, "")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !changed {
		t.Errorf("changed = false, want true on a first fetch")
	}
	if !bytes.Equal(data.Data, body) {
		t.Errorf("data = %q, want %q", data.Data, body)
	}
	if data.ETag != `"v1"` {
		t.Errorf("etag = %q, want %q", data.ETag, `"v1"`)
	}
}

func TestFetchIfChanged_SendsIfNoneMatch(t *testing.T) {
	var got string
	srv := etagServer(t, `"v2"`, []byte("x"), &got)

	if _, _, err := FetchIfChanged(t.Context(), srv.URL, `"v1"`); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got != `"v1"` {
		t.Errorf("If-None-Match = %q, want %q", got, `"v1"`)
	}
}

func TestFetchIfChanged_NoEtagSendsNoIfNoneMatch(t *testing.T) {
	sawHeader := false
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, sawHeader = r.Header["If-None-Match"]
		w.Write([]byte("x"))
	}))
	t.Cleanup(srv.Close)

	if _, _, err := FetchIfChanged(t.Context(), srv.URL, ""); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if sawHeader {
		t.Error("If-None-Match was sent without an etag")
	}
}

func TestFetchIfChanged_CancelledContextIsError(t *testing.T) {
	srv := etagServer(t, `"v1"`, []byte("x"), nil)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()

	if _, _, err := FetchIfChanged(ctx, srv.URL, ""); !errors.Is(err, context.Canceled) {
		t.Errorf("err = %v, want context.Canceled", err)
	}
}

func TestFetchIfChanged_NotModifiedReportsUnchanged(t *testing.T) {
	srv := etagServer(t, `"v1"`, []byte("should not be read"), nil)

	data, changed, err := FetchIfChanged(t.Context(), srv.URL, `"v1"`)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if changed {
		t.Errorf("changed = true, want false on 304 Not Modified")
	}
	if len(data.Data) != 0 {
		t.Errorf("data = %q, want empty on 304", data.Data)
	}
}

func TestFetchIfChanged_RejectedIsUpstreamUnreachable(t *testing.T) {
	for _, status := range []int{http.StatusUnauthorized, http.StatusForbidden} {
		t.Run(http.StatusText(status), func(t *testing.T) {
			srv := statusServer(t, status)

			_, changed, err := FetchIfChanged(t.Context(), srv.URL, "")
			if !errors.Is(err, domain.ErrUpstreamUnreachable) {
				t.Errorf("err = %v, want ErrUpstreamUnreachable for status %d", err, status)
			}
			if changed {
				t.Errorf("changed = true, want false on error")
			}
		})
	}
}

func TestFetchIfChanged_ServerErrorIsUpstreamUnreachable(t *testing.T) {
	for _, status := range []int{http.StatusNotFound, http.StatusInternalServerError, http.StatusBadGateway} {
		t.Run(http.StatusText(status), func(t *testing.T) {
			srv := statusServer(t, status)

			_, changed, err := FetchIfChanged(t.Context(), srv.URL, "")
			if !errors.Is(err, domain.ErrUpstreamUnreachable) {
				t.Errorf("err = %v, want ErrUpstreamUnreachable", err)
			}
			if changed {
				t.Errorf("changed = true, want false on error")
			}
		})
	}
}

func TestFetchIfChanged_BadURLIsError(t *testing.T) {
	if _, _, err := FetchIfChanged(t.Context(), "://not a url", ""); err == nil {
		t.Fatal("expected an error for a malformed URL")
	}
}

func TestFetchIfChanged_UnreachableHostIsUpstreamUnreachable(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	url := srv.URL
	srv.Close()

	if _, _, err := FetchIfChanged(t.Context(), url, ""); !errors.Is(err, domain.ErrUpstreamUnreachable) {
		t.Errorf("err = %v, want ErrUpstreamUnreachable when the host is unreachable", err)
	}
}
