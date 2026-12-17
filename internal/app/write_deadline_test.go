package app

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// The server's write timeout is shorter than a multi-step definition takes, so
// routes that wait on a tracker must still answer once it has replied.
const (
	deadlineWriteTimeout = 200 * time.Millisecond
	deadlineStepDelay    = 120 * time.Millisecond
)

func slowStats(w http.ResponseWriter, r *http.Request) {
	time.Sleep(deadlineStepDelay)
	respond(http.StatusOK, fakeStatsBody)(w, r)
}

func threeSteps() []domain.StepsDef {
	steps := make([]domain.StepsDef, 3)
	for i, name := range []string{"one", "two", "three"} {
		steps[i] = statsStep()
		steps[i].Name = name
	}
	return steps
}

// serveWithWriteTimeout serves h over a real connection with the given write timeout,
// as the production server does.
func serveWithWriteTimeout(t *testing.T, h http.Handler) *httptest.Server {
	t.Helper()
	srv := httptest.NewUnstartedServer(h)
	srv.Config.WriteTimeout = deadlineWriteTimeout
	srv.Start()
	t.Cleanup(srv.Close)
	return srv
}

func sendOverConnection(t *testing.T, srv *httptest.Server, method, path string, body any) int {
	t.Helper()
	var r io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			t.Fatalf("marshal: %v", err)
		}
		r = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, srv.URL+path, r)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := srv.Client().Do(req)
	if err != nil {
		t.Fatalf("%s %s: no response (cut off by the write timeout?): %v", method, path, err)
	}
	defer resp.Body.Close()
	io.Copy(io.Discard, resp.Body)
	return resp.StatusCode
}

func TestSlowTrackerRoutesOutliveWriteTimeout(t *testing.T) {
	t.Run("credentials test", func(t *testing.T) {
		e := newTestEnv(t)
		site := e.newFakeSite("dlt", slowStats)
		site.def.Steps = threeSteps()
		srv := serveWithWriteTimeout(t, e.mux)

		got := sendOverConnection(t, srv, http.MethodPost, credsURL(site.tracker.Slug)+"/test", map[string]any{"api_key": "key"})
		if got != http.StatusOK {
			t.Errorf("status = %d, want %d", got, http.StatusOK)
		}
	})

	t.Run("credentials save", func(t *testing.T) {
		e := newTestEnv(t)
		site := e.newFakeSite("dls", slowStats)
		site.def.Steps = threeSteps()
		srv := serveWithWriteTimeout(t, e.mux)

		got := sendOverConnection(t, srv, http.MethodPatch, credsURL(site.tracker.Slug), map[string]any{"api_key": "key"})
		if got != http.StatusNoContent {
			t.Errorf("status = %d, want %d", got, http.StatusNoContent)
		}
	})

	t.Run("source sync", func(t *testing.T) {
		e := newTestEnv(t)
		site := e.syncSite(slowStats)
		site.def.Steps = threeSteps()
		srv := serveWithWriteTimeout(t, e.mux)

		got := sendOverConnection(t, srv, http.MethodPost, syncURL(site.tracker.Slug, "api"), nil)
		if got != http.StatusNoContent {
			t.Errorf("status = %d, want %d", got, http.StatusNoContent)
		}
	})

	t.Run("prowlarr import", func(t *testing.T) {
		e := newImportEnv(t, func(w http.ResponseWriter, r *http.Request) {
			time.Sleep(deadlineWriteTimeout + deadlineStepDelay)
			respond(http.StatusOK, fakeStatsBody)(w, r)
		})
		srv := serveWithWriteTimeout(t, e.mux)

		got := sendOverConnection(t, srv, http.MethodPost, importURL, importBody("alpha", 10))
		if got != http.StatusCreated {
			t.Errorf("status = %d, want %d", got, http.StatusCreated)
		}
	})
}
