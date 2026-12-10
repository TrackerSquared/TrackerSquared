package handler

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
)

type actionHandler struct {
	actionService    *service.TrackerActionService
	actionDispatcher *service.ActionDispatcher
}

func NewActionHandler(
	actionService *service.TrackerActionService,
	actionDispatcher *service.ActionDispatcher,
) *actionHandler {
	return &actionHandler{
		actionService:    actionService,
		actionDispatcher: actionDispatcher,
	}
}

func (h *actionHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/trackers/{slug}/actions", domain.ActionsReadScope, h.getActions)
	mux.HandleFunc("POST /api/actions/execute", domain.ActionsExecuteScope, h.performAction)
}

func (h *actionHandler) performAction(w http.ResponseWriter, r *http.Request) {
	var action domain.Action
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(&action); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	err := h.actionDispatcher.Validate(r.Context(), &action)
	if err != nil {
		slog.Debug("bad action request", "error", err)
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		http.Error(w, "bad action", http.StatusBadRequest)
		return
	}

	err = h.actionDispatcher.Dispatch(r.Context(), &action)
	if err != nil {
		if errors.Is(err, domain.ErrActionRejected) {
			http.Error(w, err.Error(), http.StatusBadGateway)
			return
		}
		if errors.Is(err, domain.ErrCredentialsNotFound) {
			http.Error(w, "no credentials for tracker", http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrTrackerNotFound) {
			http.Error(w, "tracker not found", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrInvalidCredentials) {
			http.Error(w, "Invalid credentials", http.StatusUnauthorized)
			return
		}
		if errors.Is(err, domain.ErrUpstreamUnreachable) {
			http.Error(w, "Upstream tracker unreachable", http.StatusBadGateway)
			return
		}
		if errors.Is(err, domain.ErrBadAction) {
			http.Error(w, err.Error(), http.StatusBadRequest)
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
		serverError(w, r, "failed to run action", err)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *actionHandler) getActions(w http.ResponseWriter, r *http.Request) {
	actions, err := h.actionService.ListTrackerActions(r.Context(), r.PathValue("slug"))
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "tracker not found", http.StatusNotFound)
			return
		}
		serverError(w, r, "failed to get actions", err)
		return
	}

	sendJSON(w, http.StatusOK, actions)
}
