package app

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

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
	for _, path := range []string{"/api/system/version", "/api/version", "/api/system/changelog"} {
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

	for _, path := range []string{"/api/system/version", "/api/version", "/api/system/changelog"} {
		t.Run(path, func(t *testing.T) {
			assertStatus(t, e.doWithKey(allowed, http.MethodGet, path, nil), http.StatusOK)
			assertStatus(t, e.doWithKey(other, http.MethodGet, path, nil), http.StatusForbidden)
		})
	}
}
