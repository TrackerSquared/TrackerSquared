package handler

import (
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"net/http"
	"strconv"
)

type UserscriptsHandler struct {
	userscriptService *service.UserscriptService
	baseURL           string
}

func NewUserscriptsHandler(
	userscriptService *service.UserscriptService,
) *UserscriptsHandler {
	return &UserscriptsHandler{
		userscriptService: userscriptService,
	}
}

func (h *UserscriptsHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("GET /userscripts/{file}", domain.IngestScope, h.getUserscript)
	mux.HandleFunc("HEAD /userscripts/{file}", domain.IngestScope, h.checkUserscript)
	mux.HandleFunc("GET /api/userscripts", domain.UserscriptsReadScope, h.getUserscripts)
}

func (h *UserscriptsHandler) getUserscript(w http.ResponseWriter, r *http.Request) {
	file := r.PathValue("file")

	query := r.URL.Query()
	userscriptQuery := domain.UserscriptQuery{}

	if apiKey := query.Get("api_key"); apiKey != "" {
		userscriptQuery.APIKey = apiKey
	} else {
		http.Error(w, "missing api key", http.StatusBadRequest)
		return
	}
	if cooldownMinutes := query.Get("cooldown"); cooldownMinutes != "" {
		parseMinutes, err := strconv.Atoi(cooldownMinutes)
		if err != nil || parseMinutes < 0 {
			http.Error(w, "bad cooldown", http.StatusBadRequest)
			return
		}
		userscriptQuery.CooldownMinutes = &parseMinutes
	}
	if cooldownNotifs := query.Get("notifs"); cooldownNotifs != "" {
		parseMinutes, err := strconv.Atoi(cooldownNotifs)
		if err != nil || parseMinutes < 0 {
			http.Error(w, "bad cooldown", http.StatusBadRequest)
			return
		}
		userscriptQuery.CooldownNotifs = &parseMinutes
	}
	if retryCount := query.Get("retries"); retryCount != "" {
		retries, err := strconv.Atoi(retryCount)
		if err != nil || retries < 0 {
			http.Error(w, "bad retry count", http.StatusBadRequest)
			return
		}
		userscriptQuery.RetryCount = &retries
	}
	if backoffMinutes := query.Get("backoff"); backoffMinutes != "" {
		parseMinutes, err := strconv.Atoi(backoffMinutes)
		if err != nil || parseMinutes < 0 {
			http.Error(w, "bad backoff time", http.StatusBadRequest)
			return
		}
		userscriptQuery.BackoffMinutes = &parseMinutes
	}

	w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
	err := h.userscriptService.WriteFile(r.Context(), w, file, userscriptQuery, r.UserAgent())
	if err != nil {
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrTrackerNotFound) {
			http.Error(w, "tracker not found", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "no file found", http.StatusNotFound)
			return
		}
		if errors.Is(err, domain.ErrInvalidCredentials) {
			http.Error(w, "invalid api key", http.StatusForbidden)
			return
		}
		http.Error(w, "failed to get file", http.StatusInternalServerError)
		return
	}
}

func (h *UserscriptsHandler) getUserscripts(w http.ResponseWriter, r *http.Request) {
	userscripts := h.userscriptService.GetUserscripts()
	sendJSON(w, http.StatusOK, userscripts)
}

func (h *UserscriptsHandler) checkUserscript(w http.ResponseWriter, r *http.Request) {
	file := r.PathValue("file")

	w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
	isOk, err := h.userscriptService.CheckFile(file)
	if errors.Is(err, domain.ErrBadRequest) {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	} else if errors.Is(err, domain.ErrNotFound) {
		http.Error(w, "no file found", http.StatusNotFound)
		return
	} else if err != nil || !isOk {
		http.Error(w, "failed to get file", http.StatusInternalServerError)
		return
	}
}
