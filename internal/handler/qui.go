package handler

import (
	"encoding/json"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"log/slog"
	"net/http"
)

type quiHandler struct {
	quiService      *service.QuiService
	trackerFinder   domain.TrackerFinder
	settingsService *service.SettingService
}

func NewQuiHandler(
	quiService *service.QuiService,
	trackerFinder domain.TrackerFinder,
	settingService *service.SettingService,
) *quiHandler {
	return &quiHandler{
		quiService:      quiService,
		trackerFinder:   trackerFinder,
		settingsService: settingService,
	}
}

func (h *quiHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/qui/groups", domain.IntegrationsReadScope, h.getQuiGroups)
	mux.HandleFunc("GET /api/trackers/{slug}/qui", domain.IntegrationsReadScope, h.getTrackerQui)
	mux.HandleFunc("POST /api/trackers/{slug}/qui", domain.IntegrationsWriteScope, h.addTrackerQui)
	mux.HandleFunc("PUT /api/trackers/{slug}/qui", domain.IntegrationsWriteScope, h.putTrackerQui)
	mux.HandleFunc("DELETE /api/trackers/{slug}/qui", domain.IntegrationsWriteScope, h.removeTrackerQui)

	mux.HandleFunc("GET /api/qui/credentials", domain.CredentialsReadScope, h.getQuiCredentials)
	mux.HandleFunc("PUT /api/qui/credentials", domain.CredentialsWriteScope, h.updateQuiCredentials)
	mux.HandleFunc("DELETE /api/qui/credentials", domain.CredentialsWriteScope, h.deleteQuiCredentials)
	mux.HandleFunc("POST /api/qui/credentials/test", domain.CredentialsWriteScope, h.testQuiCredentials)
}

func (h *quiHandler) getQuiGroups(w http.ResponseWriter, r *http.Request) {
	configurations, err := h.quiService.GetQui().GetGroups(r.Context())
	if err != nil {
		if errors.Is(err, domain.ErrBadVersion) {
			http.Error(w, "bad version, want >="+domain.MinQuiVersion, http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrNotConfigured) {
			http.Error(w, "qui not configured", http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrInvalidCredentials) {
			http.Error(w, "bad credentials", http.StatusForbidden)
			return
		}
		if errors.Is(err, domain.ErrUpstreamUnreachable) {
			http.Error(w, "Upstream tracker unreachable", http.StatusBadGateway)
			return
		}
		http.Error(w, "failed to get tracker configurations", http.StatusInternalServerError)
		return
	}

	sendJSON(w, http.StatusOK, configurations)
}

func (h *quiHandler) getTrackerQui(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, slug)
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}
	quiTracker, err := h.quiService.GetTrackerQui(r.Context(), trackerSlug)
	if err != nil {
		if errors.Is(err, domain.ErrNotConfigured) {
			http.Error(w, "qui tracker not found", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to get tracker configurations", http.StatusInternalServerError)
		return
	}

	sendJSON(w, http.StatusOK, quiTracker)
}

func (h *quiHandler) addTrackerQui(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, slug)
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}
	var payload domain.QuiTracker
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err = dec.Decode(&payload); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	if payload.TrackerSlug != "" && payload.TrackerSlug != slug {
		http.Error(w, "query tracker slug and body do not match", http.StatusBadRequest)
		return
	}
	if payload.GroupName == "" {
		http.Error(w, "no group name given", http.StatusBadRequest)
		return
	}
	if len(payload.SyncMetrics) == 0 {
		http.Error(w, "no sync metrics given", http.StatusBadRequest)
		return
	}
	for _, m := range payload.SyncMetrics {
		if _, ok := domain.ValidSyncMetrics[m]; !ok {
			http.Error(w, "invalid sync metric", http.StatusBadRequest)
			return
		}
	}

	err = h.quiService.AddTrackerQui(r.Context(), trackerSlug, payload)
	if err != nil {
		if errors.Is(err, domain.ErrConflict) {
			http.Error(w, "qui tracker already exists for tracker", http.StatusConflict)
			return
		}
		http.Error(w, "failed to add qui tracker", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *quiHandler) putTrackerQui(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, slug)
	if err != nil {
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}
	var payload domain.QuiTracker
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err = dec.Decode(&payload); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	if payload.TrackerSlug != "" && payload.TrackerSlug != trackerSlug {
		http.Error(w, "query tracker slug and body do not match", http.StatusBadRequest)
		return
	}
	if payload.GroupName == "" {
		http.Error(w, "no group name given", http.StatusBadRequest)
		return
	}
	if len(payload.SyncMetrics) == 0 {
		http.Error(w, "no sync metrics given", http.StatusBadRequest)
		return
	}
	for _, m := range payload.SyncMetrics {
		if _, ok := domain.ValidSyncMetrics[m]; !ok {
			http.Error(w, "invalid sync metric", http.StatusBadRequest)
			return
		}
	}

	err = h.quiService.PutTrackerQui(r.Context(), trackerSlug, payload)
	if err != nil {
		if errors.Is(err, domain.ErrConflict) {
			http.Error(w, "qui tracker already exists for tracker", http.StatusConflict)
			return
		}
		http.Error(w, "failed to add qui tracker", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *quiHandler) removeTrackerQui(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	trackerSlug, err := existingSlug(r.Context(), h.trackerFinder, slug)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "tracker not found", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to get tracker", http.StatusNotFound)
		return
	}
	err = h.quiService.RemoveTrackerQui(r.Context(), trackerSlug)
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

func (h *quiHandler) getQuiCredentials(w http.ResponseWriter, r *http.Request) {
	url, err := h.settingsService.Get(r.Context(), "qui_url")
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

func (h *quiHandler) updateQuiCredentials(w http.ResponseWriter, r *http.Request) {
	var quiDTO externalServiceDTO
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(&quiDTO); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	var apiKeySetting domain.Setting
	changed := false
	if quiDTO.APIKey != "" {
		changed = true
		apiKeySetting = domain.Setting{
			Key:           "qui_api_key",
			Category:      domain.QuiCategory,
			Value:         quiDTO.APIKey,
			ShouldEncrypt: true,
		}
	} else {
		aks, err := h.settingsService.Get(r.Context(), "qui_api_key")
		if err != nil {
			http.Error(w, "no api key provided", http.StatusBadRequest)
			return
		}
		apiKeySetting = *aks
	}

	var urlSetting domain.Setting
	if quiDTO.URL != "" {
		urlSetting = domain.Setting{
			Key:      "qui_url",
			Category: domain.QuiCategory,
			Value:    quiDTO.URL,
		}
	} else {
		url, err := h.settingsService.Get(r.Context(), "qui_url")
		if err != nil {
			http.Error(w, "no api key provided", http.StatusBadRequest)
			return
		}
		urlSetting = *url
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

	h.quiService.NewCredentials(urlSetting.Value, apiKeySetting.Value)

	w.WriteHeader(http.StatusNoContent)
}

func (h *quiHandler) deleteQuiCredentials(w http.ResponseWriter, r *http.Request) {
	err := h.settingsService.Delete(r.Context(), "qui_api_key")
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "key not found", http.StatusNotFound)
			return
		}
		http.Error(w, "could not remove api key", http.StatusInternalServerError)
		return
	}
	err = h.settingsService.Delete(r.Context(), "qui_url")
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "key not found", http.StatusNotFound)
			return
		}
		http.Error(w, "could not remove url", http.StatusInternalServerError)
		return
	}
	h.quiService.NewCredentials("", "")
	w.WriteHeader(http.StatusNoContent)
}

func (h *quiHandler) testQuiCredentials(w http.ResponseWriter, r *http.Request) {
	var quiDTO externalServiceDTO
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(&quiDTO); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	if quiDTO.APIKey == "" {
		apiKeySetting, err := h.settingsService.Get(r.Context(), "qui_api_key")
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "no api key given", http.StatusBadRequest)
			return
		} else if err != nil {
			http.Error(w, "failed to get api key", http.StatusInternalServerError)
			return
		}
		quiDTO.APIKey = apiKeySetting.Value
	}

	err := h.quiService.TestCredentials(quiDTO.URL, quiDTO.APIKey)
	if err != nil {
		if errors.Is(err, domain.ErrBadVersion) {
			http.Error(w, "bad version, want >="+domain.MinQuiVersion, http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrNotConfigured) {
			http.Error(w, "qui not configured", http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrInvalidCredentials) {
			http.Error(w, "bad credentials", http.StatusForbidden)
			return
		}
		if errors.Is(err, domain.ErrUpstreamUnreachable) {
			http.Error(w, "Upstream tracker unreachable", http.StatusBadGateway)
			return
		}
		slog.Info("error", "err", err)
		http.Error(w, "failed request", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusOK)
}
