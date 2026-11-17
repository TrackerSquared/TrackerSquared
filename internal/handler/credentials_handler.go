package handler

import (
	"encoding/json"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"log/slog"
	"net/http"
)

type CredentialsHandler struct {
	credentialsService *service.CredentialService
	trackerFinder      domain.TrackerFinder
}

func NewCredentialHandler(
	credentialService *service.CredentialService,
	trackerFinder domain.TrackerFinder,
) *CredentialsHandler {
	return &CredentialsHandler{
		credentialsService: credentialService,
		trackerFinder:      trackerFinder,
	}
}

func (h *CredentialsHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/trackers/{id}/credentials", domain.CredentialsReadScope, h.getCredentials)
	mux.HandleFunc("PATCH /api/trackers/{id}/credentials", domain.CredentialsWriteScope, h.updateCredentials)
	mux.HandleFunc("POST /api/trackers/{id}/credentials/test", domain.CredentialsWriteScope, h.testCredentials)
}

func (h *CredentialsHandler) getCredentials(w http.ResponseWriter, r *http.Request) {
	trackerID := r.PathValue("id")
	tID, err := h.trackerFinder.GetID(r.Context(), trackerID)
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	credentials, err := h.credentialsService.GetCredentialsByID(r.Context(), tID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	responseDTO := toCredentialsResponse(credentials)
	sendJSON(w, http.StatusOK, responseDTO)
}

func (h *CredentialsHandler) updateCredentials(w http.ResponseWriter, r *http.Request) {
	trackerID := r.PathValue("id")
	tracker, err := h.trackerFinder.GetTracker(r.Context(), trackerID)
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	if len(tracker.Definition.GetSteps()) == 0 {
		http.Error(w, "tracker has no API definition", http.StatusBadRequest)
		return
	}

	var credsReq UpdateCredentialRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(&credsReq); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	credParams := credsReq.toParams()

	err = h.credentialsService.UpdateCredentials(r.Context(), tracker.ID, credParams)
	if err != nil {
		slog.Warn("error with updating credentials", "tracker_id", trackerID, "error", err)
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "not found", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, "credential request incorrectly sent", http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrInvalidCredentials) {
			http.Error(w, "tracker rejected credentials", http.StatusUnprocessableEntity)
			return
		}
		if errors.Is(err, domain.ErrUpstreamUnreachable) {
			http.Error(w, "could not reach tracker", http.StatusBadGateway)
			return
		}
		if errors.Is(err, domain.ErrResponseNotMatching) {
			http.Error(w, "unexpected response", http.StatusBadGateway)
			return
		}
		http.Error(w, "could not update credentials", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *CredentialsHandler) testCredentials(w http.ResponseWriter, r *http.Request) {
	trackerID := r.PathValue("id")
	tracker, err := h.trackerFinder.GetTracker(r.Context(), trackerID)
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	if len(tracker.Definition.GetSteps()) == 0 {
		http.Error(w, "tracker has no API definition", http.StatusBadRequest)
		return
	}

	var credsReq UpdateCredentialRequest
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(&credsReq); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	credParams := credsReq.toParams()

	err = h.credentialsService.TestCredentials(r.Context(), tracker.ID, credParams)
	if err != nil {
		slog.Warn("error with testing credentials", "tracker_id", trackerID, "error", err)
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "not found", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, "credential request incorrectly sent", http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrInvalidCredentials) {
			http.Error(w, "tracker rejected credentials", http.StatusUnprocessableEntity)
			return
		}
		if errors.Is(err, domain.ErrUpstreamUnreachable) {
			http.Error(w, "could not reach tracker", http.StatusBadGateway)
			return
		}
		if errors.Is(err, domain.ErrResponseNotMatching) {
			http.Error(w, "unexpected response", http.StatusBadGateway)
			return
		}
		http.Error(w, "could not test credentials", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
