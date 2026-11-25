package handler

import (
	"net/http"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
)

type EventHandler struct {
	events *service.EventBroker[domain.Event]
}

func NewEventHandler(
	events *service.EventBroker[domain.Event],
) *EventHandler {
	return &EventHandler{
		events:       events,
	}
}

func (h *EventHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/events", domain.EventsReadScope, h.streamEvents)
}

func (h *EventHandler) streamEvents(w http.ResponseWriter, r *http.Request) {
	eventChan := h.events.Subscribe()
	defer h.events.Unsubscribe(eventChan)

	stream(r.Context().Done(), w, eventChan)
}
