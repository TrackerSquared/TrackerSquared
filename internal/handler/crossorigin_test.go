package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// Cross-origin (CSRF) protection matters only where the browser attaches
// credentials on its own, which here means the session cookie. Requests that
// carry an API key are made deliberately by a script that holds the key, so
// they must work from any origin: userscripts send them from the tracker's site
// or from a browser extension (Safari's Userscripts app sends an extension
// origin and Sec-Fetch-Site: cross-site).

// writeRoutes is a stand-in for an unsafe-method endpoint, reachable by a key
// with data:write or by a signed-in session.
type writeRoutes struct{ calls int }

func (w *writeRoutes) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFunc("POST /api/test/write", domain.DataWriteScope, func(rw http.ResponseWriter, r *http.Request) {
		w.calls++
		rw.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("GET /api/test/read", domain.DataWriteScope, func(rw http.ResponseWriter, r *http.Request) {
		w.calls++
		rw.WriteHeader(http.StatusNoContent)
	})
}

type crossOriginEnv struct {
	*authEnv
	write *writeRoutes
}

func newCrossOriginEnv(t *testing.T) *crossOriginEnv {
	t.Helper()
	base := newAuthTestEnv(t, true)

	dist := fstest.MapFS{"index.html": {Data: []byte("<html>spa</html>")}}
	write := &writeRoutes{}
	router, err := NewRouter(base.svc, dist, NewAuthHandler(base.svc, true), base.whoami, write)
	if err != nil {
		t.Fatalf("NewRouter: %v", err)
	}
	base.server = router
	return &crossOriginEnv{authEnv: base, write: write}
}

func (e *crossOriginEnv) key() string {
	e.t.Helper()
	_, key, err := e.svc.CreateKey(context.Background(), "test", []string{string(domain.DataWriteScope)})
	if err != nil {
		e.t.Fatalf("CreateKey: %v", err)
	}
	return key
}

// crossSite headers as a browser sends them on a request from another site.
var crossSiteHeaders = []struct {
	name    string
	headers map[string]string
}{
	{"sec-fetch-site cross-site", map[string]string{"Sec-Fetch-Site": "cross-site", "Origin": "https://tracker.example"}},
	{"safari extension origin", map[string]string{"Sec-Fetch-Site": "cross-site", "Origin": "safari-web-extension://0123-abcd"}},
	{"origin only, no sec-fetch-site", map[string]string{"Origin": "https://tracker.example"}},
}

func (e *crossOriginEnv) send(method, target, body string, headers map[string]string, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	e.t.Helper()
	req := httptest.NewRequest(method, target, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	for _, c := range cookies {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	e.server.ServeHTTP(rec, req)
	return rec
}

// ---- API keys: allowed from any origin ----

func TestCrossOriginBearerKeyIsAllowed(t *testing.T) {
	for _, tc := range crossSiteHeaders {
		t.Run(tc.name, func(t *testing.T) {
			e := newCrossOriginEnv(t)
			headers := map[string]string{"Authorization": "Bearer " + e.key()}
			for k, v := range tc.headers {
				headers[k] = v
			}
			rec := e.send(http.MethodPost, "/api/test/write", "{}", headers)
			assertStatus(t, rec, http.StatusNoContent)
			if e.write.calls != 1 {
				t.Errorf("handler calls = %d, want 1", e.write.calls)
			}
		})
	}
}

func TestCrossOriginQueryKeyIsAllowed(t *testing.T) {
	for _, tc := range crossSiteHeaders {
		t.Run(tc.name, func(t *testing.T) {
			e := newCrossOriginEnv(t)
			rec := e.send(http.MethodPost, "/api/test/write?api_key="+url.QueryEscape(e.key()), "{}", tc.headers)
			assertStatus(t, rec, http.StatusNoContent)
			if e.write.calls != 1 {
				t.Errorf("handler calls = %d, want 1", e.write.calls)
			}
		})
	}
}

// A cross-site request can't make a bad key fall through to the session: a
// key that is present but wrong is rejected as a key, even with a valid cookie.
func TestCrossOriginBadKeyWithSessionDoesNotUseSession(t *testing.T) {
	e := newCrossOriginEnv(t)
	cookie := e.login()
	headers := map[string]string{"Authorization": "Bearer not-a-real-key"}
	for k, v := range crossSiteHeaders[0].headers {
		headers[k] = v
	}
	rec := e.send(http.MethodPost, "/api/test/write", "{}", headers, cookie)
	if rec.Code < 400 || rec.Code >= 500 {
		t.Errorf("status = %d, want a 4xx rejection", rec.Code)
	}
	if e.write.calls != 0 {
		t.Errorf("handler ran %d times, want 0", e.write.calls)
	}
}

// ---- sessions: same-origin only for unsafe methods ----

func TestCrossOriginSessionWriteIsForbidden(t *testing.T) {
	for _, tc := range crossSiteHeaders {
		t.Run(tc.name, func(t *testing.T) {
			e := newCrossOriginEnv(t)
			cookie := e.login()
			rec := e.send(http.MethodPost, "/api/test/write", "{}", tc.headers, cookie)
			assertStatus(t, rec, http.StatusForbidden)
			if e.write.calls != 0 {
				t.Errorf("handler ran %d times, want 0", e.write.calls)
			}
		})
	}
}

func TestCrossOriginSessionOnlyWriteIsForbidden(t *testing.T) {
	e := newCrossOriginEnv(t)
	cookie := e.login()
	rec := e.send(http.MethodPost, "/api/auth/keys", `{"name":"x","scopes":["data:read"]}`, crossSiteHeaders[0].headers, cookie)
	assertStatus(t, rec, http.StatusForbidden)
}

func TestSameOriginSessionWriteIsAllowed(t *testing.T) {
	cases := []struct {
		name    string
		headers map[string]string
	}{
		{"sec-fetch-site same-origin", map[string]string{"Sec-Fetch-Site": "same-origin", "Origin": "http://example.com"}},
		{"origin matches host", map[string]string{"Origin": "http://example.com"}},
		{"no browser headers", map[string]string{}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newCrossOriginEnv(t)
			cookie := e.login()
			rec := e.send(http.MethodPost, "/api/test/write", "{}", tc.headers, cookie)
			assertStatus(t, rec, http.StatusNoContent)
		})
	}
}

// Safe methods aren't state-changing, so cross-site reads with a session pass
// the check (the browser's same-origin policy stops the page reading the reply).
func TestCrossOriginSessionReadIsAllowed(t *testing.T) {
	e := newCrossOriginEnv(t)
	cookie := e.login()
	rec := e.send(http.MethodGet, "/api/test/read", "", crossSiteHeaders[0].headers, cookie)
	assertStatus(t, rec, http.StatusNoContent)
}

// ---- public auth routes: cookie-setting/-reading, so same-origin only ----

func TestCrossOriginLoginIsForbidden(t *testing.T) {
	e := newCrossOriginEnv(t)
	rec := e.send(http.MethodPost, "/api/auth/login", loginBody(authTestUser, authTestPass), crossSiteHeaders[0].headers)
	assertStatus(t, rec, http.StatusForbidden)
	if c := sessionCookie(rec); c != nil {
		t.Error("cross-site login set a session cookie")
	}
}

func TestCrossOriginLogoutIsForbidden(t *testing.T) {
	e := newCrossOriginEnv(t)
	cookie := e.login()
	rec := e.send(http.MethodPost, "/api/auth/logout", "", crossSiteHeaders[0].headers, cookie)
	assertStatus(t, rec, http.StatusForbidden)

	// The session must still work.
	rec = e.request(http.MethodGet, "/api/test/whoami", "", cookie)
	assertStatus(t, rec, http.StatusOK)
}

func TestCrossOriginSetupIsForbidden(t *testing.T) {
	base := newEmptyAuthTestEnv(t, true)
	e := &crossOriginEnv{authEnv: base}
	rec := e.send(http.MethodPost, "/api/auth/users", loginBody(authTestUser, authTestPass), crossSiteHeaders[0].headers)
	assertStatus(t, rec, http.StatusForbidden)

	if _, err := base.svc.GetUser(context.Background()); err == nil {
		t.Error("cross-site setup created a user")
	}
}

func TestSameOriginLoginIsAllowed(t *testing.T) {
	e := newCrossOriginEnv(t)
	rec := e.send(http.MethodPost, "/api/auth/login", loginBody(authTestUser, authTestPass), map[string]string{"Sec-Fetch-Site": "same-origin"})
	assertStatus(t, rec, http.StatusNoContent)
}
