package fetch

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// upstream is a fake resource whose body (and so its etag) the test can change.
// It answers 304 when If-None-Match matches, or fails with status when set.
type upstream struct {
	mu       sync.Mutex
	body     string
	status   int
	requests atomic.Int64
	lastINM  string
	srv      *httptest.Server
}

func newUpstream(t *testing.T, body string) *upstream {
	t.Helper()
	u := &upstream{body: body}
	u.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u.requests.Add(1)
		u.mu.Lock()
		defer u.mu.Unlock()
		u.lastINM = r.Header.Get("If-None-Match")
		if u.status != 0 {
			w.WriteHeader(u.status)
			return
		}
		etag := fmt.Sprintf("%q", u.body)
		w.Header().Set("ETag", etag)
		if u.lastINM == etag {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		w.Write([]byte(u.body))
	}))
	t.Cleanup(u.srv.Close)
	return u
}

func (u *upstream) set(body string, status int) {
	u.mu.Lock()
	defer u.mu.Unlock()
	u.body, u.status = body, status
}

func (u *upstream) ifNoneMatch() string {
	u.mu.Lock()
	defer u.mu.Unlock()
	return u.lastINM
}

// replace stores the body as the new value.
func replace(_ string, b []byte) (string, error) { return string(b), nil }

// Refreshing is the caller's work (the version job): Get only ever reads.
func TestCacherGetNeverFetches(t *testing.T) {
	u := newUpstream(t, "remote")
	c := NewCacher(u.srv.URL, 0, "initial", replace)

	for range 3 {
		got, err := c.Get(t.Context())
		if err != nil {
			t.Fatalf("Get: %v", err)
		}
		if got != "initial" {
			t.Errorf("Get = %q, want the initial value", got)
		}
	}
	if n := u.requests.Load(); n != 0 {
		t.Errorf("requests = %d, want 0", n)
	}
}

func TestCacherFetchWithinCacheTimeMakesNoRequest(t *testing.T) {
	u := newUpstream(t, "remote")
	c := NewCacher(u.srv.URL, time.Hour, "initial", replace)
	if _, err := c.Fetch(t.Context()); err != nil {
		t.Fatalf("Fetch: %v", err)
	}

	u.set("newer", 0)
	changed, err := c.Fetch(t.Context())
	if err != nil {
		t.Fatalf("Fetch: %v", err)
	}
	if changed {
		t.Error("changed = true, want false within the cache time")
	}
	if n := u.requests.Load(); n != 1 {
		t.Errorf("requests = %d, want 1", n)
	}
	if got, _ := c.Get(t.Context()); got != "remote" {
		t.Errorf("Get = %q, want %q", got, "remote")
	}
}

// ForceFetch is for a user asking: it goes to the upstream however recent the last fetch.
func TestCacherForceFetchIgnoresCacheTime(t *testing.T) {
	u := newUpstream(t, "remote")
	c := NewCacher(u.srv.URL, time.Hour, "initial", replace)
	if _, err := c.Fetch(t.Context()); err != nil {
		t.Fatalf("Fetch: %v", err)
	}

	u.set("newer", 0)
	changed, err := c.ForceFetch(t.Context())
	if err != nil {
		t.Fatalf("ForceFetch: %v", err)
	}
	if !changed {
		t.Error("changed = false, want true")
	}
	if got, _ := c.Get(t.Context()); got != "newer" {
		t.Errorf("Get = %q, want %q", got, "newer")
	}
}

// Forcing still sends the etag, so an unchanged upstream costs a 304 and keeps the value.
func TestCacherForceFetchUnchangedSendsEtag(t *testing.T) {
	u := newUpstream(t, "remote")
	c := NewCacher(u.srv.URL, time.Hour, "initial", replace)
	if _, err := c.Fetch(t.Context()); err != nil {
		t.Fatalf("Fetch: %v", err)
	}

	changed, err := c.ForceFetch(t.Context())
	if err != nil {
		t.Fatalf("ForceFetch: %v", err)
	}
	if changed {
		t.Error("changed = true, want false for an unchanged upstream")
	}
	if got := u.ifNoneMatch(); got != fmt.Sprintf("%q", "remote") {
		t.Errorf("If-None-Match = %q, want the stored etag", got)
	}
	if got, _ := c.Get(t.Context()); got != "remote" {
		t.Errorf("Get = %q, want %q", got, "remote")
	}
}

// A forced fetch counts as a check: an automatic Fetch straight after makes no request.
func TestCacherForceFetchRestartsCacheTime(t *testing.T) {
	u := newUpstream(t, "remote")
	c := NewCacher(u.srv.URL, time.Hour, "initial", replace)
	if _, err := c.ForceFetch(t.Context()); err != nil {
		t.Fatalf("ForceFetch: %v", err)
	}
	if _, err := c.Fetch(t.Context()); err != nil {
		t.Fatalf("Fetch: %v", err)
	}
	if n := u.requests.Load(); n != 1 {
		t.Errorf("requests = %d, want 1", n)
	}
}

func TestCacherFetchReportsChanges(t *testing.T) {
	u := newUpstream(t, "v1")
	c := NewCacher(u.srv.URL, 0, "initial", replace)

	changed, err := c.Fetch(t.Context())
	if err != nil || !changed {
		t.Fatalf("first Fetch = %v, %v; want true, nil", changed, err)
	}

	// unchanged upstream: the stored etag is sent and the 304 keeps the value
	changed, err = c.Fetch(t.Context())
	if err != nil || changed {
		t.Fatalf("unchanged Fetch = %v, %v; want false, nil", changed, err)
	}
	if got := u.ifNoneMatch(); got != `"v1"` {
		t.Errorf("If-None-Match = %q, want %q", got, `"v1"`)
	}
	if got, _ := c.Get(t.Context()); got != "v1" {
		t.Errorf("Get after 304 = %q, want %q", got, "v1")
	}

	u.set("v2", 0)
	changed, err = c.Fetch(t.Context())
	if err != nil || !changed {
		t.Fatalf("changed Fetch = %v, %v; want true, nil", changed, err)
	}
	if got, _ := c.Get(t.Context()); got != "v2" {
		t.Errorf("Get = %q, want %q", got, "v2")
	}
}

func TestCacherParserGetsCurrentValue(t *testing.T) {
	u := newUpstream(t, "b")
	c := NewCacher(u.srv.URL, 0, "a", func(cur string, b []byte) (string, error) {
		return cur + string(b), nil
	})
	if _, err := c.Fetch(t.Context()); err != nil {
		t.Fatalf("Fetch: %v", err)
	}
	if got, _ := c.Get(t.Context()); got != "ab" {
		t.Errorf("Get = %q, want %q", got, "ab")
	}
}

// A body that fails to parse keeps the old value and is not remembered, so the
// next fetch downloads it again instead of getting a 304.
func TestCacherParseErrorKeepsValueAndRetries(t *testing.T) {
	u := newUpstream(t, "bad")
	parseErr := errors.New("bad body")
	c := NewCacher(u.srv.URL, 0, "initial", func(cur string, b []byte) (string, error) {
		if string(b) == "bad" {
			return "", parseErr
		}
		return string(b), nil
	})

	changed, err := c.Fetch(t.Context())
	if !errors.Is(err, parseErr) {
		t.Errorf("Fetch err = %v, want the parse error", err)
	}
	if changed {
		t.Error("changed = true, want false when parsing fails")
	}
	if got, _ := c.Get(t.Context()); got != "initial" {
		t.Errorf("Get = %q, want the initial value", got)
	}

	if _, err := c.Fetch(t.Context()); !errors.Is(err, parseErr) {
		t.Errorf("second Fetch err = %v, want the parse error again", err)
	}
	if got := u.ifNoneMatch(); got != "" {
		t.Errorf("If-None-Match = %q, want none: the bad body's etag must not be stored", got)
	}
}

func TestCacherFetchUpstreamErrorKeepsValue(t *testing.T) {
	u := newUpstream(t, "v1")
	c := NewCacher(u.srv.URL, 0, "initial", replace)
	if _, err := c.Fetch(t.Context()); err != nil {
		t.Fatalf("Fetch: %v", err)
	}

	u.set("v1", http.StatusBadGateway)
	changed, err := c.Fetch(t.Context())
	if err == nil {
		t.Error("Fetch: expected the upstream error")
	}
	if changed {
		t.Error("changed = true, want false on error")
	}
	if got, _ := c.Get(t.Context()); got != "v1" {
		t.Errorf("Get = %q, want %q", got, "v1")
	}
}

func TestCacherFetchCancelledContext(t *testing.T) {
	u := newUpstream(t, "v1")
	c := NewCacher(u.srv.URL, 0, "initial", replace)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()

	if _, err := c.Fetch(ctx); !errors.Is(err, context.Canceled) {
		t.Errorf("Fetch err = %v, want context.Canceled", err)
	}
}

// Run with -race: Get and Fetch from many goroutines must neither race nor deadlock.
func TestCacherConcurrentGetAndFetch(t *testing.T) {
	u := newUpstream(t, "v1")
	c := NewCacher(u.srv.URL, 0, "initial", replace)

	done := make(chan struct{})
	go func() {
		defer close(done)
		var wg sync.WaitGroup
		for i := range 20 {
			wg.Go(func() {
				if i%2 == 0 {
					c.Get(t.Context())
				} else {
					c.Fetch(t.Context())
				}
			})
		}
		wg.Wait()
	}()

	select {
	case <-done:
	case <-time.After(10 * time.Second):
		t.Fatal("concurrent Get/Fetch did not finish: deadlock")
	}
}

func TestStaticData(t *testing.T) {
	s := NewStaticData("fixed")
	var f Fetcher[string] = s

	changed, err := f.Fetch(t.Context())
	if err != nil || changed {
		t.Errorf("Fetch = %v, %v; want false, nil", changed, err)
	}
	changed, err = f.ForceFetch(t.Context())
	if err != nil || changed {
		t.Errorf("ForceFetch = %v, %v; want false, nil", changed, err)
	}
	got, err := f.Get(t.Context())
	if err != nil || got != "fixed" {
		t.Errorf("Get = %q, %v; want %q, nil", got, err, "fixed")
	}
}
