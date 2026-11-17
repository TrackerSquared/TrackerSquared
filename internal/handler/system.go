package handler

import (
	"github.com/TrackerSquared/TrackerSquared/internal/config"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"net/http"
)

type SystemHandler struct {
}

func NewSystemHandler() *SystemHandler {
	return &SystemHandler{}
}

func (h *SystemHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/version", domain.SystemReadScope, h.getVersion)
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
