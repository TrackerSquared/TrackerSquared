package handler

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"time"
)

func stream[T any](ctxChan <-chan struct{}, w http.ResponseWriter, dataChan <-chan T) {
	rc := http.NewResponseController(w)
	_ = rc.SetWriteDeadline(time.Time{})

	pingDuration := 30 * time.Second
	pingTimer := time.NewTimer(pingDuration)

	flusher, ok := w.(http.Flusher)
	if !ok {
		slog.Error("streaming unsupported by response writer")
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	flusher.Flush()

	for {
		select {
		case <-ctxChan:
			return
		case <-pingTimer.C:
			fmt.Fprint(w, ": ping\n\n")
			flusher.Flush()
			pingTimer.Reset(pingDuration)
		case n, ok := <-dataChan:
			if !ok {
				fmt.Fprintf(w, "event: done\n")
				fmt.Fprintf(w, "data: %s\n\n", "{}")
				flusher.Flush()
				return
			}
			data, err := json.Marshal(n)
			if err != nil {
				slog.Error("failed to marshal stream data", "error", err)
				continue
			}
			fmt.Fprintf(w, "data: %s\n\n", data)
			flusher.Flush()
			pingTimer.Reset(pingDuration)
		}
	}
}
