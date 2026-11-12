package handler

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
)

type ctxKey struct{}

func RequireAuth(auth *service.AuthService) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if isPublic(r) {
				next.ServeHTTP(w, r)
				return
			}

			cookie, err := r.Cookie("session")
			if err != nil {
				http.Error(w, "not logged in", http.StatusUnauthorized)
				return
			}

			id, err := auth.ValidateSession(r.Context(), cookie.Value)
			if err != nil {
				if errors.Is(err, domain.ErrSessionExpired) || errors.Is(err, domain.ErrNotFound) {
					http.Error(w, "not logged in", http.StatusUnauthorized)
					return
				}
				http.Error(w, "could not validate session", http.StatusInternalServerError)
				return
			}

			ctxWithID := context.WithValue(r.Context(), ctxKey{}, id)
			reqWithCtx := r.WithContext(ctxWithID)
			next.ServeHTTP(w, reqWithCtx)
		})
	}
}

func UserIDFrom(ctx context.Context) (int64, bool) {
	id, isOk := ctx.Value(ctxKey{}).(int64)
	if !isOk {
		return 0, false
	}
	return id, true
}

func isPublic(r *http.Request) bool {
	if r.URL.Path == "/api/auth/login" ||
		(r.URL.Path == "/api/auth/users" && r.Method == http.MethodPost) ||
		r.URL.Path == "/api/auth/status" {
		return true
	}
	if strings.HasPrefix(r.URL.Path, "/userscripts") {
		return false
	}
	if strings.HasPrefix(r.URL.Path, "/api/") {
		return false
	}
	return true
}
