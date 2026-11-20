package handler

import (
	"encoding/json"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"log/slog"
	"net/http"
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

	mux.HandleFunc("GET /api/prowlarr/credentials", domain.CredentialsReadScope, h.getProwlarrCredentials)
	mux.HandleFunc("PUT /api/prowlarr/credentials", domain.CredentialsWriteScope, h.updateProwlarrCredentials)
	mux.HandleFunc("DELETE /api/prowlarr/credentials", domain.CredentialsWriteScope, h.deleteProwlarrCredentials)
}

func (h *prowlarrHandler) getSyncProfiles(w http.ResponseWriter, r *http.Request) {
	syncProfiles, err := h.prowlarrService.FetchSyncProfiles(r.Context())
	if err != nil {
		if errors.Is(err, domain.ErrNotConfigured) {
			http.Error(w, "prowlarr not configured", http.StatusBadRequest)
			return
		}
		http.Error(w, "failed to get sync profiles", http.StatusInternalServerError)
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
		http.Error(w, "failed to get indexer", http.StatusInternalServerError)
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
		http.Error(w, "failed to get trackers", http.StatusInternalServerError)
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
		http.Error(w, "failed to get indexers", http.StatusInternalServerError)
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
		slog.Error("failed to add prowlarr ids", "error", err)
		http.Error(w, "failed to add prowlarr ids", http.StatusInternalServerError)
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
		slog.Error("failed to add prowlarr ids", "error", err)
		http.Error(w, "failed to add prowlarr ids", http.StatusInternalServerError)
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
		http.Error(w, "failed to remove tracker", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)

}

func (h *prowlarrHandler) getProwlarrCredentials(w http.ResponseWriter, r *http.Request) {
	url, err := h.settingsService.Get(r.Context(), "prowlarr_url")
	if errors.Is(err, domain.ErrNotFound) {
		http.Error(w, "not found", http.StatusNotFound)
		return
	} else if err != nil {
		http.Error(w, "failed to get credentials", http.StatusInternalServerError)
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
			http.Error(w, "no api key provided", http.StatusBadRequest)
			return
		}
		apiKeySetting = *url
	}

	if changed {
		err := h.settingsService.UpsertSetting(r.Context(), apiKeySetting)
		if err != nil {
			http.Error(w, "could not add api key", http.StatusInternalServerError)
			return
		}
	}
	err := h.settingsService.UpsertSetting(r.Context(), urlSetting)
	if err != nil {
		http.Error(w, "could not add url", http.StatusInternalServerError)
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
		http.Error(w, "could not remove api key", http.StatusInternalServerError)
		return
	}
	err = h.settingsService.Delete(r.Context(), "prowlarr_url")
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "key not found", http.StatusNotFound)
			return
		}
		http.Error(w, "could not remove url", http.StatusInternalServerError)
		return
	}
	h.prowlarrService.NewCredentials("", "")
	w.WriteHeader(http.StatusNoContent)
}
