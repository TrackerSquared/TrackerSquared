package handler

import (
	"errors"
	"net/http"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
)

type SystemHandler struct {
	system *service.SystemService
}

func NewSystemHandler(
	system *service.SystemService,
) *SystemHandler {
	return &SystemHandler{
		system: system,
	}
}

func (h *SystemHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/version", domain.SystemReadScope, h.getVersion) // TODO: BREAKING: remove route
	mux.HandleFunc("GET /api/system/version", domain.SystemReadScope, h.getVersion)
	mux.HandleFunc("POST /api/system/version", domain.SystemWriteScope, h.checkVersion)
	mux.HandleFunc("GET /api/system/changelog", domain.SystemReadScope, h.getChangelog)
	mux.HandleFunc("GET /api/system/info", domain.SystemReadScope, h.getInfo)
}

func (h *SystemHandler) getInfo(w http.ResponseWriter, r *http.Request) {
	sendJSON(w, http.StatusOK, h.system.GetInfo())
}

func (h *SystemHandler) getVersion(w http.ResponseWriter, r *http.Request) {
	version, err := h.system.GetVersion(r.Context())
	if err != nil {
		httpError(w, http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, version)
}

func (h *SystemHandler) checkVersion(w http.ResponseWriter, r *http.Request) {
	err := h.system.UpdateLatestVersion(r.Context())
	if err != nil {
		if errors.Is(err, domain.ErrUpstreamUnreachable) {
			http.Error(w, "could not reach github", http.StatusBadGateway)
			return
		}
		serverError(w, r, "failed to check for updates", err)
		return
	}
	h.getVersion(w, r)
}

func (h *SystemHandler) getChangelog(w http.ResponseWriter, r *http.Request) {
	changelog := h.system.GetChangelog(r.Context())

	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	w.Write(changelog)
}
