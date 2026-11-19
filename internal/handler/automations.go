package handler

import (
	"encoding/json"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"log/slog"
	"net/http"
)

type automationHandler struct {
	automationService *service.AutomationService
	trackerFinder     domain.TrackerFinder
	actionDispatcher  *service.ActionDispatcher
}

func NewAutomationHandler(
	automationService *service.AutomationService,
	trackerFinder domain.TrackerFinder,
	actionDispatcher *service.ActionDispatcher,
) *automationHandler {
	return &automationHandler{
		automationService: automationService,
		trackerFinder:     trackerFinder,
		actionDispatcher:  actionDispatcher,
	}
}

func (h *automationHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/automations", domain.AutomationReadScope, h.getAutomations)
	mux.HandleFunc("POST /api/automations", domain.AutomationWriteScope, h.addAutomation)

	mux.HandleFunc("GET /api/automations/{id}", domain.AutomationReadScope, h.getAutomation)
	mux.HandleFunc("PATCH /api/automations/{id}", domain.AutomationWriteScope, h.patchAutomation)
	mux.HandleFunc("DELETE /api/automations/{id}", domain.AutomationWriteScope, h.deleteAutomation)
	mux.HandleFunc("POST /api/automations/{id}/test", domain.AutomationWriteScope, h.testAutomation)

	mux.HandleFunc("POST /api/automations/{id}/trackers", domain.AutomationWriteScope, h.addTrackerLink)
	mux.HandleFunc("PUT /api/automations/{id}/trackers", domain.AutomationWriteScope, h.replaceAutomationsTrackers)
	mux.HandleFunc("DELETE /api/automations/{a_id}/trackers/{id}", domain.AutomationWriteScope, h.deleteTrackerLink)

	mux.HandleFunc("GET /api/trackers/{slug}/automations", domain.AutomationReadScope, h.getTrackerAutomations)
	mux.HandleFunc("DELETE /api/trackers/{slug}/automations/{id}", domain.AutomationWriteScope, h.deleteTrackerLink)
}

func (h *automationHandler) getAutomations(w http.ResponseWriter, r *http.Request) {
	automations, err := h.automationService.GetAutomations(r.Context())
	if err != nil {
		http.Error(w, "internal server error", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, automations)
}

func (h *automationHandler) addAutomation(w http.ResponseWriter, r *http.Request) {
	var automationDTO struct {
		automationDTO
		TrackerSlugs []string `json:"tracker_slugs,omitempty"`
	}
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&automationDTO); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}

	if len(automationDTO.TrackerSlugs) == 0 {
		http.Error(w, "empty tracker ids", http.StatusBadRequest)
		return
	}
	trackerIDs, err := h.trackerFinder.GetIDsFromSlugs(r.Context(), automationDTO.TrackerSlugs)
	if err != nil {
		http.Error(w, "unknown slug", http.StatusNotFound)
		return
	}

	automation, err := automationDTO.toAutomation()
	if err != nil {
		http.Error(w, "automation invalid", http.StatusBadRequest)
		return
	}
	for _, a := range automation.Actions {
		if err = h.actionDispatcher.Validate(r.Context(), &a); err != nil {
			http.Error(w, "action invalid", http.StatusBadRequest)
			return
		}
	}

	err = h.automationService.AddAutomation(r.Context(), &automation, trackerIDs)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "couldn't find automation", http.StatusBadRequest)
			return
		}
		http.Error(w, "failed to add automation", http.StatusInternalServerError)
		return
	}

	sendJSON(w, http.StatusCreated, &automation)
}

func (h *automationHandler) getAutomation(w http.ResponseWriter, r *http.Request) {
	automationID := r.PathValue("id")
	automation, err := h.automationService.GetAutomation(r.Context(), automationID)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "automation not found", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		http.Error(w, "failed to get automation", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, automation)
}

func (h *automationHandler) patchAutomation(w http.ResponseWriter, r *http.Request) {
	automationID := r.PathValue("id")
	automation, err := h.automationService.GetAutomation(r.Context(), automationID)
	if err != nil {
		http.Error(w, "automation not found", http.StatusNotFound)
		return
	}
	dto := automationPatch{}

	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err = dec.Decode(&dto); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}

	err = dto.applyTo(automation)
	if err != nil {
		http.Error(w, "automation invalid", http.StatusBadRequest)
		return
	}
	for _, a := range automation.Actions {
		if err = h.actionDispatcher.Validate(r.Context(), &a); err != nil {
			http.Error(w, "action invalid", http.StatusBadRequest)
			return
		}
	}

	err = h.automationService.UpdateAutomation(r.Context(), automation, automationID)
	if err != nil {
		http.Error(w, "failed to update automation", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *automationHandler) deleteAutomation(w http.ResponseWriter, r *http.Request) {
	automationID := r.PathValue("id")
	err := h.automationService.DeleteAutomation(r.Context(), automationID)
	if err != nil {
		if errors.Is(err, domain.ErrAutomationNotFound) {
			http.Error(w, "automation not found", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to get automation", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *automationHandler) testAutomation(w http.ResponseWriter, r *http.Request) {
	automationID := r.PathValue("id")
	trackerSlug := r.URL.Query().Get("tracker_slug")
	err := h.automationService.TestAutomation(r.Context(), automationID, trackerSlug)
	if err != nil {
		if errors.Is(err, domain.ErrAutomationNotFound) {
			http.Error(w, "automation not found", http.StatusNotFound)
			return
		}
		http.Error(w, "test failed", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (h *automationHandler) getTrackerAutomations(w http.ResponseWriter, r *http.Request) {
	trackerID, err := h.trackerFinder.GetID(r.Context(), r.PathValue("slug"))
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	automations, err := h.automationService.GetTrackerAutomations(r.Context(), trackerID)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "not found", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to get automations", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, automations)
}

func (h *automationHandler) addTrackerLink(w http.ResponseWriter, r *http.Request) {
	automationID := r.PathValue("id")
	var payload struct {
		TrackerSlugs []string `json:"tracker_slugs"`
	}
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&payload); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}
	if len(payload.TrackerSlugs) == 0 {
		http.Error(w, "tracker slugs cannot be empty", http.StatusBadRequest)
		return
	}
	trackerIDs, err := h.trackerFinder.GetIDsFromSlugs(r.Context(), automationDTO.TrackerSlugs)
	if err != nil {
		http.Error(w, "unknown slug", http.StatusNotFound)
		return
	}
	err := h.automationService.AddTrackersLink(r.Context(), automationID, payload.TrTrackerSlugs	if err != nil {
		if errors.Is(err, domain.ErrAutomationNotFound) {
			http.Error(w, "couldn't find automation", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "couldn't find automation or tracker", http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		http.Error(w, "failed to add tracker links", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *automationHandler) replaceAutomationsTrackers(w http.ResponseWriter, r *http.Request) {
	automationID := r.PathValue("id")
	var payload struct {
		TrackerIDs []int64 `json:"tracker_ids"`
	}
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&payload); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}
	err := h.automationService.ReplaceAutomationLinks(r.Context(), automationID, payload.TrackerIDs)
	if err != nil {
		if errors.Is(err, domain.ErrAutomationNotFound) {
			http.Error(w, "couldn't find automation", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "couldn't find automation or tracker", http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		http.Error(w, "failed to add tracker links", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *automationHandler) deleteTrackerLink(w http.ResponseWriter, r *http.Request) {
	trackerID, err := h.trackerFinder.GetID(r.Context(), r.PathValue("slug"))
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	automationID := r.PathValue("id")
	err = h.automationService.DeleteLink(r.Context(), automationID, trackerID)
	if err != nil {
		if errors.Is(err, domain.ErrAutomationNotFound) {
			http.Error(w, "couldn't find automation", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "couldn't find automation or tracker", http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		http.Error(w, "failed to delete tracker links", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusAccepted)
}
