package qui

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// fakeQui serves instances, each reporting per-host tracker transfers.
type fakeQui struct {
	srv       *httptest.Server
	requests  atomic.Int32
	status    atomic.Int32 // non-zero: every request answers with this status
	instances map[int]map[string]trackerTransfers
	// entered/release, when set, park torrents requests: entered gets a value as one
	// arrives, and the response waits until release is closed.
	entered chan struct{}
	release chan struct{}
}

func newFakeQui(t *testing.T, instances map[int]map[string]trackerTransfers) *fakeQui {
	t.Helper()
	f := &fakeQui{instances: instances}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/instances", func(w http.ResponseWriter, r *http.Request) {
		var out []instance
		for id := range f.instances {
			out = append(out, instance{ID: id})
		}
		json.NewEncoder(w).Encode(out)
	})
	mux.HandleFunc("GET /api/instances/{id}/torrents", func(w http.ResponseWriter, r *http.Request) {
		if f.entered != nil {
			f.entered <- struct{}{}
			<-f.release
		}
		var id int
		fmt.Sscan(r.PathValue("id"), &id)
		var body struct {
			Counts struct {
				Data map[string]trackerTransfers `json:"trackerTransfers"`
			} `json:"counts"`
		}
		body.Counts.Data = f.instances[id]
		json.NewEncoder(w).Encode(body)
	})
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.requests.Add(1)
		if r.Header.Get("X-Api-Key") != "key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if s := f.status.Load(); s != 0 {
			w.WriteHeader(int(s))
			return
		}
		mux.ServeHTTP(w, r)
	}))
	t.Cleanup(f.srv.Close)
	return f
}

var allMetrics = []string{"upload", "download", "seedsize", "seeding"}

func fetch(t *testing.T, q *Qui, urls []string, metrics []string) *domain.TrackerData {
	t.Helper()
	data, err := NewClient(q, domain.QuiTracker{TrackerUrls: urls, SyncMetrics: metrics}).FetchStats(context.Background())
	if err != nil {
		t.Fatalf("FetchStats: %v", err)
	}
	return data
}

func i64[T ~int64](p T) int64 { return int64(p) }

// within fails the test if fn hasn't returned after d, so a deadlock fails instead of
// hanging until the package timeout.
func within(t *testing.T, d time.Duration, fn func()) {
	t.Helper()
	done := make(chan struct{})
	go func() {
		defer close(done)
		fn()
	}()
	select {
	case <-done:
	case <-time.After(d):
		t.Fatalf("still running after %v, likely deadlocked", d)
	}
}

func TestFetchStatsCombinesURLsAndInstances(t *testing.T) {
	f := newFakeQui(t, map[int]map[string]trackerTransfers{
		1: {
			"a.example":     {Upload: 100, Download: 10, TotalSize: 1000, Count: 2},
			"b.example":     {Upload: 50, Download: 5, TotalSize: 500, Count: 1},
			"other.example": {Upload: 9999, Download: 9999, TotalSize: 9999, Count: 99},
		},
		2: {"a.example": {Upload: 1, Download: 1, TotalSize: 1, Count: 1}},
	})
	data := fetch(t, NewQui(f.srv.URL, "key"), []string{"a.example", "b.example"}, allMetrics)

	if data.DataSource != domain.QuiSource {
		t.Errorf("source = %s, want qui", data.DataSource)
	}
	if data.Upload == nil || i64(*data.Upload) != 151 || data.Download == nil || i64(*data.Download) != 16 {
		t.Errorf("upload/download = %v/%v, want 151/16", data.Upload, data.Download)
	}
	if data.Seedsize == nil || i64(*data.Seedsize) != 1501 || data.Seeding == nil || *data.Seeding != 4 {
		t.Errorf("seedsize/seeding = %v/%v, want 1501/4", data.Seedsize, data.Seeding)
	}
}

func TestFetchStatsKeepsOnlySelectedMetrics(t *testing.T) {
	f := newFakeQui(t, map[int]map[string]trackerTransfers{1: {"a.example": {Upload: 100, Download: 10, TotalSize: 1000, Count: 2}}})
	data := fetch(t, NewQui(f.srv.URL, "key"), []string{"a.example"}, []string{"upload"})
	if data.Upload == nil || i64(*data.Upload) != 100 {
		t.Errorf("upload = %v, want 100", data.Upload)
	}
	if data.Download != nil || data.Seedsize != nil || data.Seeding != nil {
		t.Errorf("unselected metrics kept: download %v seedsize %v seeding %v", data.Download, data.Seedsize, data.Seeding)
	}
}

func TestFetchStatsErrors(t *testing.T) {
	ctx := context.Background()
	client := func(q *Qui) *Client {
		return NewClient(q, domain.QuiTracker{TrackerUrls: []string{"a.example"}, SyncMetrics: allMetrics})
	}
	f := newFakeQui(t, map[int]map[string]trackerTransfers{1: {}})

	if _, err := client(NewQui("", "")).FetchStats(ctx); !errors.Is(err, domain.ErrNotConfigured) {
		t.Errorf("unconfigured: err = %v, want ErrNotConfigured", err)
	}
	if _, err := client(NewQui(f.srv.URL, "wrong")).FetchStats(ctx); !errors.Is(err, domain.ErrInvalidCredentials) {
		t.Errorf("bad key: err = %v, want ErrInvalidCredentials", err)
	}
	f.status.Store(http.StatusInternalServerError)
	if _, err := client(NewQui(f.srv.URL, "key")).FetchStats(ctx); !errors.Is(err, domain.ErrUpstreamUnreachable) {
		t.Errorf("500: err = %v, want ErrUpstreamUnreachable", err)
	}
}

// B17: polled_at is when qui's data was fetched, so a cached result keeps its time and
// the server isn't asked again inside the cache window.
func TestFetchStatsPolledAtIsFetchTime(t *testing.T) {
	f := newFakeQui(t, map[int]map[string]trackerTransfers{1: {"a.example": {Upload: 100}}})
	q := NewQui(f.srv.URL, "key")

	before := time.Now().UTC()
	first := fetch(t, q, []string{"a.example"}, allMetrics)
	after := time.Now().UTC()
	if first.PolledAt.Before(before.Truncate(time.Second)) || first.PolledAt.After(after) {
		t.Errorf("B17: first polled_at = %v, want between %v and %v", first.PolledAt, before, after)
	}
	requests := f.requests.Load()

	time.Sleep(1100 * time.Millisecond)
	second := fetch(t, q, []string{"a.example"}, allMetrics)
	if n := f.requests.Load(); n != requests {
		t.Errorf("cached fetch made %d more requests, want 0", n-requests)
	}
	if !second.PolledAt.Equal(first.PolledAt) {
		t.Errorf("B17: cached polled_at = %v, want the original fetch time %v", second.PolledAt, first.PolledAt)
	}
}

// B17: new credentials point at a different qui; the old instance's cached data must not
// be served for it.
func TestNewCredentialsDropsCache(t *testing.T) {
	oldQui := newFakeQui(t, map[int]map[string]trackerTransfers{1: {"a.example": {Upload: 1}}})
	newQui := newFakeQui(t, map[int]map[string]trackerTransfers{1: {"a.example": {Upload: 2}}})
	q := NewQui(oldQui.srv.URL, "key")
	fetch(t, q, []string{"a.example"}, allMetrics)

	q.NewCredentials(newQui.srv.URL, "key")
	data := fetch(t, q, []string{"a.example"}, allMetrics)
	if data.Upload == nil || i64(*data.Upload) != 2 {
		got := any(nil)
		if data.Upload != nil {
			got = i64(*data.Upload)
		}
		t.Errorf("B17: upload after NewCredentials = %v, want 2 from the new instance", got)
	}
}

// B17: clients share one Qui and every sync builds a new one, so building and using them
// concurrently must not race on the Qui. Only shows up under -race.
func TestConcurrentClients(t *testing.T) {
	f := newFakeQui(t, map[int]map[string]trackerTransfers{1: {"a.example": {Upload: 1}}})
	q := NewQui(f.srv.URL, "key")
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			c := NewClient(q, domain.QuiTracker{TrackerUrls: []string{"a.example"}, SyncMetrics: allMetrics})
			if _, err := c.FetchStats(context.Background()); err != nil {
				t.Errorf("FetchStats: %v", err)
			}
		})
	}
	wg.Wait()
}

// Credentials changed while a refresh is in flight: the refresh's results came from the
// old qui, so they must not be returned or cached for the new one.
func TestNewCredentialsDuringRefresh(t *testing.T) {
	oldQui := newFakeQui(t, map[int]map[string]trackerTransfers{1: {"a.example": {Upload: 1}}})
	newQui := newFakeQui(t, map[int]map[string]trackerTransfers{1: {"a.example": {Upload: 2}}})
	oldQui.entered = make(chan struct{})
	oldQui.release = make(chan struct{})
	q := NewQui(oldQui.srv.URL, "key")

	result := make(chan *domain.TrackerData, 1)
	go func() { result <- fetch(t, q, []string{"a.example"}, allMetrics) }()

	select {
	case <-oldQui.entered:
	case <-time.After(5 * time.Second):
		t.Fatal("refresh never reached the old qui")
	}
	q.NewCredentials(newQui.srv.URL, "key")
	close(oldQui.release)

	var data *domain.TrackerData
	within(t, 5*time.Second, func() { data = <-result })
	if data.Upload == nil || i64(*data.Upload) != 2 {
		t.Errorf("upload = %v, want 2 from the new qui", data.Upload)
	}

	requests := newQui.requests.Load()
	cached := fetch(t, q, []string{"a.example"}, allMetrics)
	if n := newQui.requests.Load(); n != requests {
		t.Errorf("follow-up fetch made %d requests, want 0 (served from cache)", n-requests)
	}
	if cached.Upload == nil || i64(*cached.Upload) != 2 {
		t.Errorf("cached upload = %v, want 2 from the new qui", cached.Upload)
	}
}

// Syncs keep running while credentials are being changed. Under -race this checks the
// cache and credential locking; the timeout catches a deadlock between them.
func TestConcurrentFetchAndNewCredentials(t *testing.T) {
	a := newFakeQui(t, map[int]map[string]trackerTransfers{1: {"a.example": {Upload: 1}}})
	b := newFakeQui(t, map[int]map[string]trackerTransfers{1: {"a.example": {Upload: 2}}})
	q := NewQui(a.srv.URL, "key")

	within(t, 10*time.Second, func() {
		var wg sync.WaitGroup
		for range 4 {
			wg.Go(func() {
				for range 10 {
					c := NewClient(q, domain.QuiTracker{TrackerUrls: []string{"a.example"}, SyncMetrics: allMetrics})
					if _, err := c.FetchStats(context.Background()); err != nil {
						t.Errorf("FetchStats: %v", err)
					}
				}
			})
		}
		wg.Go(func() {
			for i := range 20 {
				if i%2 == 0 {
					q.NewCredentials(b.srv.URL, "key")
				} else {
					q.NewCredentials(a.srv.URL, "key")
				}
			}
		})
		wg.Wait()
	})
}

// B46: a tracker URL qui knows nothing about is an error, not a point full of zeros.
func TestFetchStatsMissingTrackerURLIsAnError(t *testing.T) {
	f := newFakeQui(t, map[int]map[string]trackerTransfers{1: {"a.example": {Upload: 100, Download: 10, TotalSize: 1000, Count: 2}}})
	for name, urls := range map[string][]string{
		"only url missing":    {"missing.example"},
		"one of urls missing": {"a.example", "missing.example"},
	} {
		t.Run(name, func(t *testing.T) {
			c := NewClient(NewQui(f.srv.URL, "key"), domain.QuiTracker{TrackerUrls: urls, SyncMetrics: allMetrics})
			if _, err := c.FetchStats(context.Background()); err == nil {
				t.Errorf("B46: FetchStats returned no error, want one for missing.example")
			}
		})
	}
}
