package app

import (
	"bufio"
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// seedNotification stores a notification created at the given time.
func (e *testEnv) seedNotification(title string, createdAt time.Time, read bool) int64 {
	e.t.Helper()
	res, err := e.db.Exec(`INSERT INTO notifications(type, title, message, actions, is_read, created_at) VALUES ('info', ?, 'm', '[]', ?, ?)`,
		title, read, createdAt.UTC().Format(time.DateTime))
	if err != nil {
		e.t.Fatalf("seed notification: %v", err)
	}
	id, _ := res.LastInsertId()
	return id
}

func (e *testEnv) listNotifications(query string) []string {
	e.t.Helper()
	rec := e.do(http.MethodGet, "/api/notifications"+query, nil)
	assertStatus(e.t, rec, http.StatusOK)
	titles := []string{}
	for _, n := range decodeJSON[[]domain.Notification](e.t, rec) {
		titles = append(titles, n.Title)
	}
	return titles
}

func TestListNotifications(t *testing.T) {
	e := newTestEnv(t)
	base := time.Now().UTC().Add(-time.Hour)
	e.seedNotification("old read", base, true)
	e.seedNotification("middle", base.Add(time.Minute), false)
	e.seedNotification("newest", base.Add(2*time.Minute), false)

	if got := e.listNotifications(""); strings.Join(got, ",") != "newest,middle,old read" {
		t.Errorf("all = %v, want newest first", got)
	}
	if got := e.listNotifications("?unread_only=true"); strings.Join(got, ",") != "newest,middle" {
		t.Errorf("unread = %v, want [newest middle]", got)
	}
}

// B53: unread_only means what it says, and anything else is rejected rather than guessed.
func TestListNotificationsUnreadOnlyValues(t *testing.T) {
	e := newTestEnv(t)
	e.seedNotification("read", time.Now().Add(-time.Hour), true)
	e.seedNotification("unread", time.Now(), false)
	if got := e.listNotifications("?unread_only=false"); len(got) != 2 {
		t.Errorf("B53: unread_only=false listed %v, want both", got)
	}
	if rec := e.do(http.MethodGet, "/api/notifications?unread_only=maybe", nil); rec.Code != http.StatusBadRequest {
		t.Errorf("B53: unread_only=maybe status = %d, want 400", rec.Code)
	}
}

// B53: no notifications is [], not null.
func TestListNotificationsEmptyIsArray(t *testing.T) {
	e := newTestEnv(t)
	for _, q := range []string{"", "?unread_only=true"} {
		rec := e.do(http.MethodGet, "/api/notifications"+q, nil)
		assertStatus(t, rec, http.StatusOK)
		if body := strings.TrimSpace(rec.Body.String()); body != "[]" {
			t.Errorf("B53: GET /api/notifications%s = %s, want []", q, body)
		}
	}
}

func TestMarkNotificationRead(t *testing.T) {
	e := newTestEnv(t)
	id := e.seedNotification("n", time.Now(), false)
	e.seedNotification("other", time.Now(), false)
	readURL := fmt.Sprintf("/api/notifications/%d/read", id)

	rec := e.do(http.MethodPut, readURL, map[string]any{"is_read": true})
	if rec.Code < 200 || rec.Code > 299 {
		t.Fatalf("mark read: status = %d", rec.Code)
	}
	if got := e.listNotifications("?unread_only=true"); len(got) != 1 || got[0] != "other" {
		t.Errorf("unread after marking = %v, want [other]", got)
	}
	e.do(http.MethodPut, readURL, map[string]any{"is_read": false})
	if got := e.listNotifications("?unread_only=true"); len(got) != 2 {
		t.Errorf("unread after unmarking = %v, want both", got)
	}

	cases := []struct {
		name, path string
		body       any
		want       int
		bug        string
	}{
		{"unknown id", "/api/notifications/999/read", map[string]any{"is_read": true}, http.StatusNotFound, ""},
		{"bad id", "/api/notifications/abc/read", map[string]any{"is_read": true}, http.StatusBadRequest, ""},
		{"unknown field", readURL, map[string]any{"read": true}, http.StatusBadRequest, ""},
		{"empty body object", readURL, map[string]any{}, http.StatusBadRequest, "B53: "},
		{"wrong type", readURL, map[string]any{"is_read": "yes"}, http.StatusBadRequest, ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e.do(http.MethodPut, readURL, map[string]any{"is_read": true})
			before := e.snapshotTables("notifications")
			if rec := e.do(http.MethodPut, c.path, c.body); rec.Code != c.want {
				t.Errorf("%sstatus = %d, want %d", c.bug, rec.Code, c.want)
			}
			e.assertTablesUnchanged(before)
		})
	}
}

func TestDeleteNotification(t *testing.T) {
	e := newTestEnv(t)
	id := e.seedNotification("gone", time.Now(), false)
	e.seedNotification("kept", time.Now(), false)
	rec := e.do(http.MethodDelete, fmt.Sprintf("/api/notifications/%d", id), nil)
	if rec.Code < 200 || rec.Code > 299 {
		t.Fatalf("delete: status = %d", rec.Code)
	}
	if got := e.listNotifications(""); len(got) != 1 || got[0] != "kept" {
		t.Errorf("left = %v, want [kept]", got)
	}
	before := e.snapshotTables("notifications")
	if rec := e.do(http.MethodDelete, "/api/notifications/999", nil); rec.Code != http.StatusNotFound {
		t.Errorf("delete unknown: status = %d, want 404", rec.Code)
	}
	if rec := e.do(http.MethodDelete, "/api/notifications/abc", nil); rec.Code != http.StatusBadRequest {
		t.Errorf("delete bad id: status = %d, want 400", rec.Code)
	}
	e.assertTablesUnchanged(before)
}

// The stream pushes each new notification to a connected client as an SSE data line.
func TestNotificationStream(t *testing.T) {
	e := newTestEnv(t)
	srv := httptest.NewServer(e.mux)
	defer srv.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	lines := make(chan string, 10)
	go func() {
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL+"/api/events", nil)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			return
		}
		defer resp.Body.Close()
		if ct := resp.Header.Get("Content-Type"); ct != "text/event-stream" {
			lines <- "content-type " + ct
			return
		}
		sc := bufio.NewScanner(resp.Body)
		if err := sc.Err(); err != nil {
			panic(err.Error())
		}
		for sc.Scan() {
			if strings.HasPrefix(sc.Text(), "data: ") {
				lines <- sc.Text()
			}
		}
	}()

	// the subscription can't be observed, so keep sending until the stream sees one
	send := map[string]any{"action_type": "notification", "action_target": "send", "action_payload": map[string]string{"type": "info", "title": "streamed", "message": "m"}}
	tick := time.NewTicker(50 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case line := <-lines:
			if !strings.Contains(line, `"type":"notification"`) || !strings.Contains(line, `"title":"streamed"`) {
				t.Errorf("stream line = %s, want a notification event carrying the streamed notification", line)
			}
			return
		case <-tick.C:
			assertStatus(t, e.do(http.MethodPost, "/api/actions/execute", send), http.StatusNoContent)
		case <-ctx.Done():
			t.Fatalf("no notification arrived on the stream")
		}
	}
}
