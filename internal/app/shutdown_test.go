package app

import (
	"bufio"
	"context"
	"errors"
	"net"
	"net/http"
	"strings"
	"testing"
	"time"
)

// Shutting the server down as main.go does must not wait for an open notification stream:
// StopStreams ends it, so Shutdown returns well inside its timeout and the client sees the
// stream end.
func TestShutdownEndsNotificationStream(t *testing.T) {
	e := newTestEnv(t)

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	server := &http.Server{Handler: e.mux, WriteTimeout: 10 * time.Second}
	server.RegisterOnShutdown(e.app.StopStreams)
	serveErr := make(chan error, 1)
	go func() { serveErr <- server.Serve(ln) }()
	t.Cleanup(func() { server.Close() })

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	lines := make(chan string, 10)
	streamEnded := make(chan struct{})
	go func() {
		defer close(streamEnded)
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, "http://"+ln.Addr().String()+"/api/notifications/stream", nil)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			return
		}
		defer resp.Body.Close()
		sc := bufio.NewScanner(resp.Body)
		for sc.Scan() {
			if strings.HasPrefix(sc.Text(), "data: ") {
				lines <- sc.Text()
			}
		}
	}()

	// The subscription can't be observed directly, so send until one arrives: then the
	// stream is open and subscribed.
	send := map[string]any{"action_type": "notification", "action_target": "send", "action_payload": map[string]string{"type": "info", "title": "before shutdown", "message": "m"}}
	tick := time.NewTicker(50 * time.Millisecond)
	defer tick.Stop()
waitForStream:
	for {
		select {
		case <-lines:
			break waitForStream
		case <-tick.C:
			assertStatus(t, e.do(http.MethodPost, "/api/actions/execute", send), http.StatusNoContent)
		case <-ctx.Done():
			t.Fatal("stream never delivered a notification")
		}
	}

	shutdownCtx, cancelShutdown := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancelShutdown()
	start := time.Now()
	if err := server.Shutdown(shutdownCtx); err != nil {
		t.Fatalf("Shutdown after %v: %v, want it to finish without waiting out the timeout", time.Since(start), err)
	}
	if took := time.Since(start); took > 2*time.Second {
		t.Errorf("Shutdown took %v, want the open stream to end promptly", took)
	}

	select {
	case <-streamEnded:
	case <-time.After(2 * time.Second):
		t.Error("client stream still open after Shutdown")
	}
	if err := <-serveErr; !errors.Is(err, http.ErrServerClosed) {
		t.Errorf("Serve returned %v, want http.ErrServerClosed", err)
	}
}
