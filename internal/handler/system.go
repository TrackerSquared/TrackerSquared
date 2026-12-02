package handler

import (
	"net/http"

	trackersquared "github.com/TrackerSquared/TrackerSquared"
	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type SystemHandler struct {
}

func NewSystemHandler() *SystemHandler {
	return &SystemHandler{}
}

func (h *SystemHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/version", domain.SystemReadScope, h.getVersion) // TODO: BREAKING: remove route
	mux.HandleFunc("GET /api/system/version", domain.SystemReadScope, h.getVersion)
	mux.HandleFunc("GET /api/system/changelog", domain.SystemReadScope, h.getChangelog)
}

func (h *SystemHandler) getVersion(w http.ResponseWriter, r *http.Request) {
	version := struct {
		Version string `json:"version"`
		Commit  string `json:"commit"`
	}{
		Version: config.Version,
		Commit:  config.Commit,
	}
	sendJSON(w, http.StatusOK, version)
}

func (h *SystemHandler) getChangelog(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	w.Write(trackersquared.Changelog)
}
