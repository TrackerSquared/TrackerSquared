package handler

import (
	"encoding/json"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"log/slog"
	"net/http"
	"strconv"
)

type TargetsHandler struct {
	targetsRepo    domain.TargetsRepository
	targetsService *service.TargetService
	trackerFinder  domain.TrackerFinder
}

func NewTargetsHandler(
	targetsRepo domain.TargetsRepository,
	targetsService *service.TargetService,
	trackerFinder domain.TrackerFinder,
) *TargetsHandler {
	return &TargetsHandler{
		targetsRepo:    targetsRepo,
		targetsService: targetsService,
		trackerFinder:  trackerFinder,
	}
}

func (h *TargetsHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/targets", domain.TargetsReadScope, h.getTargets)
	mux.HandleFunc("GET /api/trackers/{slug}/targets", domain.TargetsReadScope, h.getTrackerTargets)
	mux.HandleFunc("POST /api/trackers/{slug}/targets", domain.TargetsWriteScope, h.addTarget)

	mux.HandleFunc("GET /api/targets/{trackerSlug}", domain.TargetsReadScope, h.getTarget)
	mux.HandleFunc("PUT /api/targets/{trackerSlug}", domain.TargetsWriteScope, h.updateTarget)
	mux.HandleFunc("DELETE /api/targets/{trackerSlug}", domain.TargetsWriteScope, h.deleteTarget)
}

func (h *TargetsHandler) getTargets(w http.ResponseWriter, r *http.Request) {
	targets, err := h.targetsService.GetTargets(r.Context())
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "target not found", http.StatusNotFound)
			return
		}
		http.Error(w, "could not get target", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, targets)
}

func (h *TargetsHandler) getTrackerTargets(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, slug)
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	targets, err := h.targetsService.GetTrackerTargets(r.Context(), trackerSlug)
	if err != nil {
		http.Error(w, "failed to get tracker targets", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, targets)
}

func (h *TargetsHandler) addTarget(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	_, err := existingSlug(r.Context(), h.trackerFinder, slug)
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	var target domain.Target
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err = dec.Decode(&target); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	if target.TrackerSlug != "" && target.TrackerSlug != slug {
		http.Error(w, "tracker slug does not match", http.StatusBadRequest)
		return
	}
	target.TrackerSlug = slug

	if !target.Validate() {
		slog.Debug("failed validation", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	if target.IsCompleted {
		http.Error(w, "cannot set completion via API call", http.StatusBadRequest)
		return
	}
	if target.TargetType == domain.MetricTarget {
		http.Error(w, "not implemented metrics", http.StatusNotImplemented)
		return
	}
	if target.TargetRef == "" {
		http.Error(w, "target ref cannot be empty", http.StatusBadRequest)
		return
	}

	err = h.targetsService.Create(r.Context(), &target)
	if err != nil {
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		http.Error(w, "could not create target", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusCreated, target)
}

func (h *TargetsHandler) getTarget(w http.ResponseWriter, r *http.Request) {
	targetID := r.PathValue("trackerSlug")
	id, err := strconv.ParseInt(targetID, 10, 64)
	if err != nil {
		http.Error(w, "bad target id", http.StatusBadRequest)
		return
	}

	target, err := h.targetsService.GetTarget(r.Context(), id)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "target not found", http.StatusNotFound)
			return
		}
		http.Error(w, "could not get target", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, target)
}

func (h *TargetsHandler) updateTarget(w http.ResponseWriter, r *http.Request) {
	targetID := r.PathValue("trackerSlug")
	id, err := strconv.ParseInt(targetID, 10, 64)
	if err != nil {
		http.Error(w, "bad target id", http.StatusBadRequest)
		return
	}

	var target domain.Target
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err = dec.Decode(&target); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	if target.ID != 0 && target.ID != id {
		http.Error(w, "target ID does not match body", http.StatusBadRequest)
		return
	}
	target.ID = id

	if !target.Validate() {
		slog.Debug("failed validation", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	if target.IsCompleted {
		http.Error(w, "cannot set completion via API call", http.StatusBadRequest)
		return
	}
	if target.TargetType == domain.MetricTarget {
		http.Error(w, "not implemented metrics", http.StatusNotImplemented)
		return
	}
	if target.TargetRef == "" {
		http.Error(w, "target ref cannot be empty", http.StatusBadRequest)
		return
	}

	err = h.targetsService.Update(r.Context(), &target)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "target not found", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		http.Error(w, "could not update target", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *TargetsHandler) deleteTarget(w http.ResponseWriter, r *http.Request) {
	targetID := r.PathValue("trackerSlug")
	id, err := strconv.ParseInt(targetID, 10, 64)
	if err != nil {
		http.Error(w, "bad target id", http.StatusBadRequest)
		return
	}

	err = h.targetsRepo.Delete(r.Context(), id)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "target not found", http.StatusNotFound)
			return
		}
		http.Error(w, "could not delete target", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
