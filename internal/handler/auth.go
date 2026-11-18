package handler

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"golang.org/x/time/rate"
)

type AuthHandler struct {
	authService   *service.AuthService
	allowInsecure bool
	limiter       *rate.Limiter
}

func NewAuthHandler(
	authService *service.AuthService,
	allowInsecure bool,
) *AuthHandler {
	return &AuthHandler{
		authService:   authService,
		allowInsecure: allowInsecure,
		limiter:       rate.NewLimiter(rate.Every(10*time.Second), 5),
	}
}

const yearSeconds = 31536000

func (h *AuthHandler) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFuncPublic("POST /api/auth/login", h.login)
	mux.HandleFuncPublic("POST /api/auth/logout", h.logout)
	mux.HandleFuncPublic("POST /api/auth/users", h.createUser)
	mux.HandleFuncPublic("GET /api/auth/status", h.status)
	mux.HandleFuncSessionOnly("GET /api/auth/me", h.me)
	mux.HandleFuncSessionOnly("POST /api/auth/password", h.changePassword)

	mux.HandleFuncSessionOnly("GET /api/auth/keys", h.keys)
	mux.HandleFuncSessionOnly("POST /api/auth/keys", h.newKey)
	mux.HandleFuncSessionOnly("POST /api/auth/keys/userscripts", h.newUserscriptKey)
	mux.HandleFuncSessionOnly("DELETE /api/auth/keys/{id}", h.deleteKey)
	mux.HandleFuncSessionOnly("GET /api/auth/keys/scopes", h.scopes)
}

func (h *AuthHandler) login(w http.ResponseWriter, r *http.Request) {
	if !h.limiter.Allow() {
		http.Error(w, http.StatusText(http.StatusTooManyRequests), http.StatusTooManyRequests)
		return
	}

	var user domain.UserWithPassword
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err := dec.Decode(&user); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	token, err := h.authService.Login(r.Context(), user)
	if err != nil {
		if errors.Is(err, domain.ErrInvalidCredentials) {
			http.Error(w, "bad credentials", http.StatusUnauthorized)
			return
		}
		http.Error(w, "failed to login", http.StatusInternalServerError)
		return
	}

	http.SetCookie(w, h.sessionCookie(token, yearSeconds))
	w.WriteHeader(http.StatusNoContent)
}

func (h *AuthHandler) logout(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie("session")
	if err != nil {
		http.Error(w, "not logged in", http.StatusUnauthorized)
		return
	}

	err = h.authService.Logout(r.Context(), cookie.Value)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "not logged in", http.StatusUnauthorized)
			return
		}
		http.Error(w, "failed to logout", http.StatusInternalServerError)
		return
	}

	http.SetCookie(w, h.sessionCookie("", -1))
	w.WriteHeader(http.StatusNoContent)
}

func (h *AuthHandler) createUser(w http.ResponseWriter, r *http.Request) {
	_, err := h.authService.GetUser(r.Context())
	if !errors.Is(err, domain.ErrNotFound) && err != nil {
		http.Error(w, "failed to check user", http.StatusInternalServerError)
		return
	}
	if err == nil {
		http.Error(w, "user already setup", http.StatusConflict)
		return
	}

	var user domain.UserWithPassword
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err = dec.Decode(&user); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	err = h.authService.CreateUser(r.Context(), user)
	if err != nil {
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrConflict) {
			http.Error(w, "user already setup", http.StatusConflict)
			return
		}
		slog.Debug("failed to create user", "error", err)
		http.Error(w, "failed to create user", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *AuthHandler) me(w http.ResponseWriter, r *http.Request) {
	_, ok := UserIDFrom(r.Context())
	if !ok {
		http.Error(w, "not logged in", http.StatusUnauthorized)
		return
	}
	user, err := h.authService.GetUser(r.Context())
	if err != nil {
		http.Error(w, "failed to get user", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, user)
}

func (h *AuthHandler) changePassword(w http.ResponseWriter, r *http.Request) {
	u, err := h.authService.GetUser(r.Context())
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "user not setup", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to get user", http.StatusInternalServerError)
		return
	}

	var passwords struct {
		OldPassword string `json:"old_password"`
		NewPassword string `json:"new_password"`
	}
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	if err = dec.Decode(&passwords); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	token, err := h.authService.ChangePassword(r.Context(), u.Username, passwords.OldPassword, passwords.NewPassword)
	if err != nil {
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrInvalidCredentials) {
			http.Error(w, "password incorrect", http.StatusBadRequest)
			return
		}
		slog.Debug("failed to change password", "error", err)
		http.Error(w, "failed to change password", http.StatusInternalServerError)
		return
	}
	http.SetCookie(w, h.sessionCookie(token, yearSeconds))
	w.WriteHeader(http.StatusNoContent)
}

func (h *AuthHandler) status(w http.ResponseWriter, r *http.Request) {
	_, err := h.authService.GetUser(r.Context())
	if !errors.Is(err, domain.ErrNotFound) && err != nil {
		http.Error(w, "failed to check user", http.StatusInternalServerError)
		return
	}
	if err == nil {
		sendJSON(w, http.StatusOK, map[string]bool{"setup_required": false})
		return
	}
	sendJSON(w, http.StatusOK, map[string]bool{"setup_required": true})
}

func (h *AuthHandler) sessionCookie(value string, age int) *http.Cookie {
	return &http.Cookie{
		Name:     "session",
		Value:    value,
		Path:     "/",
		HttpOnly: true,
		Secure:   !h.allowInsecure,
		SameSite: http.SameSiteStrictMode,
		MaxAge:   age,
	}
}

func (h *AuthHandler) keys(w http.ResponseWriter, r *http.Request) {
	keys, err := h.authService.GetKeys(r.Context())
	if err != nil {
		http.Error(w, "failed to get keys", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusOK, keys)
}

func (h *AuthHandler) newKey(w http.ResponseWriter, r *http.Request) {
	var keyValues struct {
		Name   string   `json:"name"`
		Scopes []string `json:"scopes"`
	}
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	var err error
	if err = dec.Decode(&keyValues); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	key := struct {
		ID  int64  `json:"id"`
		Key string `json:"key"`
	}{}
	key.ID, key.Key, err = h.authService.CreateKey(r.Context(), keyValues.Name, keyValues.Scopes)
	if err != nil {
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		http.Error(w, "failed to generate key", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusCreated, key)
}

func (h *AuthHandler) newUserscriptKey(w http.ResponseWriter, r *http.Request) {
	var keyValues struct {
		Slug string `json:"slug"`
	}
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()

	var err error
	if err = dec.Decode(&keyValues); err != nil {
		slog.Debug("invalid request body", "error", err)
		http.Error(w, "Invalid request body", http.StatusBadRequest)
		return
	}

	key := struct {
		ID  int64  `json:"id"`
		Key string `json:"key"`
	}{}
	key.ID, key.Key, err = h.authService.CreateUserscriptKey(r.Context(), keyValues.Slug, r.UserAgent())
	if err != nil {
		if errors.Is(err, domain.ErrTrackerNotFound) {
			http.Error(w, "tracker not found", http.StatusBadRequest)
			return
		}
		if errors.Is(err, domain.ErrBadRequest) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		http.Error(w, "failed to generate key", http.StatusInternalServerError)
		return
	}
	sendJSON(w, http.StatusCreated, key)
}

func (h *AuthHandler) deleteKey(w http.ResponseWriter, r *http.Request) {
	idStr := r.PathValue("id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		http.Error(w, "bad id", http.StatusBadRequest)
		return
	}

	err = h.authService.DeleteKey(r.Context(), id)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.Error(w, "key not found", http.StatusNotFound)
			return
		}
		http.Error(w, "could not delete key", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *AuthHandler) scopes(w http.ResponseWriter, r *http.Request) {
	scopesMap := domain.AllScopes()
	scopes := make([]string, 0, len(scopesMap))
	for s := range scopesMap {
		scopes = append(scopes, string(s))
	}
	slices.Sort(scopes)
	sendJSON(w, http.StatusOK, scopes)
}
