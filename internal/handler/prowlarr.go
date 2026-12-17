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

type prowlarrHandler struct {
	prowlarrService *service.ProwlarrService
	trackerFinder   domain.TrackerFinder
	settingsService *service.SettingService
}

func NewProwlarrHandler(
	prowlarrService *service.ProwlarrService,
	trackerFinder domain.TrackerFinder,
	settingService *service.SettingService,
) *prowlarrHandler {
	return &prowlarrHandler{
		prowlarrService: prowlarrService,
		trackerFinder:   trackerFinder,
		settingsService: settingService,
	}
}

func (h *prowlarrHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/prowlarr/sync-profiles", domain.IntegrationsReadScope, h.getSyncProfiles)
	mux.HandleFunc("GET /api/prowlarr/indexers", domain.IntegrationsReadScope, h.getIndexers)
	mux.HandleFunc("GET /api/trackers/{slug}/prowlarr", domain.IntegrationsReadScope, h.getTrackerIndexers)
	mux.HandleFunc("POST /api/trackers/{slug}/prowlarr", domain.IntegrationsWriteScope, h.addTrackerIndexers)
	mux.HandleFunc("PUT /api/trackers/{slug}/prowlarr", domain.IntegrationsWriteScope, h.putTrackerIndexers)
	mux.HandleFunc("DELETE /api/trackers/{slug}/prowlarr", domain.IntegrationsWriteScope, h.removeTracker)

	mux.HandleFunc("GET /api/prowlarr/import", domain.IntegrationsReadScope, h.getImportCandidates)
	mux.HandleFunc("POST /api/prowlarr/import", domain.IntegrationsWriteScope, h.importIndexer)

	mux.HandleFunc("GET /api/prowlarr/credentials", domain.CredentialsReadScope, h.getProwlarrCredentials)
	mux.HandleFunc("PUT /api/prowlarr/credentials", domain.CredentialsWriteScope, h.updateProwlarrCredentials)
	mux.HandleFunc("DELETE /api/prowlarr/credentials", domain.CredentialsWriteScope, h.deleteProwlarrCredentials)
	mux.HandleFunc("POST /api/prowlarr/credentials/test", domain.CredentialsWriteScope, h.testProwlarrCredentials)
}

func (h *prowlarrHandler) getSyncProfiles(w http.ResponseWriter, r *http.Request) {
	syncProfiles, err := h.prowlarrService.FetchSyncProfiles(r.Context())
	if err != nil {
		if errors.Is(err, domain.ErrNotConfigured) {
			http.Error(w, "prowlarr not configured", http.StatusBadRequest)
			return
		}
		serverError(w, r, "failed to get sync profiles", err)
		return
	}
	sendJSON(w, http.StatusOK, syncProfiles)
}

func (h *prowlarrHandler) getIndexers(w http.ResponseWriter, r *http.Request) {
	indexer, err := h.prowlarrService.FetchIndexers(r.Context())
	if err != nil {
		if errors.Is(err, domain.ErrNotConfigured) {
			http.Error(w, "prowlarr not configured", http.StatusBadRequest)
			return
		}
		serverError(w, r, "failed to get indexer", err)
		return
	}
	sendJSON(w, http.StatusOK, indexer)
}

func (h *prowlarrHandler) getTrackerIndexers(w http.ResponseWriter, r *http.Request) {
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, r.PathValue("slug"))
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}
	trackerIndexers, err := h.prowlarrService.GetTrackerIndexers(r.Context(), trackerSlug)
	if err != nil {
		serverError(w, r, "failed to get trackers", err)
		return
	}

	indexers, err := h.prowlarrService.FetchIndexersFromTrackerID(r.Context(), trackerIndexers.ProwlarrIDs)
	if err != nil {
		if errors.Is(err, domain.ErrNotConfigured) {
			http.Error(w, "prowlarr not configured", http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrIntegrationFailed) {
			http.Error(w, "prowlarr request failed", http.StatusBadGateway)
			return
		}
		serverError(w, r, "failed to get indexers", err)
		return
	}

	sendJSON(w, http.StatusOK, indexers)
}

func (h *prowlarrHandler) addTrackerIndexers(w http.ResponseWriter, r *http.Request) {
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, r.PathValue("slug"))
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}
	var payload struct {
		ProwlarrIDs []int64 `json:"prowlarr_ids"`
	}
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err = dec.Decode(&payload); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	err = h.prowlarrService.AddTracker(r.Context(), trackerSlug, payload.ProwlarrIDs)
	if err != nil {
		if errors.Is(err, domain.ErrConflict) {
			http.Error(w, "prowlarr id already exists for tracker", http.StatusConflict)
			return
		}
		serverError(w, r, "failed to add prowlarr ids", err)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *prowlarrHandler) putTrackerIndexers(w http.ResponseWriter, r *http.Request) {
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, r.PathValue("slug"))
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}
	var payload struct {
		ProwlarrIDs []int64 `json:"prowlarr_ids"`
	}
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err = dec.Decode(&payload); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	err = h.prowlarrService.PutTracker(r.Context(), trackerSlug, payload.ProwlarrIDs)
	if err != nil {
		if errors.Is(err, domain.ErrConflict) {
			http.Error(w, "prowlarr id already exists for tracker", http.StatusConflict)
			return
		}
		serverError(w, r, "failed to add prowlarr ids", err)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *prowlarrHandler) removeTracker(w http.ResponseWriter, r *http.Request) {
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, r.PathValue("slug"))
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "tracker not found", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}
	err = h.prowlarrService.RemoveTracker(r.Context(), trackerSlug)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "link not found", http.StatusNotFound)
			return
		}
		serverError(w, r, "failed to remove tracker", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)

}

func (h *prowlarrHandler) getImportCandidates(w http.ResponseWriter, r *http.Request) {
	candidates, err := h.prowlarrService.GetImportCandidates(r.Context())
	if err != nil {
		switch {
		case errors.Is(err, domain.ErrNotConfigured):
			http.Error(w, "prowlarr not configured", http.StatusBadRequest)
		case errors.Is(err, domain.ErrInvalidCredentials):
			http.Error(w, "prowlarr rejected the api key", http.StatusForbidden)
		case errors.Is(err, domain.ErrUpstreamUnreachable):
			http.Error(w, "could not reach prowlarr", http.StatusBadGateway)
		default:
			serverError(w, r, "failed to get import candidates", err)
		}
		return
	}
	sendJSON(w, http.StatusOK, candidates)
}

func (h *prowlarrHandler) importIndexer(w http.ResponseWriter, r *http.Request) {
	_ = http.NewResponseController(w).SetWriteDeadline(time.Time{})

	var importRequest struct {
		Slug        string  `json:"tracker_slug"`
		ProwlarrIDs []int64 `json:"prowlarr_ids"`
	}
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&importRequest); err != nil {
		http.Error(w, "bad request body", http.StatusBadRequest)
		return
	}

	if importRequest.Slug == "" {
		http.Error(w, "missing tracker slug", http.StatusBadRequest)
		return
	}
	if len(importRequest.ProwlarrIDs) < 1 {
		http.Error(w, "must provide at least 1 prowlarr ID", http.StatusBadRequest)
		return
	}

	tracker, credStatus, err := h.prowlarrService.ImportIndexer(r.Context(), importRequest.Slug, importRequest.ProwlarrIDs)
	if err != nil {
		switch {
		case errors.Is(err, domain.ErrNotFound):
			http.Error(w, err.Error(), http.StatusNotFound)
		case errors.Is(err, domain.ErrConstraintConflict):
			http.Error(w, "a tracker with this URL already exists", http.StatusConflict)
		case errors.Is(err, domain.ErrConflict):
			http.Error(w, "tracker or indexer link already exists", http.StatusConflict)
		case errors.Is(err, domain.ErrBadRequest):
			http.Error(w, err.Error(), http.StatusBadRequest)
		case errors.Is(err, domain.ErrNotConfigured):
			http.Error(w, "prowlarr not configured", http.StatusBadRequest)
		case errors.Is(err, domain.ErrInvalidCredentials):
			http.Error(w, "prowlarr rejected the api key", http.StatusForbidden)
		case errors.Is(err, domain.ErrUpstreamUnreachable):
			http.Error(w, "could not reach prowlarr", http.StatusBadGateway)
		default:
			serverError(w, r, "failed to import indexer", err)
		}
		return
	}
	resp := struct {
		Tracker    *domain.Tracker         `json:"tracker"`
		CredStatus domain.CredentialStatus `json:"credential_status"`
	}{
		Tracker:    tracker,
		CredStatus: credStatus,
	}
	sendJSON(w, http.StatusCreated, resp)
}

func (h *prowlarrHandler) getProwlarrCredentials(w http.ResponseWriter, r *http.Request) {
	url, err := h.settingsService.Get(r.Context(), "prowlarr_url")
	if errors.Is(err, domain.ErrNotFound) {
		http.Error(w, "not found", http.StatusNotFound)
		return
	} else if err != nil {
		serverError(w, r, "failed to get credentials", err)
		return
	}

	dto := externalServiceDTO{
		URL: url.Value,
	}
	sendJSON(w, http.StatusOK, dto)
}

func (h *prowlarrHandler) updateProwlarrCredentials(w http.ResponseWriter, r *http.Request) {
	var prowlarrDTO externalServiceDTO
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(&prowlarrDTO); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	var apiKeySetting domain.Setting
	changed := false
	if prowlarrDTO.APIKey != "" {
		changed = true
		apiKeySetting = domain.Setting{
			Key:           "prowlarr_api_key",
			Category:      domain.ProwlarrCategory,
			Value:         prowlarrDTO.APIKey,
			ShouldEncrypt: true,
		}
	} else {
		aks, err := h.settingsService.Get(r.Context(), "prowlarr_api_key")
		if err != nil {
			http.Error(w, "no api key provided", http.StatusBadRequest)
			return
		}
		apiKeySetting = *aks
	}

	var urlSetting domain.Setting
	if prowlarrDTO.URL != "" {
		urlSetting = domain.Setting{
			Key:      "prowlarr_url",
			Category: domain.ProwlarrCategory,
			Value:    prowlarrDTO.URL,
		}
	} else {
		url, err := h.settingsService.Get(r.Context(), "prowlarr_url")
		if err != nil {
			http.Error(w, "no url provided", http.StatusBadRequest)
			return
		}
		urlSetting = *url
	}

	if changed {
		err := h.settingsService.UpsertSetting(r.Context(), apiKeySetting)
		if err != nil {
			serverError(w, r, "could not add api key", err)
			return
		}
	}
	err := h.settingsService.UpsertSetting(r.Context(), urlSetting)
	if err != nil {
		serverError(w, r, "could not add url", err)
		return
	}

	h.prowlarrService.NewCredentials(urlSetting.Value, apiKeySetting.Value)

	w.WriteHeader(http.StatusNoContent)
}

func (h *prowlarrHandler) deleteProwlarrCredentials(w http.ResponseWriter, r *http.Request) {
	err := h.settingsService.Delete(r.Context(), "prowlarr_api_key")
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "key not found", http.StatusNotFound)
			return
		}
		serverError(w, r, "could not remove api key", err)
		return
	}
	err = h.settingsService.Delete(r.Context(), "prowlarr_url")
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "key not found", http.StatusNotFound)
			return
		}
		serverError(w, r, "could not remove url", err)
		return
	}
	h.prowlarrService.NewCredentials("", "")
	w.WriteHeader(http.StatusNoContent)
}

func (h *prowlarrHandler) testProwlarrCredentials(w http.ResponseWriter, r *http.Request) {
	var prowlarrDTO externalServiceDTO
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(&prowlarrDTO); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	if prowlarrDTO.APIKey == "" {
		apiKeySetting, err := h.settingsService.Get(r.Context(), "prowlarr_api_key")
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "no api key given", http.StatusBadRequest)
			return
		} else if err != nil {
			serverError(w, r, "failed to get api key", err)
			return
		}
		prowlarrDTO.APIKey = apiKeySetting.Value
	}

	err := h.prowlarrService.TestCredentials(r.Context(), prowlarrDTO.URL, prowlarrDTO.APIKey)
	if err != nil {
		switch {
		case errors.Is(err, domain.ErrNotConfigured):
			http.Error(w, "prowlarr not configured", http.StatusBadRequest)
		case errors.Is(err, domain.ErrInvalidCredentials):
			http.Error(w, "bad credentials", http.StatusForbidden)
		case errors.Is(err, domain.ErrUpstreamUnreachable):
			http.Error(w, "prowlarr unreachable", http.StatusBadGateway)
		case errors.Is(err, domain.ErrResponseUnrecognised):
			http.Error(w, "url did not respond as prowlarr", http.StatusBadGateway)
		case errors.Is(err, domain.ErrBadRequest):
			http.Error(w, err.Error(), http.StatusBadRequest)
		default:
			serverError(w, r, "failed request", err)
		}
		return
	}
	w.WriteHeader(http.StatusOK)
}
