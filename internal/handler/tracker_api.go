package handler

import (
	"encoding/json"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"log/slog"
	"net/http"
)

type trackerHandler struct {
	trackerService   *service.TrackerService
	dataPointService *service.DataPointService
}

func NewTrackerHandler(
	trackerService *service.TrackerService,
	dataPointService *service.DataPointService,
) *trackerHandler {
	return &trackerHandler{
		trackerService:   trackerService,
		dataPointService: dataPointService,
	}
}

func (h *trackerHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/trackers", domain.TrackersReadScope, h.getTrackers)
	mux.HandleFunc("POST /api/trackers", domain.TrackersWriteScope, h.addTracker)
	mux.HandleFunc("GET /api/trackers/{slug}", domain.TrackersReadScope, h.getTracker)
	mux.HandleFunc("PATCH /api/trackers/{slug}", domain.TrackersWriteScope, h.updateTracker)
	mux.HandleFunc("DELETE /api/trackers/{slug}", domain.TrackersWriteScope, h.deleteTracker)
}

func (h *trackerHandler) getTrackers(w http.ResponseWriter, r *http.Request) {
	shouldIncludeStats := r.URL.Query().Get("include_stats") == "true"

	if !shouldIncludeStats {
		trackers, err := h.trackerService.ListTrackers(r.Context())
		if err != nil {
			http.Error(w, "failed to get trackers", http.StatusInternalServerError)
			return
		}
		sendJSON(w, http.StatusOK, trackers)
		return
	}

	query := r.URL.Query()

	filter, err := getFilterTimesFromQuery(query)
	if err != nil {
		http.Error(w, "bad time queries", http.StatusBadRequest)
		return
	}

	trackers, err := h.dataPointService.ListTrackerWithStats(r.Context(), *filter)
	if err != nil {
		http.Error(w, "couldnt list trackers with stats", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, trackers)
}

func (h *trackerHandler) addTracker(w http.ResponseWriter, r *http.Request) {
	var trackerRequest CreateTrackerRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(&trackerRequest); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	tracker := trackerRequest.toTracker()
	if err := tracker.Validate(); err != nil {
		slog.Debug("tracker failed validation", "tracker", tracker, "error", err)
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	err := h.trackerService.AddTracker(r.Context(), tracker)
	if err != nil {
		slog.Error("failed to add tracker", "tracker", tracker, "error", err)
		if errors.Is(err, domain.ErrConstraintConflict) {
			http.Error(w, "a tracker with this URL or slug already exists", http.StatusConflict)
			return
		}
		if errors.Is(err, domain.ErrConflict) {
			http.Error(w, "a tracker with this slug already exists", http.StatusConflict)
			return
		}
		if errors.Is(err, domain.ErrDefinitionNotFound) {
			http.Error(w, "slug does not match existing definition", http.StatusBadRequest)
			return
		}
		http.Error(w, "failed to add tracker", http.StatusInternalServerError)
		return
	}

	sendJSON(w, http.StatusCreated, tracker)
}

func (h *trackerHandler) getTracker(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	shouldIncludeStats := r.URL.Query().Get("include_stats") == "true"
	tracker, err := h.trackerService.GetTracker(r.Context(), slug)
	if err != nil {
		slog.Error("failed to get tracker", "slug", slug, "shouldIncludeStats", shouldIncludeStats, "error", err)
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}
	if !shouldIncludeStats {
		sendJSON(w, http.StatusOK, tracker)
		return
	}

	query := r.URL.Query()

	filter, err := getFilterTimesFromQuery(query)
	if err != nil {
		http.Error(w, "bad time queries", http.StatusBadRequest)
		return
	}

	trackerStats, err := h.dataPointService.ListStats(r.Context(), tracker.Slug, *filter)
	if err != nil {
		http.Error(w, "couldnt list trackers with stats", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, trackerStats)
}

func (h *trackerHandler) updateTracker(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")

	tracker, err := h.trackerService.GetTracker(r.Context(), slug)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	var trackerRequest UpdateTrackerRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err = dec.Decode(&trackerRequest); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	trackerRequest.applyTo(tracker)

	if err = tracker.Validate(); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	err = h.trackerService.UpdateTracker(r.Context(), tracker)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "tracker not found", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrConstraintConflict) {
			http.Error(w, "a tracker with this URL or slug already exists", http.StatusConflict)
			return
		}
		http.Error(w, "failed to update tracker", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
	w.Write([]byte("200 OK"))
}

func (h *trackerHandler) deleteTracker(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")

	err := h.trackerService.DeleteTracker(r.Context(), slug)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "tracker not found", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to delete", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
