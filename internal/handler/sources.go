package handler

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
)

type SourcesHandler struct {
	sourcesService *service.SourcesService
	trackers       *service.TrackerService
	syncService    *service.SyncService
}

func NewSourcesHandler(
	sourcesService *service.SourcesService,
	trackers *service.TrackerService,
	syncService *service.SyncService,

) *SourcesHandler {
	return &SourcesHandler{
		sourcesService: sourcesService,
		trackers:       trackers,
		syncService:    syncService,
	}
}

func (h *SourcesHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/trackers/{slug}/sources", domain.SourcesReadScope, h.getSources)
	mux.HandleFunc("POST /api/trackers/{slug}/sources/{source}", domain.SourcesWriteScope, h.enableSource)
	mux.HandleFunc("PUT /api/trackers/{slug}/sources/{source}", domain.SourcesWriteScope, h.updateSourceFrequency)
	mux.HandleFunc("DELETE /api/trackers/{slug}/sources/{source}", domain.SourcesWriteScope, h.disableSource)
	mux.HandleFunc("POST /api/trackers/{slug}/sources/{source}/sync", domain.SourcesWriteScope, h.syncSource)
	mux.HandleFunc("POST /api/trackers/sync", domain.SourcesWriteScope, h.syncAllSources)
	mux.HandleFunc("GET /api/trackers/events", domain.SourcesReadScope, h.streamSourceEvents)
}

func (h *SourcesHandler) getSources(w http.ResponseWriter, r *http.Request) {
	trackerSlug, err := existingSlug(r.Context(), h.trackers, r.PathValue("slug"))
	if err != nil {
		http.Error(w, "tracker not found", http.StatusNotFound)
		return
	}
	sources, err := h.sourcesService.ListTrackerSources(r.Context(), trackerSlug)
	if err != nil {
		http.Error(w, "failed to get tracker sources", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, sources)
}

func (h *SourcesHandler) enableSource(w http.ResponseWriter, r *http.Request) {
	source := domain.DataSource(r.PathValue("source"))
	if !source.Validate() {
		http.Error(w, "bad source", http.StatusBadRequest)
		return
	}
	trackerSlug, err := existingSlug(r.Context(), h.trackers, r.PathValue("slug"))
	if err != nil {
		http.Error(w, "tracker not found", http.StatusNotFound)
		return
	}

	var frequency struct {
		Frequency int64 `json:"frequency_seconds"`
	}
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err = dec.Decode(&frequency); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	if frequency.Frequency <= 0 {
		http.Error(w, "frequency must be > 0", http.StatusBadRequest)
		return
	}

	err = h.sourcesService.EnableSource(r.Context(), trackerSlug, source, frequency.Frequency)
	if errors.Is(err, domain.ErrConflict) {
		http.Error(w, "source already enabled", http.StatusConflict)
		return
	}
	if err != nil {
		http.Error(w, "failed to enable source", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusCreated, frequency)
}

func (h *SourcesHandler) updateSourceFrequency(w http.ResponseWriter, r *http.Request) {
	source := domain.DataSource(r.PathValue("source"))
	if !source.Validate() {
		http.Error(w, "bad source", http.StatusBadRequest)
		return
	}
	trackerSlug, err := existingSlug(r.Context(), h.trackers, r.PathValue("slug"))
	if err != nil {
		http.Error(w, "tracker not found", http.StatusNotFound)
		return
	}

	var frequency struct {
		Frequency int64 `json:"frequency_seconds"`
	}
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err = dec.Decode(&frequency); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	if frequency.Frequency <= 0 {
		http.Error(w, "frequency must be > 0", http.StatusBadRequest)
		return
	}

	err = h.sourcesService.Update(r.Context(), trackerSlug, source, frequency.Frequency)
	if errors.Is(err, domain.ErrNotFound) {
		http.Error(w, "source doesnt exist!", http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, "failed to update source", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (h *SourcesHandler) disableSource(w http.ResponseWriter, r *http.Request) {
	source := domain.DataSource(r.PathValue("source"))
	if !source.Validate() {
		http.Error(w, "bad source", http.StatusBadRequest)
		return
	}
	trackerSlug, err := existingSlug(r.Context(), h.trackers, r.PathValue("slug"))
	if err != nil {
		http.Error(w, "tracker not found", http.StatusNotFound)
		return
	}

	err = h.sourcesService.DisableSource(r.Context(), trackerSlug, source)
	if err != nil {
		http.Error(w, "failed to disable source", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (h *SourcesHandler) syncSource(w http.ResponseWriter, r *http.Request) {
	trackerSlug, err := existingSlug(r.Context(), h.trackers, r.PathValue("slug"))
	if err != nil {
		http.Error(w, "tracker not found", http.StatusNotFound)
		return
	}
	source := domain.DataSource(r.PathValue("source"))
	if !source.Validate() {
		http.Error(w, "bad source", http.StatusBadRequest)
		return
	}

	err = h.syncService.SyncTrackerStats(r.Context(), trackerSlug, source)
	if err != nil {
		slog.Warn("error with syncing to tracker", "tracker_slug", trackerSlug, "source", source, "error", err)
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "not found", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrDisabled) {
			http.Error(w, "source disabled", http.StatusConflict)
			return
		}
		if errors.Is(err, domain.ErrInvalidCredentials) {
			http.Error(w, "credentials rejected by api", http.StatusUnprocessableEntity)
			return
		}
		if errors.Is(err, domain.ErrUpstreamUnreachable) {
			http.Error(w, "could not make tracker request", http.StatusBadGateway)
			return
		}
		if errors.Is(err, domain.ErrResponseNotMatching) {
			http.Error(w, "response from tracker does not match definition", http.StatusBadGateway)
			return
		}
		if errors.Is(err, domain.ErrNotConfigured) {
			http.Error(w, "source not configured", http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrMissingCredentials) {
			http.Error(w, "missing credentials", http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrTrackerNotDefined) {
			http.Error(w, "tracker missing definition", http.StatusBadRequest)
			return
		}
		http.Error(w, "could not complete sync", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *SourcesHandler) syncAllSources(w http.ResponseWriter, r *http.Request) {
	var slugs []string
	if slugsStr := r.URL.Query().Get("slugs"); slugsStr != "" {
		slugs = strings.Split(slugsStr, ",")
	}
	trackers, err := h.trackers.ListBySlugs(r.Context(), slugs)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "unknown tracker slug", http.StatusNotFound)
			return
		}

		http.Error(w, "failed to get trackers", http.StatusInternalServerError)
		return
	}
	sources, err := h.sourcesService.ListTrackersSources(r.Context())
	if err != nil {
		http.Error(w, "failed to get sources", http.StatusInternalServerError)
		return
	}

	resultChan := h.syncService.SyncTrackers(trackers, sources)
	stream(r.Context().Done(), w, resultChan)
}

func (h *SourcesHandler) streamSourceEvents(w http.ResponseWriter, r *http.Request) {

}
