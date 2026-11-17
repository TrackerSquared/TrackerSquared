package handler

import (
	"net/http"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

func requireSession(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		_, ok := UserIDFrom(r.Context())
		if !ok {
			_, ok := ScopeFrom(r.Context())
			if ok {
				http.Error(w, "invalid route for key", http.StatusForbidden)
				return
			}
			http.Error(w, http.StatusText(http.StatusUnauthorized), http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	}
}

func requireScope(scope domain.KeyScope, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		_, ok := UserIDFrom(r.Context())
		if ok {
			next.ServeHTTP(w, r)
			return
		}

		keyScopes, ok := ScopeFrom(r.Context())
		if !ok {
			http.Error(w, "invalid scope for key", http.StatusForbidden)
			return
		}
		if _, ok := keyScopes[scope]; !ok {
			http.Error(w, "invalid scope for key", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	}
}

func requireSlug(queryVal string, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		slug, ok := SlugFrom(r.Context())
		if !ok {
			next.ServeHTTP(w, r)
			return
		}
		if r.PathValue(queryVal) == slug {
			next.ServeHTTP(w, r)
			return
		}
		http.Error(w, "invalid tracker for key", http.StatusForbidden)
	}
}
