package handler

import (
	"bufio"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

// sseFrame is one dispatched server-sent event: the lines between two blank lines.
type sseFrame struct {
	event    string   // the event: field, empty for the default "message"
	data     []string // each data: field
	comments []string // lines starting with ':'
}

// parseSSE splits a body the way a browser's EventSource does.
func parseSSE(t *testing.T, body string) []sseFrame {
	t.Helper()
	var frames []sseFrame
	var cur sseFrame
	sc := bufio.NewScanner(strings.NewReader(body))
	for sc.Scan() {
		line := sc.Text()
		switch {
		case line == "":
			frames = append(frames, cur)
			cur = sseFrame{}
		case strings.HasPrefix(line, ":"):
			cur.comments = append(cur.comments, line)
		case strings.HasPrefix(line, "event: "):
			cur.event = strings.TrimPrefix(line, "event: ")
		case strings.HasPrefix(line, "data: "):
			cur.data = append(cur.data, strings.TrimPrefix(line, "data: "))
		default:
			t.Errorf("unexpected SSE line %q", line)
		}
	}
	return frames
}

// dataOf returns every data payload a browser would deliver, in order.
func dataOf(frames []sseFrame) []string {
	var out []string
	for _, f := range frames {
		out = append(out, f.data...)
	}
	return out
}

func TestStream_SetsEventStreamHeaders(t *testing.T) {
	w := httptest.NewRecorder()
	ch := make(chan int)
	close(ch)

	stream(make(chan struct{}), w, ch)

	if got := w.Header().Get("Content-Type"); got != "text/event-stream" {
		t.Errorf("Content-Type = %q, want text/event-stream", got)
	}
	if got := w.Header().Get("Cache-Control"); got != "no-cache" {
		t.Errorf("Cache-Control = %q, want no-cache", got)
	}
}

func TestStream_SendsEachValueAsJSONData(t *testing.T) {
	w := httptest.NewRecorder()
	ch := make(chan string, 2)
	ch <- "seedpool"
	ch <- "other"
	close(ch)

	stream(make(chan struct{}), w, ch)

	got := dataOf(parseSSE(t, w.Body.String()))
	want := []string{`"seedpool"`, `"other"`, `{}`}
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Errorf("data = %q, want %q", got, want)
	}
}

func TestStream_ClosedChannelEndsWithDoneEvent(t *testing.T) {
	w := httptest.NewRecorder()
	ch := make(chan string)
	close(ch)

	stream(make(chan struct{}), w, ch)

	frames := parseSSE(t, w.Body.String())
	if len(frames) == 0 || frames[len(frames)-1].event != "done" {
		t.Errorf("frames = %+v, want a final done event", frames)
	}
}

func TestStream_ReturnsWhenClientLeaves(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		w := httptest.NewRecorder()
		done := make(chan struct{})
		returned := make(chan struct{})
		go func() {
			stream(done, w, make(chan string))
			close(returned)
		}()

		close(done)
		synctest.Wait()
		select {
		case <-returned:
		default:
			t.Fatal("stream still running after the client left")
		}
	})
}

// A ping keeps an idle connection open through proxies. It must be a whole comment line,
// so the event after it still arrives.
func TestStream_PingDoesNotSwallowNextEvent(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		w := httptest.NewRecorder()
		ch := make(chan string)
		done := make(chan struct{})
		go stream(done, w, ch)

		time.Sleep(31 * time.Second)
		synctest.Wait()
		ch <- "seedpool"
		synctest.Wait()
		close(done)
		synctest.Wait()

		frames := parseSSE(t, w.Body.String())
		var pings int
		for _, f := range frames {
			pings += len(f.comments)
		}
		if pings == 0 {
			t.Errorf("no ping comment after 31s idle, body %q", w.Body.String())
		}
		if got := dataOf(frames); len(got) != 1 || got[0] != `"seedpool"` {
			t.Errorf("data = %q, want [\"seedpool\"]; body %q", got, w.Body.String())
		}
	})
}

// An idle subscription keeps pinging for as long as it is open, not just once.
func TestStream_PingsRepeatWhileIdle(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		w := httptest.NewRecorder()
		done := make(chan struct{})
		go stream(done, w, make(chan string))

		time.Sleep(95 * time.Second)
		synctest.Wait()
		close(done)
		synctest.Wait()

		pings := strings.Count(w.Body.String(), ": ping")
		if pings < 3 {
			t.Errorf("pings in 95s idle = %d, want at least 3 (every 30s); body %q", pings, w.Body.String())
		}
	})
}
