package handler

import (
	"encoding/json"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"log/slog"
	"net/http"
	"strconv"
	"time"
)

type GroupsHandler struct {
	groupRepo          domain.UserGroupRepository
	trackerFinder      domain.TrackerFinder
	progressionService *service.ProgressionService
}

func NewGroupsHandler(
	groupRepo domain.UserGroupRepository,
	trackerFinder domain.TrackerFinder,
	progressionService *service.ProgressionService,
) *GroupsHandler {
	return &GroupsHandler{
		groupRepo:          groupRepo,
		trackerFinder:      trackerFinder,
		progressionService: progressionService,
	}
}

func (h *GroupsHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/trackers/{slug}/group-events", domain.GroupsReadScope, h.getTrackerGroupEvents)
	mux.HandleFunc("GET /api/trackers/{slug}/progression", domain.GroupsReadScope, h.getProgression)

	mux.HandleFunc("GET /api/group-events", domain.GroupsReadScope, h.getEvents)
	mux.HandleFunc("PUT /api/group-events/{gID}", domain.GroupsWriteScope, h.updateGroupEvent)
	mux.HandleFunc("DELETE /api/group-events/{gID}", domain.GroupsWriteScope, h.deleteGroupEvent)
}

func (h *GroupsHandler) getTrackerGroupEvents(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, slug)
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	events, err := h.groupRepo.ListTrackerEvents(r.Context(), trackerSlug)
	if err != nil {
		http.Error(w, "failed to list events", http.StatusInternalServerError)
		return
	}

	sendJSON(w, http.StatusOK, events)
}

func (h *GroupsHandler) getEvents(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	var from *time.Time
	if rawFrom := query.Get("from"); rawFrom != "" {
		parseFrom, err := parseTime(rawFrom)
		if err != nil {
			http.Error(w, "bad timestamp", http.StatusBadRequest)
			return
		}
		from = &parseFrom
	}

	var to *time.Time
	if rawTo := query.Get("to"); rawTo != "" {
		parseTo, err := parseTime(rawTo)
		if err != nil {
			http.Error(w, "bad timestamp", http.StatusBadRequest)
			return
		}
		to = &parseTo
	}

	events, err := h.groupRepo.List(r.Context(), from, to)
	if err != nil {
		http.Error(w, "failed to list events", http.StatusInternalServerError)
		return
	}

	sendJSON(w, http.StatusOK, events)
}

func (h *GroupsHandler) getProgression(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	tracker, err := h.trackerFinder.GetTracker(r.Context(), slug)
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	progression, err := h.progressionService.GetTrackerProgression(r.Context(), tracker)
	if err != nil {
		http.Error(w, "failed to get progression", http.StatusInternalServerError)
		return
	}

	sendJSON(w, http.StatusOK, progression)
}

func (h *GroupsHandler) updateGroupEvent(w http.ResponseWriter, r *http.Request) {
	groupID := r.PathValue("gID")
	id, err := strconv.ParseInt(groupID, 10, 64)
	if err != nil {
		http.Error(w, "bad group event id", http.StatusBadRequest)
		return
	}

	var groupEvent domain.GroupEvent
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err = dec.Decode(&groupEvent); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	groupEvent.ID = id

	err = h.groupRepo.Update(r.Context(), &groupEvent)
	if err != nil {
		http.Error(w, "failed to get groups", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *GroupsHandler) deleteGroupEvent(w http.ResponseWriter, r *http.Request) {
	groupID := r.PathValue("gID")
	id, err := strconv.ParseInt(groupID, 10, 64)
	if err != nil {
		http.Error(w, "bad group event id", http.StatusBadRequest)
		return
	}

	err = h.groupRepo.Delete(r.Context(), id)
	if err != nil {
		http.Error(w, "failed to delete group event", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
