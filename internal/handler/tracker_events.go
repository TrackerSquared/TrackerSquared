package handler

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
)

type TrackerEventsHandler struct {
	eventService  *service.TrackerEventService
	trackerFinder domain.TrackerFinder
}

func NewTrackerEventsHandler(
	eventService *service.TrackerEventService,
	trackerFinder domain.TrackerFinder,
) *TrackerEventsHandler {
	return &TrackerEventsHandler{
		eventService:  eventService,
		trackerFinder: trackerFinder,
	}
}

func (h *TrackerEventsHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/trackers/{slug}/tracker-events", domain.TrackerEventsReadScope, h.getTrackerEvents)
	mux.HandleFunc("POST /api/trackers/{slug}/tracker-events", domain.TrackerEventsWriteScope, h.createEvent)

	mux.HandleFunc("GET /api/tracker-events", domain.TrackerEventsReadScope, h.getEvents)
	mux.HandleFunc("GET /api/tracker-events/active", domain.TrackerEventsReadScope, h.getActiveEvents)
	mux.HandleFunc("GET /api/tracker-events/{id}", domain.TrackerEventsReadScope, h.getEvent)
	mux.HandleFunc("PUT /api/tracker-events/{id}", domain.TrackerEventsWriteScope, h.updateEvent)
	mux.HandleFunc("DELETE /api/tracker-events/{id}", domain.TrackerEventsWriteScope, h.deleteEvent)
}

func (h *TrackerEventsHandler) getTrackerEvents(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, slug)
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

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

	events, err := h.eventService.ListByTracker(r.Context(), trackerSlug, from, to)
	if err != nil {
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		serverError(w, r, "failed to list tracker events", err)
		return
	}

	sendJSON(w, http.StatusOK, events)
}

func (h *TrackerEventsHandler) getEvents(w http.ResponseWriter, r *http.Request) {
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

	events, err := h.eventService.List(r.Context(), from, to)
	if err != nil {
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		serverError(w, r, "failed to list tracker events", err)
		return
	}

	sendJSON(w, http.StatusOK, events)
}

func (h *TrackerEventsHandler) getActiveEvents(w http.ResponseWriter, r *http.Request) {
	events, err := h.eventService.ListActive(r.Context())
	if err != nil {
		serverError(w, r, "failed to list active tracker events", err)
		return
	}

	sendJSON(w, http.StatusOK, events)
}

func (h *TrackerEventsHandler) getEvent(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		http.Error(w, "bad tracker event id", http.StatusBadRequest)
		return
	}

	event, err := h.eventService.Get(r.Context(), id)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "tracker event not found", http.StatusNotFound)
			return
		}
		serverError(w, r, "failed to get tracker event", err)
		return
	}

	sendJSON(w, http.StatusOK, event)
}

func (h *TrackerEventsHandler) createEvent(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, slug)
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	triggerEvents, err := parseTriggerEvents(r.URL.Query())
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	var req TrackerEventRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err = dec.Decode(&req); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	event := req.toTrackerEvent()
	event.TrackerSlug = trackerSlug

	err = h.eventService.Create(r.Context(), event, triggerEvents)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "failed to get tracker", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrConflict) {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		serverError(w, r, "failed to create tracker event", err)
		return
	}

	sendJSON(w, http.StatusCreated, event)
}

func (h *TrackerEventsHandler) updateEvent(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		http.Error(w, "bad tracker event id", http.StatusBadRequest)
		return
	}

	triggerEvents, err := parseTriggerEvents(r.URL.Query())
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	var req TrackerEventRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err = dec.Decode(&req); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}
	event := req.toTrackerEvent()
	event.ID = id

	err = h.eventService.Update(r.Context(), event, triggerEvents)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "tracker event not found", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrConflict) {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		serverError(w, r, "failed to update tracker event", err)
		return
	}

	sendJSON(w, http.StatusOK, event)
}

func (h *TrackerEventsHandler) deleteEvent(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		http.Error(w, "bad tracker event id", http.StatusBadRequest)
		return
	}

	triggerEvents, err := parseTriggerEvents(r.URL.Query())
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	err = h.eventService.Delete(r.Context(), id, triggerEvents)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "tracker event not found", http.StatusNotFound)
			return
		}
		serverError(w, r, "failed to delete tracker event", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
