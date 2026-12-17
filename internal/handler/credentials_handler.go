package handler

import (
	"encoding/json"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"log/slog"
	"net/http"
	"time"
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
	mux.HandleFunc("GET /api/trackers/{slug}/credentials", domain.CredentialsReadScope, h.getCredentials)
	mux.HandleFunc("PATCH /api/trackers/{slug}/credentials", domain.CredentialsWriteScope, h.updateCredentials)
	mux.HandleFunc("POST /api/trackers/{slug}/credentials/test", domain.CredentialsWriteScope, h.testCredentials)
}

func (h *CredentialsHandler) getCredentials(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, slug)
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}

	credentials, err := h.credentialsService.GetCredentials(r.Context(), trackerSlug)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	responseDTO := toCredentialsResponse(credentials)
	sendJSON(w, http.StatusOK, responseDTO)
}

func (h *CredentialsHandler) updateCredentials(w http.ResponseWriter, r *http.Request) {
	_ = http.NewResponseController(w).SetWriteDeadline(time.Time{})

	slug := r.PathValue("slug")
	tracker, err := h.trackerFinder.GetTracker(r.Context(), slug)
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

	if err = dec.Decode(&credsReq); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	credParams := credsReq.toParams()

	err = h.credentialsService.UpdateCredentials(r.Context(), tracker.Slug, credParams)
	if err != nil {
		slog.Debug("error with updating credentials", "tracker_slug", slug, "error", err)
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
		serverError(w, r, "could not update credentials", err)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *CredentialsHandler) testCredentials(w http.ResponseWriter, r *http.Request) {
	_ = http.NewResponseController(w).SetWriteDeadline(time.Time{})

	slug := r.PathValue("slug")
	tracker, err := h.trackerFinder.GetTracker(r.Context(), slug)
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

	if err = dec.Decode(&credsReq); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	credParams := credsReq.toParams()

	warnings, err := h.credentialsService.TestCredentials(r.Context(), tracker.Slug, credParams)
	if err != nil {
		slog.Debug("error with testing credentials", "tracker_slug", slug, "error", err)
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
		serverError(w, r, "could not test credentials", err)
		return
	}

	sendJSON(w, http.StatusOK, toCredentialsTestResponse(warnings))
}
