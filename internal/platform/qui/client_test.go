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

// group is one entry of qui's tracker-groups response, written in qui's own field names
// so the tests exercise the real wire format rather than our struct tags.
type group struct {
	Group    string `json:"group"`
	Torrents int    `json:"torrents"`
	Size     int64  `json:"size"`
	Uploaded int64  `json:"uploaded"`
}

// fakeQui serves instances, each reporting its tracker groups, plus /api/version.
type fakeQui struct {
	srv       *httptest.Server
	requests  atomic.Int32
	status    atomic.Int32 // non-zero: every request answers with this status
	version   atomic.Value // string served by /api/version
	instances map[int][]group
	// entered/release, when set, park tracker-groups requests: entered gets a value as
	// one arrives, and the response waits until release is closed.
	entered chan struct{}
	release chan struct{}
	// noGroupsEndpoint makes tracker-groups 404, as a qui older than 1.36.0 does.
	noGroupsEndpoint atomic.Bool
}

func newFakeQui(t *testing.T, instances map[int][]group) *fakeQui {
	t.Helper()
	f := &fakeQui{instances: instances}
	f.version.Store("v1.36.0")
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/version", func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(map[string]any{"version": f.version.Load(), "updateAvailable": false})
	})
	mux.HandleFunc("GET /api/instances", func(w http.ResponseWriter, r *http.Request) {
		var out []instance
		for id := range f.instances {
			out = append(out, instance{ID: id})
		}
		json.NewEncoder(w).Encode(out)
	})
	mux.HandleFunc("GET /api/instances/{id}/tracker-groups", func(w http.ResponseWriter, r *http.Request) {
		if f.noGroupsEndpoint.Load() {
			http.NotFound(w, r)
			return
		}
		if f.entered != nil {
			f.entered <- struct{}{}
			<-f.release
		}
		var id int
		fmt.Sscan(r.PathValue("id"), &id)
		groups := f.instances[id]
		if groups == nil {
			groups = []group{}
		}
		json.NewEncoder(w).Encode(map[string]any{"groups": groups})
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

var allMetrics = []string{"seedsize", "seeding"}

func fetch(t *testing.T, q *Qui, groupName string, metrics []string) *domain.TrackerData {
	t.Helper()
	data, _, err := NewClient(q, domain.QuiTracker{GroupName: groupName, SyncMetrics: metrics}).FetchStats(context.Background())
	if err != nil {
		t.Fatalf("FetchStats: %v", err)
	}
	return data
}

func i64[T ~int64](p T) int64 { return int64(p) }

func seeding(d *domain.TrackerData) any {
	if d.Seeding == nil {
		return nil
	}
	return *d.Seeding
}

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

// A group's seedsize and torrent count are summed across every qui instance, and other
// groups don't leak in.
func TestFetchStatsSumsGroupAcrossInstances(t *testing.T) {
	f := newFakeQui(t, map[int][]group{
		1: {
			{Group: "Alpha", Torrents: 2, Size: 1000, Uploaded: 100},
			{Group: "Other", Torrents: 99, Size: 9999, Uploaded: 9999},
		},
		2: {{Group: "Alpha", Torrents: 1, Size: 1, Uploaded: 1}},
		3: {},
	})
	data := fetch(t, NewQui(f.srv.URL, "key"), "Alpha", allMetrics)

	if data.DataSource != domain.QuiSource {
		t.Errorf("source = %s, want qui", data.DataSource)
	}
	if data.Seedsize == nil || i64(*data.Seedsize) != 1001 || data.Seeding == nil || *data.Seeding != 3 {
		t.Errorf("seedsize/seeding = %v/%v, want 1001/3", data.Seedsize, seeding(data))
	}
}

// qui's upload figure only covers torrents still in the client, so it is never used.
func TestFetchStatsNeverReportsUploadOrDownload(t *testing.T) {
	f := newFakeQui(t, map[int][]group{1: {{Group: "Alpha", Torrents: 2, Size: 1000, Uploaded: 100}}})
	data := fetch(t, NewQui(f.srv.URL, "key"), "Alpha", allMetrics)
	if data.Upload != nil || data.Download != nil {
		t.Errorf("upload/download = %v/%v, want nil", data.Upload, data.Download)
	}
}

func TestFetchStatsKeepsOnlySelectedMetrics(t *testing.T) {
	f := newFakeQui(t, map[int][]group{1: {{Group: "Alpha", Torrents: 2, Size: 1000}}})
	data := fetch(t, NewQui(f.srv.URL, "key"), "Alpha", []string{"seeding"})
	if data.Seeding == nil || *data.Seeding != 2 {
		t.Errorf("seeding = %v, want 2", seeding(data))
	}
	if data.Seedsize != nil {
		t.Errorf("unselected seedsize kept: %v", data.Seedsize)
	}
}

// A group with no torrents is a real reading of zero, not missing.
func TestFetchStatsEmptyGroupIsZero(t *testing.T) {
	f := newFakeQui(t, map[int][]group{1: {{Group: "Alpha"}}})
	data := fetch(t, NewQui(f.srv.URL, "key"), "Alpha", allMetrics)
	if data.Seedsize == nil || i64(*data.Seedsize) != 0 || data.Seeding == nil || *data.Seeding != 0 {
		t.Errorf("seedsize/seeding = %v/%v, want 0/0", data.Seedsize, seeding(data))
	}
}

// B46: a group qui knows nothing about is not found, not a point full of zeros.
func TestFetchStatsMissingGroupIsNotFound(t *testing.T) {
	f := newFakeQui(t, map[int][]group{1: {{Group: "Alpha", Torrents: 2, Size: 1000}}})
	for name, groupName := range map[string]string{
		"unknown group":    "Missing",
		"different case":   "alpha",
		"empty group name": "",
	} {
		t.Run(name, func(t *testing.T) {
			c := NewClient(NewQui(f.srv.URL, "key"), domain.QuiTracker{GroupName: groupName, SyncMetrics: allMetrics})
			if _, _, err := c.FetchStats(context.Background()); !errors.Is(err, domain.ErrNotFound) {
				t.Errorf("B46: err = %v, want ErrNotFound", err)
			}
		})
	}
}

func TestFetchStatsErrors(t *testing.T) {
	ctx := context.Background()
	client := func(q *Qui) *Client {
		return NewClient(q, domain.QuiTracker{GroupName: "Alpha", SyncMetrics: allMetrics})
	}
	f := newFakeQui(t, map[int][]group{1: {{Group: "Alpha"}}})

	if _, _, err := client(NewQui("", "")).FetchStats(ctx); !errors.Is(err, domain.ErrNotConfigured) {
		t.Errorf("unconfigured: err = %v, want ErrNotConfigured", err)
	}
	if _, _, err := client(NewQui(f.srv.URL, "wrong")).FetchStats(ctx); !errors.Is(err, domain.ErrInvalidCredentials) {
		t.Errorf("bad key: err = %v, want ErrInvalidCredentials", err)
	}
	f.status.Store(http.StatusInternalServerError)
	if _, _, err := client(NewQui(f.srv.URL, "key")).FetchStats(ctx); !errors.Is(err, domain.ErrUpstreamUnreachable) {
		t.Errorf("500: err = %v, want ErrUpstreamUnreachable", err)
	}
}

// A qui older than 1.36.0 has no tracker-groups endpoint. That is an unsupported version,
// so the sync status can say "update qui" rather than a vague upstream failure.
func TestFetchStatsOldQuiIsBadVersion(t *testing.T) {
	f := newFakeQui(t, map[int][]group{1: {{Group: "Alpha"}}})
	f.noGroupsEndpoint.Store(true)
	c := NewClient(NewQui(f.srv.URL, "key"), domain.QuiTracker{GroupName: "Alpha", SyncMetrics: allMetrics})
	if _, _, err := c.FetchStats(context.Background()); !errors.Is(err, domain.ErrBadVersion) {
		t.Errorf("tracker-groups 404: err = %v, want ErrBadVersion", err)
	}
}

// GetGroups lists every group by name, summed across instances, including empty ones.
func TestGetGroupsListsAllGroups(t *testing.T) {
	f := newFakeQui(t, map[int][]group{
		1: {{Group: "Alpha", Torrents: 2, Size: 1000}, {Group: "Empty"}},
		2: {{Group: "Alpha", Torrents: 1, Size: 5}, {Group: "Beta", Torrents: 4, Size: 40}},
	})
	groups, err := NewQui(f.srv.URL, "key").GetGroups(context.Background())
	if err != nil {
		t.Fatalf("GetGroups: %v", err)
	}
	want := map[string][2]int64{"Alpha": {3, 1005}, "Beta": {4, 40}, "Empty": {0, 0}}
	if len(groups) != len(want) {
		t.Errorf("groups = %v, want %v", groups, want)
	}
	for name, w := range want {
		g, ok := groups[name]
		if !ok {
			t.Errorf("group %q missing", name)
			continue
		}
		if int64(g.Count) != w[0] || g.TotalSize != w[1] {
			t.Errorf("%s = %d torrents / %d bytes, want %d / %d", name, g.Count, g.TotalSize, w[0], w[1])
		}
	}
}

// B17: polled_at is when qui's data was fetched, so a cached result keeps its time and
// the server isn't asked again inside the cache window.
func TestFetchStatsPolledAtIsFetchTime(t *testing.T) {
	f := newFakeQui(t, map[int][]group{1: {{Group: "Alpha", Torrents: 1}}})
	q := NewQui(f.srv.URL, "key")

	before := time.Now().UTC()
	first := fetch(t, q, "Alpha", allMetrics)
	after := time.Now().UTC()
	if first.PolledAt.Before(before.Truncate(time.Second)) || first.PolledAt.After(after) {
		t.Errorf("B17: first polled_at = %v, want between %v and %v", first.PolledAt, before, after)
	}
	requests := f.requests.Load()

	time.Sleep(1100 * time.Millisecond)
	second := fetch(t, q, "Alpha", allMetrics)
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
	oldQui := newFakeQui(t, map[int][]group{1: {{Group: "Alpha", Torrents: 1}}})
	newQui := newFakeQui(t, map[int][]group{1: {{Group: "Alpha", Torrents: 2}}})
	q := NewQui(oldQui.srv.URL, "key")
	fetch(t, q, "Alpha", allMetrics)

	q.NewCredentials(newQui.srv.URL, "key")
	data := fetch(t, q, "Alpha", allMetrics)
	if data.Seeding == nil || *data.Seeding != 2 {
		t.Errorf("B17: seeding after NewCredentials = %v, want 2 from the new instance", seeding(data))
	}
}

// B17: clients share one Qui and every sync builds a new one, so building and using them
// concurrently must not race on the Qui. Only shows up under -race.
func TestConcurrentClients(t *testing.T) {
	f := newFakeQui(t, map[int][]group{1: {{Group: "Alpha", Torrents: 1}}})
	q := NewQui(f.srv.URL, "key")
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			c := NewClient(q, domain.QuiTracker{GroupName: "Alpha", SyncMetrics: allMetrics})
			if _, _, err := c.FetchStats(context.Background()); err != nil {
				t.Errorf("FetchStats: %v", err)
			}
		})
	}
	wg.Wait()
}

// Credentials changed while a refresh is in flight: the refresh's results came from the
// old qui, so they must not be returned or cached for the new one.
func TestNewCredentialsDuringRefresh(t *testing.T) {
	oldQui := newFakeQui(t, map[int][]group{1: {{Group: "Alpha", Torrents: 1}}})
	newQui := newFakeQui(t, map[int][]group{1: {{Group: "Alpha", Torrents: 2}}})
	oldQui.entered = make(chan struct{})
	oldQui.release = make(chan struct{})
	q := NewQui(oldQui.srv.URL, "key")

	result := make(chan *domain.TrackerData, 1)
	go func() { result <- fetch(t, q, "Alpha", allMetrics) }()

	select {
	case <-oldQui.entered:
	case <-time.After(5 * time.Second):
		t.Fatal("refresh never reached the old qui")
	}
	q.NewCredentials(newQui.srv.URL, "key")
	close(oldQui.release)

	var data *domain.TrackerData
	within(t, 5*time.Second, func() { data = <-result })
	if data.Seeding == nil || *data.Seeding != 2 {
		t.Errorf("seeding = %v, want 2 from the new qui", seeding(data))
	}

	requests := newQui.requests.Load()
	cached := fetch(t, q, "Alpha", allMetrics)
	if n := newQui.requests.Load(); n != requests {
		t.Errorf("follow-up fetch made %d requests, want 0 (served from cache)", n-requests)
	}
	if cached.Seeding == nil || *cached.Seeding != 2 {
		t.Errorf("cached seeding = %v, want 2 from the new qui", seeding(cached))
	}
}

// Syncs keep running while credentials are being changed. Under -race this checks the
// cache and credential locking; the timeout catches a deadlock between them.
func TestConcurrentFetchAndNewCredentials(t *testing.T) {
	a := newFakeQui(t, map[int][]group{1: {{Group: "Alpha", Torrents: 1}}})
	b := newFakeQui(t, map[int][]group{1: {{Group: "Alpha", Torrents: 2}}})
	q := NewQui(a.srv.URL, "key")

	within(t, 10*time.Second, func() {
		var wg sync.WaitGroup
		for range 4 {
			wg.Go(func() {
				for range 10 {
					c := NewClient(q, domain.QuiTracker{GroupName: "Alpha", SyncMetrics: allMetrics})
					if _, _, err := c.FetchStats(context.Background()); err != nil {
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

// CheckVersion accepts qui 1.36.0 and newer, in the form qui reports it ("v1.36.0"), and
// rejects anything older as ErrBadVersion.
func TestCheckVersion(t *testing.T) {
	cases := []struct {
		version string
		wantErr error // nil: accepted
	}{
		{"v1.36.0", nil},
		{"v1.36.1", nil},
		{"v1.40.0", nil},
		{"v2.0.0", nil},
		{"v1.35.9", domain.ErrBadVersion},
		{"v1.9.0", domain.ErrBadVersion},
		{"v0.0.0-dev", domain.ErrBadVersion},
	}
	for _, c := range cases {
		t.Run(c.version, func(t *testing.T) {
			f := newFakeQui(t, nil)
			f.version.Store(c.version)
			err := NewQui(f.srv.URL, "key").CheckVersion(context.Background())
			if c.wantErr == nil && err != nil {
				t.Errorf("CheckVersion(%q) = %v, want accepted", c.version, err)
			}
			if c.wantErr != nil && !errors.Is(err, c.wantErr) {
				t.Errorf("CheckVersion(%q) = %v, want %v", c.version, err, c.wantErr)
			}
		})
	}
}

// A version that can't be read is an error, never a pass.
func TestCheckVersionUnreadable(t *testing.T) {
	for _, v := range []string{"", "latest", "one.two.three", "0.0.0-dev"} {
		t.Run(fmt.Sprintf("%q", v), func(t *testing.T) {
			f := newFakeQui(t, nil)
			f.version.Store(v)
			if err := NewQui(f.srv.URL, "key").CheckVersion(context.Background()); err == nil {
				t.Errorf("CheckVersion(%q) = nil, want an error", v)
			}
		})
	}
}

// CheckVersion is also the credential test, so it must still reject a bad key and report
// an unreachable or failing qui.
func TestCheckVersionErrors(t *testing.T) {
	ctx := context.Background()
	f := newFakeQui(t, nil)

	if err := NewQui("", "").CheckVersion(ctx); !errors.Is(err, domain.ErrNotConfigured) {
		t.Errorf("unconfigured: err = %v, want ErrNotConfigured", err)
	}
	if err := NewQui(f.srv.URL, "wrong").CheckVersion(ctx); !errors.Is(err, domain.ErrInvalidCredentials) {
		t.Errorf("bad key: err = %v, want ErrInvalidCredentials", err)
	}
	closed := httptest.NewServer(http.NotFoundHandler())
	closed.Close()
	if err := NewQui(closed.URL, "key").CheckVersion(ctx); !errors.Is(err, domain.ErrUpstreamUnreachable) {
		t.Errorf("unreachable: err = %v, want ErrUpstreamUnreachable", err)
	}
	f.status.Store(http.StatusInternalServerError)
	if err := NewQui(f.srv.URL, "key").CheckVersion(ctx); !errors.Is(err, domain.ErrUpstreamUnreachable) {
		t.Errorf("500: err = %v, want ErrUpstreamUnreachable", err)
	}
}
