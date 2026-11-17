package handler

import (
	"encoding/json"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/notification"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"log/slog"
	"net/http"
)

type SettingsHandler struct {
	settingsService *service.SettingService
	notifier        *notification.Notifier
}

func NewSettingHandler(settingService *service.SettingService, notifier *notification.Notifier) *SettingsHandler {
	return &SettingsHandler{
		settingsService: settingService,
		notifier:        notifier,
	}
}

func (h *SettingsHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /api/settings/webhooks", domain.SettingsReadScope, h.getWebhooks)
	mux.HandleFunc("POST /api/settings/webhooks", domain.SettingsWriteScope, h.addWebhook)
	mux.HandleFunc("POST /api/settings/webhooks/{name}/test", domain.SettingsWriteScope, h.testWebhook)
	mux.HandleFunc("DELETE /api/settings/webhooks/{name}", domain.SettingsWriteScope, h.deleteWebhook)

	mux.HandleFunc("GET /api/settings", domain.SettingsReadScope, h.getSettings)
	mux.HandleFunc("GET /api/settings/defaults", domain.SettingsReadScope, h.getDefaultSettings)
	mux.HandleFunc("PATCH /api/settings", domain.SettingsWriteScope, h.updateSetting)
	mux.HandleFunc("DELETE /api/settings/{name}", domain.SettingsWriteScope, h.deleteSetting)
}

func (h *SettingsHandler) getWebhooks(w http.ResponseWriter, r *http.Request) {
	webhooks, err := h.settingsService.GetCategory(r.Context(), domain.WebhookCategory)
	if err != nil {
		http.Error(w, "failed to get webhooks", http.StatusInternalServerError)
		return
	}

	dtos := make([]webhookDTO, 0, len(webhooks))
	for _, w := range webhooks {
		dtos = append(dtos, webhookDTO{
			Name: w.Key,
			URL:  w.Value,
		})

	}
	sendJSON(w, http.StatusOK, dtos)
}

func (h *SettingsHandler) addWebhook(w http.ResponseWriter, r *http.Request) {
	var webhookDTO webhookDTO
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(&webhookDTO); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	if webhookDTO.Name == "" || webhookDTO.URL == "" {
		http.Error(w, "missing fields", http.StatusBadRequest)
		return
	}

	webbhookSetting := domain.Setting{
		Key:           webhookDTO.Name,
		Category:      domain.WebhookCategory,
		Value:         webhookDTO.URL,
		ShouldEncrypt: true,
	}

	_, err := h.settingsService.Create(r.Context(), webbhookSetting)
	if err != nil {
		if errors.Is(err, domain.ErrConflict) {
			http.Error(w, "webhook already exists", http.StatusConflict)
			return
		}
		http.Error(w, "could not add webhook", http.StatusInternalServerError)
		return
	}

	h.notifier.AddClient(webbhookSetting.Value)

	w.WriteHeader(http.StatusCreated)
}

func (h *SettingsHandler) testWebhook(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	webhook, err := h.settingsService.Get(r.Context(), name)
	if err != nil {
		http.Error(w, "webhook not found", http.StatusNotFound)
		return
	}
	if webhook.Category != domain.WebhookCategory {
		http.Error(w, "not webhook setting", http.StatusBadRequest)
		return
	}

	err = h.notifier.TestClient(webhook.Value)
	if err != nil {
		http.Error(w, "test failed", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (h *SettingsHandler) deleteWebhook(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	webhook, err := h.settingsService.Get(r.Context(), name)
	if err != nil {
		http.Error(w, "webhook not found", http.StatusNotFound)
		return
	}
	if webhook.Category != domain.WebhookCategory {
		http.Error(w, "not webhook setting", http.StatusBadRequest)
		return
	}

	err = h.settingsService.Delete(r.Context(), name)
	if err != nil {
		http.Error(w, "could not remove webhook", http.StatusInternalServerError)
		return
	}
	h.notifier.RemoveClient(webhook.Value)
	w.WriteHeader(http.StatusNoContent)
}
func (h *SettingsHandler) getSettings(w http.ResponseWriter, r *http.Request) {
	settings, err := h.settingsService.GetGeneralSettings(r.Context())
	if err != nil {
		http.Error(w, "could not get settings", http.StatusInternalServerError)
		return
	}

	sendJSON(w, http.StatusOK, settings)
}

func (h *SettingsHandler) getDefaultSettings(w http.ResponseWriter, r *http.Request) {
	settings := domain.NewGeneralSettings()

	sendJSON(w, http.StatusOK, settings)
}

func (h *SettingsHandler) updateSetting(w http.ResponseWriter, r *http.Request) {
	generalSettings, err := h.settingsService.GetGeneralSettings(r.Context())
	if err != nil {
		http.Error(w, "could not get general settings", http.StatusInternalServerError)
		return
	}
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(generalSettings); err != nil {
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	err = h.settingsService.UpdateGeneralSettings(r.Context(), generalSettings)

	if errors.Is(err, domain.ErrBadRequest) {
		slog.Warn("failed to update setting", "error", err)
		http.Error(w, "bad value", http.StatusBadRequest)
		return
	} else if err != nil {
		slog.Warn("failed to update setting", "error", err)
		http.Error(w, "could not update setting", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h *SettingsHandler) deleteSetting(w http.ResponseWriter, r *http.Request) {
	settingKey := r.PathValue("name")

	err := h.settingsService.DeleteGeneralSetting(r.Context(), settingKey)

	if errors.Is(err, domain.ErrBadRequest) {
		http.Error(w, "bad key", http.StatusBadRequest)
		return
	} else if errors.Is(err, domain.ErrNotFound) {
		http.Error(w, "key not found", http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, "could not delete setting", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
