package handler

// The full-stack HTTP tests live in internal/app, which wires the whole router. The
// tests here build only part of it, or call unexported handler code directly.

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// asSession stands in for the auth middleware with a valid session, for tests that
// build only part of the router. The real middleware is tested in auth_test.go and
// internal/app/apiKeys_test.go.
func asSession(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), userIDKey{}, int64(1))))
	})
}

// createdKey is the response to creating an API key.
type createdKey struct {
	ID  int64  `json:"id"`
	Key string `json:"key"`
}

// decodeJSON decodes a recorder body, failing the test with the raw body on error.
func decodeJSON[T any](t *testing.T, rec *httptest.ResponseRecorder) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
		t.Fatalf("decode %T from %q: %v", v, rec.Body.String(), err)
	}
	return v
}

// assertStatus fails with the response body so failures explain themselves.
func assertStatus(t *testing.T, rec *httptest.ResponseRecorder, want int) {
	t.Helper()
	if rec.Code != want {
		t.Errorf("status = %d, want %d; body: %s", rec.Code, want, strings.TrimSpace(rec.Body.String()))
	}
}
