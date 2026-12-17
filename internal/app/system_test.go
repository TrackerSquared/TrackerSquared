package app

import (
	"context"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	trackersquared "github.com/TrackerSquared/TrackerSquared"
	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

func TestSystemVersion(t *testing.T) {
	e := newTestEnv(t)
	want := domain.Version{Version: config.Version, Commit: config.Commit}

	// /api/version is the old route, kept until a breaking release: both must answer the same.
	for _, path := range []string{"/api/system/version", "/api/version"} {
		t.Run(path, func(t *testing.T) {
			rec := e.do(http.MethodGet, path, nil)
			assertStatus(t, rec, http.StatusOK)
			if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
				t.Errorf("Content-Type = %q, want application/json", ct)
			}
			if got := decodeJSON[domain.Version](t, rec); got != want {
				t.Errorf("version = %+v, want %+v", got, want)
			}
		})
	}
	// Reading the version never waits on GitHub: only the version job checks.
	if n := e.github.requests.Load(); n != 0 {
		t.Errorf("github requests = %d, want 0", n)
	}
}

// The info endpoint reports the spacing between requests to one tracker host and
// the shortest sync frequency, as the app was configured (1ms and 1h in the test env).
func TestSystemInfo(t *testing.T) {
	e := newTestEnv(t)
	rec := e.do(http.MethodGet, "/api/system/info", nil)
	assertStatus(t, rec, http.StatusOK)
	want := map[string]any{"host_rate_limit_ms": float64(1), "minimum_sync_frequency_seconds": float64(3600)}
	if got := decodeJSON[map[string]any](t, rec); !maps.Equal(got, want) {
		t.Errorf("info = %v, want %v", got, want)
	}
}

func TestSystemChangelog(t *testing.T) {
	e := newTestEnv(t)
	rec := e.do(http.MethodGet, "/api/system/changelog", nil)
	assertStatus(t, rec, http.StatusOK)
	if ct := rec.Header().Get("Content-Type"); ct != "text/markdown; charset=utf-8" {
		t.Errorf("Content-Type = %q, want text/markdown; charset=utf-8", ct)
	}
	if rec.Body.String() != string(trackersquared.Changelog) {
		t.Error("body is not the embedded CHANGELOG.md")
	}
}

func TestSystemRoutesNeedAuth(t *testing.T) {
	e := newTestEnv(t)
	for _, path := range []string{"/api/system/version", "/api/version", "/api/system/changelog", "/api/system/info"} {
		t.Run(path, func(t *testing.T) {
			rec := httptest.NewRecorder()
			e.server.ServeHTTP(rec, e.newRequest(http.MethodGet, path, nil))
			assertStatus(t, rec, http.StatusUnauthorized)
		})
	}
}

func TestSystemRoutesNeedSystemReadScope(t *testing.T) {
	e := newTestEnv(t)
	_, allowed, err := e.auth.CreateKey(e.ctx, "system", []string{string(domain.SystemReadScope)})
	if err != nil {
		t.Fatalf("CreateKey(system:read): %v", err)
	}
	_, other, err := e.auth.CreateKey(e.ctx, "other", []string{string(domain.TrackersReadScope)})
	if err != nil {
		t.Fatalf("CreateKey(trackers:read): %v", err)
	}

	for _, path := range []string{"/api/system/version", "/api/version", "/api/system/changelog", "/api/system/info"} {
		t.Run(path, func(t *testing.T) {
			assertStatus(t, e.doWithKey(allowed, http.MethodGet, path, nil), http.StatusOK)
			assertStatus(t, e.doWithKey(other, http.MethodGet, path, nil), http.StatusForbidden)
		})
	}
}

// setBuildVersion stands in for the -ldflags a release build sets. The app reads
// it when built, so call it before newTestEnv.
func setBuildVersion(t *testing.T, version string) {
	t.Helper()
	old := config.Version
	config.Version = version
	t.Cleanup(func() { config.Version = old })
}

// startApp runs Start as main.go does, stopping the scheduler before the app closes.
func (e *testEnv) startApp() {
	e.t.Helper()
	ctx, cancel := context.WithCancel(e.ctx)
	e.t.Cleanup(cancel)
	if err := e.app.Start(ctx); err != nil {
		e.t.Fatalf("Start: %v", err)
	}
}

// newTestEnvCheckingForUpdates is an app restarted after check_for_updates was
// turned on, since update checks are off by default.
func newTestEnvCheckingForUpdates(t *testing.T) *testEnv {
	t.Helper()
	dbDir := t.TempDir()
	first := newTestEnvIn(t, dbDir)
	assertStatus(t, first.do(http.MethodPatch, "/api/settings", map[string]any{"check_for_updates": true}), http.StatusNoContent)
	first.app.Close()
	return newTestEnvIn(t, dbDir)
}

func waitUntil(t *testing.T, timeout time.Duration, cond func() bool) bool {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if cond() {
			return true
		}
		time.Sleep(20 * time.Millisecond)
	}
	return cond()
}

// On start the version job checks GitHub straight away; a newer release shows
// on /version and its changelog replaces the embedded one.
func TestSystemUpdateCheckFindsNewerRelease(t *testing.T) {
	setBuildVersion(t, "v0.9.0")
	e := newTestEnvCheckingForUpdates(t)
	e.startApp()

	var got domain.Version
	if !waitUntil(t, 5*time.Second, func() bool {
		got = decodeJSON[domain.Version](t, e.do(http.MethodGet, "/api/system/version", nil))
		return got.LatestVersion != nil
	}) {
		t.Fatalf("version = %+v, latest version never set", got)
	}
	if *got.LatestVersion != "v1.0.0" || got.UpdateAvailable == nil || !*got.UpdateAvailable {
		t.Errorf("version = %+v, want latest v1.0.0 with an update available", got)
	}
	if !waitUntil(t, 5*time.Second, func() bool {
		return e.do(http.MethodGet, "/api/system/changelog", nil).Body.String() == "# v1.0.0 changelog\n"
	}) {
		t.Error("changelog is not the latest release's")
	}
}

func TestSystemUpdateCheckUpToDateKeepsEmbeddedChangelog(t *testing.T) {
	setBuildVersion(t, "v1.0.0")
	e := newTestEnvCheckingForUpdates(t)
	e.startApp()

	var got domain.Version
	if !waitUntil(t, 5*time.Second, func() bool {
		got = decodeJSON[domain.Version](t, e.do(http.MethodGet, "/api/system/version", nil))
		return got.LatestVersion != nil
	}) {
		t.Fatalf("version = %+v, latest version never set", got)
	}
	if got.UpdateAvailable == nil || *got.UpdateAvailable {
		t.Errorf("update_available = %v, want false", got.UpdateAvailable)
	}
	if body := e.do(http.MethodGet, "/api/system/changelog", nil).Body.String(); body != string(trackersquared.Changelog) {
		t.Error("changelog is not the embedded CHANGELOG.md")
	}
}

// With update checks off (the default), Start sets up no version job and never asks GitHub.
func TestSystemStartWithoutUpdateChecks(t *testing.T) {
	e := newTestEnv(t)
	e.startApp()

	jobs, err := e.jobsRepo.GetJobsByCategory(e.ctx, domain.VersionJob)
	if err != nil {
		t.Fatalf("GetJobsByCategory: %v", err)
	}
	if len(jobs) != 0 {
		t.Errorf("version jobs = %d, want 0", len(jobs))
	}
	// Give a wrongly started check time to reach the fake GitHub.
	time.Sleep(200 * time.Millisecond)
	if n := e.github.requests.Load(); n != 0 {
		t.Errorf("github requests = %d, want 0", n)
	}
	if got := decodeJSON[domain.Version](t, e.do(http.MethodGet, "/api/system/version", nil)); got.LatestVersion != nil {
		t.Errorf("latest version = %v, want unset", *got.LatestVersion)
	}
}

// Start leaves exactly one version job, however many times the app has started.
func TestSystemStartSetsUpOneVersionJob(t *testing.T) {
	e := newTestEnvCheckingForUpdates(t)
	e.startApp()

	jobs, err := e.jobsRepo.GetJobsByCategory(e.ctx, domain.VersionJob)
	if err != nil {
		t.Fatalf("GetJobsByCategory: %v", err)
	}
	if len(jobs) != 1 {
		t.Fatalf("version jobs = %d, want 1", len(jobs))
	}
	if jobs[0].CooldownSeconds <= 0 {
		t.Errorf("version job cooldown = %d, want a positive interval", jobs[0].CooldownSeconds)
	}
}

func TestSystemCheckVersionNeedsAuth(t *testing.T) {
	e := newTestEnv(t)
	rec := httptest.NewRecorder()
	e.server.ServeHTTP(rec, e.newRequest(http.MethodPost, "/api/system/version", nil))
	assertStatus(t, rec, http.StatusUnauthorized)
	if n := e.github.requests.Load(); n != 0 {
		t.Errorf("github requests = %d, want 0", n)
	}
}

// Checking asks GitHub, so it needs system:write: a read-only key may not.
func TestSystemCheckVersionNeedsSystemWriteScope(t *testing.T) {
	e := newTestEnv(t)
	_, write, err := e.auth.CreateKey(e.ctx, "system-write", []string{string(domain.SystemWriteScope)})
	if err != nil {
		t.Fatalf("CreateKey(system:write): %v", err)
	}
	_, read, err := e.auth.CreateKey(e.ctx, "system-read", []string{string(domain.SystemReadScope)})
	if err != nil {
		t.Fatalf("CreateKey(system:read): %v", err)
	}

	assertStatus(t, e.doWithKey(read, http.MethodPost, "/api/system/version", nil), http.StatusForbidden)
	if n := e.github.requests.Load(); n != 0 {
		t.Errorf("github requests = %d after a forbidden check, want 0", n)
	}
	assertStatus(t, e.doWithKey(write, http.MethodPost, "/api/system/version", nil), http.StatusOK)
}

func TestSystemScopesListSystemWrite(t *testing.T) {
	e := newTestEnv(t)
	rec := e.do(http.MethodGet, "/api/auth/keys/scopes", nil)
	assertStatus(t, rec, http.StatusOK)
	scopes := decodeJSON[[]string](t, rec)
	for _, s := range scopes {
		if s == string(domain.SystemWriteScope) {
			return
		}
	}
	t.Errorf("scopes = %v, want system:write among them", scopes)
}

// A user pressing "check for updates" is asked for even with automatic checks
// off (the default). The response is the fresh version, and the changelog follows.
func TestSystemCheckVersionFindsNewerRelease(t *testing.T) {
	setBuildVersion(t, "v0.9.0")
	e := newTestEnv(t)

	rec := e.do(http.MethodPost, "/api/system/version", nil)
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[domain.Version](t, rec)
	if got.Version != "v0.9.0" {
		t.Errorf("version = %q, want v0.9.0", got.Version)
	}
	if got.LatestVersion == nil || *got.LatestVersion != "v1.0.0" || got.UpdateAvailable == nil || !*got.UpdateAvailable {
		t.Errorf("version = %+v, want latest v1.0.0 with an update available", got)
	}
	after := decodeJSON[domain.Version](t, e.do(http.MethodGet, "/api/system/version", nil))
	if after.LatestVersion == nil || *after.LatestVersion != "v1.0.0" || after.UpdateAvailable == nil || !*after.UpdateAvailable {
		t.Errorf("GET version = %+v, want what the check found", after)
	}
	if body := e.do(http.MethodGet, "/api/system/changelog", nil).Body.String(); body != "# v1.0.0 changelog\n" {
		t.Errorf("changelog = %.40q..., want the v1.0.0 changelog", body)
	}
}

func TestSystemCheckVersionUpToDate(t *testing.T) {
	setBuildVersion(t, "v1.0.0")
	e := newTestEnv(t)

	rec := e.do(http.MethodPost, "/api/system/version", nil)
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[domain.Version](t, rec)
	if got.LatestVersion == nil || *got.LatestVersion != "v1.0.0" || got.UpdateAvailable == nil || *got.UpdateAvailable {
		t.Errorf("version = %+v, want latest v1.0.0 and up to date", got)
	}
}

// Every press reaches GitHub: a release out since the last check is found
// straight away, not after the cache runs out.
func TestSystemCheckVersionSkipsCache(t *testing.T) {
	setBuildVersion(t, "v1.0.0")
	e := newTestEnv(t)
	assertStatus(t, e.do(http.MethodPost, "/api/system/version", nil), http.StatusOK)

	e.github.mu.Lock()
	e.github.tag = "v1.1.0"
	e.github.changelogs["v1.1.0"] = "# v1.1.0 changelog\n"
	e.github.mu.Unlock()

	rec := e.do(http.MethodPost, "/api/system/version", nil)
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[domain.Version](t, rec)
	if got.LatestVersion == nil || *got.LatestVersion != "v1.1.0" {
		latest := "unset"
		if got.LatestVersion != nil {
			latest = *got.LatestVersion
		}
		t.Errorf("latest_version = %s, want v1.1.0", latest)
	}
	if got.UpdateAvailable == nil || !*got.UpdateAvailable {
		t.Error("update_available is not true, want an update available")
	}
}

// GitHub being unreachable is its fault, not ours: 502, and the version still reads.
func TestSystemCheckVersionGitHubDownIsBadGateway(t *testing.T) {
	setBuildVersion(t, "v1.0.0")
	e := newTestEnv(t)
	e.github.srv.Close()

	assertStatus(t, e.do(http.MethodPost, "/api/system/version", nil), http.StatusBadGateway)

	rec := e.do(http.MethodGet, "/api/system/version", nil)
	assertStatus(t, rec, http.StatusOK)
	if got := decodeJSON[domain.Version](t, rec); got.Version != "v1.0.0" || got.LatestVersion != nil {
		t.Errorf("version = %+v, want the build's own with no latest version", got)
	}
}

// The release was found but its changelog wasn't: still GitHub's fault, so 502.
func TestSystemCheckVersionMissingChangelogIsBadGateway(t *testing.T) {
	setBuildVersion(t, "v0.9.0")
	e := newTestEnv(t)
	e.github.mu.Lock()
	delete(e.github.changelogs, "v1.0.0")
	e.github.mu.Unlock()

	assertStatus(t, e.do(http.MethodPost, "/api/system/version", nil), http.StatusBadGateway)
	if body := e.do(http.MethodGet, "/api/system/changelog", nil).Body.String(); body != string(trackersquared.Changelog) {
		t.Error("changelog is not the embedded CHANGELOG.md")
	}
}
