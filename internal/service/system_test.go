package service

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	trackersquared "github.com/TrackerSquared/TrackerSquared"
	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// setBuildInfo stands in for the -ldflags a release build sets, restoring the
// originals when the test ends.
func setBuildInfo(t *testing.T, version, commit string) {
	t.Helper()
	oldVersion, oldCommit := config.Version, config.Commit
	config.Version, config.Commit = version, commit
	t.Cleanup(func() { config.Version, config.Commit = oldVersion, oldCommit })
}

// fakeGitHub serves the latest release and that tag's changelog, with etags, or
// fails every request with status when it is set.
type fakeGitHub struct {
	tag       string
	changelog string
	status    int
	requests  atomic.Int64
	srv       *httptest.Server
	// changelogStatus, when set, fails only the changelog with that status.
	changelogStatus atomic.Int64
}

func newFakeGitHub(t *testing.T, tag, changelog string) *fakeGitHub {
	t.Helper()
	g := &fakeGitHub{tag: tag, changelog: changelog}
	g.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		g.requests.Add(1)
		if g.status != 0 {
			w.WriteHeader(g.status)
			return
		}
		var body string
		switch r.URL.Path {
		case "/releases/latest":
			body = fmt.Sprintf(`{"tag_name":%q,"name":"release"}`, g.tag)
		case "/tags/" + g.tag + "/CHANGELOG.md":
			if st := g.changelogStatus.Load(); st != 0 {
				w.WriteHeader(int(st))
				return
			}
			body = g.changelog
		default:
			http.NotFound(w, r)
			return
		}
		etag := fmt.Sprintf(`"%x"`, body)
		w.Header().Set("ETag", etag)
		if r.Header.Get("If-None-Match") == etag {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		w.Write([]byte(body))
	}))
	t.Cleanup(g.srv.Close)
	return g
}

func (g *fakeGitHub) service() *SystemService {
	return NewSystemService(true, g.srv.URL+"/releases/latest", g.srv.URL+"/tags", time.Second, time.Hour)
}

func TestSystemGetVersionReportsBuildInfo(t *testing.T) {
	setBuildInfo(t, "1.2.3", "abc1234")
	gh := newFakeGitHub(t, "v9.9.9", "")

	got, err := NewSystemService(false, gh.srv.URL+"/releases/latest", gh.srv.URL+"/tags", time.Second, time.Hour).GetVersion(context.Background())
	if err != nil {
		t.Fatalf("GetVersion: %v", err)
	}
	want := domain.Version{Version: "1.2.3", Commit: "abc1234"}
	if got != want {
		t.Errorf("GetVersion = %+v, want %+v", got, want)
	}
	if n := gh.requests.Load(); n != 0 {
		t.Errorf("requests = %d, want none with update checks off", n)
	}
}

func TestSystemGetChangelogIsTheEmbeddedChangelog(t *testing.T) {
	got := NewSystemService(false, "", "", time.Second, time.Hour).GetChangelog(context.Background())
	if len(got) == 0 {
		t.Fatal("GetChangelog returned an empty changelog")
	}
	if !bytes.Equal(got, trackersquared.Changelog) {
		t.Error("GetChangelog does not match the embedded CHANGELOG.md")
	}
}

func TestSystemCheckForUpdateDisabledMakesNoRequests(t *testing.T) {
	gh := newFakeGitHub(t, "v9.9.9", "remote")
	s := NewSystemService(false, gh.srv.URL+"/releases/latest", gh.srv.URL+"/tags", time.Second, time.Hour)

	if err := s.CheckForUpdate(context.Background()); err != nil {
		t.Fatalf("CheckForUpdate: %v", err)
	}
	if n := gh.requests.Load(); n != 0 {
		t.Errorf("requests = %d, want none with update checks off", n)
	}
}

// Automatic checks (start, the daily job, a settings change) share the cache:
// a second one soon after the first doesn't ask GitHub again.
func TestSystemCheckForUpdateUsesCache(t *testing.T) {
	setBuildInfo(t, "v1.2.3", "abc1234")
	gh := newFakeGitHub(t, "v1.2.3", "")
	s := gh.service()
	if err := s.CheckForUpdate(context.Background()); err != nil {
		t.Fatalf("first CheckForUpdate: %v", err)
	}
	before := gh.requests.Load()

	if err := s.CheckForUpdate(context.Background()); err != nil {
		t.Fatalf("second CheckForUpdate: %v", err)
	}
	if n := gh.requests.Load() - before; n != 0 {
		t.Errorf("requests = %d, want none within the cache time", n)
	}
}

// UpdateLatestVersion is the user asking: it checks even with automatic checks off.
func TestSystemUpdateLatestVersionIgnoresSetting(t *testing.T) {
	setBuildInfo(t, "v1.2.3", "abc1234")
	gh := newFakeGitHub(t, "v1.3.0", "# remote changelog")
	s := NewSystemService(false, gh.srv.URL+"/releases/latest", gh.srv.URL+"/tags", time.Second, time.Hour)

	if err := s.UpdateLatestVersion(context.Background()); err != nil {
		t.Fatalf("UpdateLatestVersion: %v", err)
	}
	got, _ := s.GetVersion(context.Background())
	if got.LatestVersion == nil || *got.LatestVersion != "v1.3.0" || got.UpdateAvailable == nil || !*got.UpdateAvailable {
		t.Errorf("version = %+v, want latest v1.3.0 with an update available", got)
	}
	if got := s.GetChangelog(context.Background()); string(got) != "# remote changelog" {
		t.Errorf("GetChangelog = %.40q..., want the v1.3.0 changelog", got)
	}
}

// A user asking always reaches GitHub, even straight after an automatic check
// filled the cache, so a release out since then is found.
func TestSystemUpdateLatestVersionSkipsCache(t *testing.T) {
	setBuildInfo(t, "v1.2.3", "abc1234")
	gh := newFakeGitHub(t, "v1.2.3", "# remote changelog")
	s := gh.service()
	if err := s.CheckForUpdate(context.Background()); err != nil {
		t.Fatalf("CheckForUpdate: %v", err)
	}

	gh.tag = "v1.3.0"
	if err := s.UpdateLatestVersion(context.Background()); err != nil {
		t.Fatalf("UpdateLatestVersion: %v", err)
	}
	got, _ := s.GetVersion(context.Background())
	if got.LatestVersion == nil || *got.LatestVersion != "v1.3.0" {
		t.Errorf("latest_version = %s, want v1.3.0", fmtPtr(got.LatestVersion))
	}
	if got.UpdateAvailable == nil || !*got.UpdateAvailable {
		t.Errorf("update_available = %s, want true", fmtPtr(got.UpdateAvailable))
	}
}

// Every way of failing to get an answer from GitHub is ErrUpstreamUnreachable,
// so the handler can tell it apart from a fault of our own.
func TestSystemUpdateLatestVersionUpstreamFailures(t *testing.T) {
	cases := []struct {
		name  string
		setup func(gh *fakeGitHub) *SystemService
	}{
		{"release server error", func(gh *fakeGitHub) *SystemService {
			gh.status = http.StatusServiceUnavailable
			return gh.service()
		}},
		{"release rate limited", func(gh *fakeGitHub) *SystemService {
			gh.status = http.StatusForbidden
			return gh.service()
		}},
		{"host down", func(gh *fakeGitHub) *SystemService {
			s := gh.service()
			gh.srv.Close()
			return s
		}},
		{"changelog missing", func(gh *fakeGitHub) *SystemService {
			return NewSystemService(true, gh.srv.URL+"/releases/latest", gh.srv.URL+"/missing", time.Second, time.Hour)
		}},
		{"changelog server error", func(gh *fakeGitHub) *SystemService {
			gh.changelogStatus.Store(http.StatusBadGateway)
			return gh.service()
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			setBuildInfo(t, "v1.2.3", "abc1234")
			gh := newFakeGitHub(t, "v1.3.0", "# remote changelog")
			s := c.setup(gh)
			if err := s.UpdateLatestVersion(context.Background()); !errors.Is(err, domain.ErrUpstreamUnreachable) {
				t.Errorf("UpdateLatestVersion err = %v, want ErrUpstreamUnreachable", err)
			}
		})
	}
}

func fmtPtr[T any](p *T) string {
	if p == nil {
		return "unset"
	}
	return fmt.Sprint(*p)
}

func TestSystemVersionCheck(t *testing.T) {
	yes, no := true, false
	cases := []struct {
		name    string
		running string
		latest  string
		want    *bool
	}{
		{"newer release", "v1.2.3", "v1.3.0", &yes},
		{"same release", "v1.2.3", "v1.2.3", &no},
		{"running ahead of release", "v1.3.0", "v1.2.3", &no},
		{"dev build is never told to update", "dev", "v1.2.3", nil},
		// Builds that are not a release tag (git describe output) are dev builds
		// too, even though they parse as semver prereleases of the last tag.
		{"bare commit hash is a dev build", "48a58df", "v1.2.3", nil},
		{"dirty release build is a dev build", "v1.2.3-dirty", "v1.2.3", nil},
		{"build past a tag is a dev build", "v1.2.3-4-g48a58df", "v1.2.3", nil},
		{"dirty build past a tag is a dev build", "v1.2.3-4-g48a58df-dirty", "v1.2.3", nil},
		{"dev build behind a newer release is still a dev build", "v1.2.3-4-g48a58df", "v1.3.0", nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			setBuildInfo(t, c.running, "abc1234")
			gh := newFakeGitHub(t, c.latest, "")
			s := gh.service()
			if err := s.CheckForUpdate(context.Background()); err != nil {
				t.Fatalf("CheckForUpdate: %v", err)
			}

			got, err := s.GetVersion(context.Background())
			if err != nil {
				t.Fatalf("GetVersion: %v", err)
			}
			if got.Version != c.running || got.Commit != "abc1234" {
				t.Errorf("build info = %s/%s, want %s/abc1234", got.Version, got.Commit, c.running)
			}
			if got.LatestVersion == nil || *got.LatestVersion != c.latest {
				t.Errorf("latest_version = %v, want %q", got.LatestVersion, c.latest)
			}
			switch {
			case c.want == nil && got.UpdateAvailable != nil:
				t.Errorf("update_available = %v, want unset", *got.UpdateAvailable)
			case c.want != nil && (got.UpdateAvailable == nil || *got.UpdateAvailable != *c.want):
				t.Errorf("update_available = %v, want %v", got.UpdateAvailable, *c.want)
			}
		})
	}
}

// GitHub being down must not take the version endpoint with it: the running
// version is still known.
func TestSystemVersionCheckUnreachableStillReportsBuildInfo(t *testing.T) {
	setBuildInfo(t, "v1.2.3", "abc1234")
	gh := newFakeGitHub(t, "v1.3.0", "")
	gh.status = http.StatusServiceUnavailable
	s := gh.service()
	if err := s.CheckForUpdate(context.Background()); err == nil {
		t.Error("CheckForUpdate: expected the upstream error")
	}

	got, err := s.GetVersion(context.Background())
	if err != nil {
		t.Fatalf("GetVersion: %v, want the build info without an error", err)
	}
	want := domain.Version{Version: "v1.2.3", Commit: "abc1234"}
	if got != want {
		t.Errorf("GetVersion = %+v, want %+v", got, want)
	}
}

// Reading never waits on GitHub: until a check has run, everything is the build's own.
func TestSystemReadsMakeNoRequests(t *testing.T) {
	setBuildInfo(t, "v1.2.3", "abc1234")
	gh := newFakeGitHub(t, "v1.3.0", "# remote changelog")
	s := gh.service()

	v, err := s.GetVersion(context.Background())
	if err != nil {
		t.Fatalf("GetVersion: %v", err)
	}
	if want := (domain.Version{Version: "v1.2.3", Commit: "abc1234"}); v != want {
		t.Errorf("GetVersion = %+v, want %+v", v, want)
	}
	if !bytes.Equal(s.GetChangelog(context.Background()), trackersquared.Changelog) {
		t.Error("GetChangelog is not the embedded CHANGELOG.md before a check")
	}
	if n := gh.requests.Load(); n != 0 {
		t.Errorf("requests = %d, want 0", n)
	}
}

func TestSystemChangelogIsNewReleasesWhenUpdateAvailable(t *testing.T) {
	setBuildInfo(t, "v1.2.3", "abc1234")
	gh := newFakeGitHub(t, "v1.3.0", "# remote changelog")
	s := gh.service()
	if err := s.CheckForUpdate(context.Background()); err != nil {
		t.Fatalf("CheckForUpdate: %v", err)
	}

	if got := s.GetChangelog(context.Background()); string(got) != "# remote changelog" {
		t.Errorf("GetChangelog = %q, want the v1.3.0 changelog", got)
	}
}

func TestSystemChangelogStaysEmbeddedWhenUpToDate(t *testing.T) {
	setBuildInfo(t, "v1.3.0", "abc1234")
	gh := newFakeGitHub(t, "v1.3.0", "# remote changelog")
	s := gh.service()
	if err := s.CheckForUpdate(context.Background()); err != nil {
		t.Fatalf("CheckForUpdate: %v", err)
	}

	if !bytes.Equal(s.GetChangelog(context.Background()), trackersquared.Changelog) {
		t.Error("GetChangelog is not the embedded CHANGELOG.md")
	}
}

// The release was found but its changelog was not: keep the embedded one.
func TestSystemChangelogMissingKeepsEmbedded(t *testing.T) {
	setBuildInfo(t, "v1.2.3", "abc1234")
	gh := newFakeGitHub(t, "v1.3.0", "# remote changelog")
	s := NewSystemService(true, gh.srv.URL+"/releases/latest", gh.srv.URL+"/missing", time.Second, time.Hour)
	if err := s.CheckForUpdate(context.Background()); err == nil {
		t.Error("CheckForUpdate: expected an error for the missing changelog")
	}

	if !bytes.Equal(s.GetChangelog(context.Background()), trackersquared.Changelog) {
		t.Error("GetChangelog is not the embedded CHANGELOG.md")
	}
}

// A changelog that failed to download is tried again on the next check, even
// though the release itself has not changed since.
func TestSystemChangelogRetriedAfterFailure(t *testing.T) {
	setBuildInfo(t, "v1.2.3", "abc1234")
	gh := newFakeGitHub(t, "v1.3.0", "# remote changelog")
	gh.changelogStatus.Store(http.StatusBadGateway)
	s := gh.service()
	if err := s.CheckForUpdate(context.Background()); err == nil {
		t.Error("first CheckForUpdate: expected the changelog error")
	}

	gh.changelogStatus.Store(0)
	if err := s.CheckForUpdate(context.Background()); err != nil {
		t.Fatalf("second CheckForUpdate: %v", err)
	}
	if got := s.GetChangelog(context.Background()); string(got) != "# remote changelog" {
		t.Errorf("GetChangelog = %.40q..., want the v1.3.0 changelog", got)
	}
}

// The version job runs the check: after it, the version carries the latest release.
func TestSchedulerRunsVersionJob(t *testing.T) {
	setBuildInfo(t, "v1.2.3", "abc1234")
	a := newTestApp(t)
	gh := newFakeGitHub(t, "v1.3.0", "# remote changelog")
	sys := gh.service()
	a.scheduler = NewSchedulerService(a.jobs, a.sync, a.evaluator, a.targets, a.automations, sys, a.trackerEvents)
	a.addJob(&domain.Job{Category: domain.VersionJob, NextRun: baseTime, CooldownSeconds: 3600})

	a.runJobs()

	// The job fetches the release, then the changelog because the release is new.
	// Wait for both before reading, so GetVersion's own first fetch can't stand in for the job.
	if !waitFor(t, 5*time.Second, func() bool { return gh.requests.Load() >= 2 }) {
		t.Fatalf("requests = %d, want the release and the changelog", gh.requests.Load())
	}
	v, _ := sys.GetVersion(context.Background())
	if *v.LatestVersion != "v1.3.0" || v.UpdateAvailable == nil || !*v.UpdateAvailable {
		t.Errorf("version = %+v, want latest v1.3.0 with an update available", v)
	}
}
