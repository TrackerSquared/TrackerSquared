package handler

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
)

func stream(ctxChan <-chan struct{}, w http.ResponseWriter, dataChan <-chan any) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	for {
		select {
		case <-ctxChan:
			return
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
		}
	}
}
