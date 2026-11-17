package handler

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
)

type userIDKey struct{}
type scopeKey struct{}
type slugKey struct{}

func RequireAuth(auth *service.AuthService) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		handleKey := func(w http.ResponseWriter, r *http.Request, key string) {
			scope, slug, err := auth.ValidateKey(r.Context(), key)
			if err != nil {
				if errors.Is(err, domain.ErrInvalidCredentials) {
					http.Error(w, http.StatusText(http.StatusUnauthorized), http.StatusUnauthorized)
					return
				}
				http.Error(w, "could not check key", http.StatusInternalServerError)
				return
			}

			ctx := context.WithValue(r.Context(), scopeKey{}, scope)
			if slug != nil {
				ctx = context.WithValue(r.Context(), slugKey{}, *slug)
			}
			next.ServeHTTP(w, r.WithContext(ctx))
		}

		handleSession := func(w http.ResponseWriter, r *http.Request) {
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

			ctx := context.WithValue(r.Context(), userIDKey{}, id)
			ctx = context.WithValue(ctx, scopeKey{}, domain.AllScopes())
			reqWithCtx := r.WithContext(ctx)
			next.ServeHTTP(w, reqWithCtx)
		}

		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if isPublic(r) {
				next.ServeHTTP(w, r)
				return
			}

			key := r.Header.Get("Authorization")
			if key != "" {
				if !strings.HasPrefix(key, "Bearer ") {
					http.Error(w, "bad key format", http.StatusBadRequest)
					return
				}
				key = strings.TrimPrefix(key, "Bearer ")
				handleKey(w, r, key)
				return
			}
			key = r.URL.Query().Get("api_key")
			if key != "" {
				handleKey(w, r, key)
				return
			}

			handleSession(w, r)
		})
	}
}

func UserIDFrom(ctx context.Context) (int64, bool) {
	id, isOk := ctx.Value(userIDKey{}).(int64)
	if !isOk {
		return 0, false
	}
	return id, true
}

func ScopeFrom(ctx context.Context) (map[domain.KeyScope]struct{}, bool) {
	scopes, isOk := ctx.Value(scopeKey{}).(map[domain.KeyScope]struct{})
	if !isOk {
		return nil, false
	}
	return scopes, true
}

func SlugFrom(ctx context.Context) (string, bool) {
	slug, isOk := ctx.Value(slugKey{}).(string)
	if !isOk {
		return "", false
	}
	return slug, true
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
