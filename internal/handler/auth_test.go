package handler

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/database"
	"github.com/TrackerSquared/TrackerSquared/internal/repository"
	"github.com/TrackerSquared/TrackerSquared/internal/service"
	"golang.org/x/crypto/bcrypt"
)

const (
	authTestUser = "admin"
	authTestPass = "correct horse battery staple"
)

// whoamiRoutes is a stand-in protected endpoint. It records whether it ran
// and echoes the user ID the middleware put in the context.
type whoamiRoutes struct{ calls int }

func (w *whoamiRoutes) RegisterRoutes(mux *MuxWithScope) {
	mux.HandleFuncSessionOnly("GET /api/test/whoami", func(rw http.ResponseWriter, r *http.Request) {
		w.calls++
		id, ok := UserIDFrom(r.Context())
		if !ok {
			http.Error(rw, "no user id in context", http.StatusInternalServerError)
			return
		}
		rw.Write([]byte(strconv.FormatInt(id, 10)))
	})
}

type authEnv struct {
	t      *testing.T
	db     *sql.DB
	svc    *service.AuthService
	whoami *whoamiRoutes
	server http.Handler
}

// newAuthTestEnv returns an environment whose single user (authTestUser) already exists.
func newAuthTestEnv(t *testing.T, allowInsecure bool) *authEnv {
	t.Helper()
	e := newEmptyAuthTestEnv(t, allowInsecure)
	if err := e.svc.CreateUser(context.Background(), domain.UserWithPassword{Username: authTestUser, Password: authTestPass}); err != nil {
		t.Fatalf("CreateUser: %v", err)
	}
	return e
}

// newEmptyAuthTestEnv returns a fresh install: no user has been set up yet.
func newEmptyAuthTestEnv(t *testing.T, allowInsecure bool) *authEnv {
	t.Helper()
	db, err := database.NewDatabase(t.TempDir())
	if err != nil {
		t.Fatalf("NewDatabase: %v", err)
	}
	t.Cleanup(func() { db.Close() })

	svc, err := service.NewAuthService(
		repository.NewUsersRepository(db),
		repository.NewSessionsRepository(db),
		repository.NewAPIKeysRepository(db),
		repository.NewTransactor(db),
		bcrypt.MinCost,
	)
	if err != nil {
		t.Fatalf("NewAuthService: %v", err)
	}
	dist := fstest.MapFS{
		"index.html":    {Data: []byte("<html>spa</html>")},
		"assets/app.js": {Data: []byte("console.log(1)")},
	}
	whoami := &whoamiRoutes{}
	router, err := NewRouter(svc, dist, NewAuthHandler(svc, allowInsecure), whoami)
	if err != nil {
		t.Fatalf("NewRouter: %v", err)
	}

	return &authEnv{t: t, db: db, svc: svc, whoami: whoami, server: router}
}

func (e *authEnv) request(method, path, body string, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	e.t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	for _, c := range cookies {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	e.server.ServeHTTP(rec, req)
	return rec
}

func loginBody(user, pass string) string {
	b, _ := json.Marshal(map[string]string{"username": user, "password": pass})
	return string(b)
}

func sessionCookie(rec *httptest.ResponseRecorder) *http.Cookie {
	for _, c := range rec.Result().Cookies() {
		if c.Name == "session" {
			return c
		}
	}
	return nil
}

// login performs a real login and returns the session cookie as a browser would resend it.
func (e *authEnv) login() *http.Cookie {
	e.t.Helper()
	rec := e.request(http.MethodPost, "/api/auth/login", loginBody(authTestUser, authTestPass))
	if rec.Code != http.StatusNoContent {
		e.t.Fatalf("login status = %d, body %q", rec.Code, rec.Body.String())
	}
	c := sessionCookie(rec)
	if c == nil {
		e.t.Fatal("login set no session cookie")
	}
	return &http.Cookie{Name: c.Name, Value: c.Value}
}

// ---- login ----

func TestLoginSetsSecureSessionCookie(t *testing.T) {
	e := newAuthTestEnv(t, false)
	rec := e.request(http.MethodPost, "/api/auth/login", loginBody(authTestUser, authTestPass))
	assertStatus(t, rec, http.StatusNoContent)

	c := sessionCookie(rec)
	if c == nil {
		t.Fatal("no session cookie set")
	}
	if c.Value == "" {
		t.Error("session cookie has an empty value")
	}
	if !c.HttpOnly {
		t.Error("session cookie is not HttpOnly")
	}
	if !c.Secure {
		t.Error("session cookie is not Secure while insecure mode is off")
	}
	if c.SameSite != http.SameSiteLaxMode && c.SameSite != http.SameSiteStrictMode {
		t.Errorf("SameSite = %v, want Lax or Strict", c.SameSite)
	}
	if c.Path != "/" {
		t.Errorf("Path = %q, want /", c.Path)
	}
	// The browser must keep the cookie: a Max-Age of 0 or less deletes it on arrival.
	if c.MaxAge <= 0 {
		t.Errorf("MaxAge = %d (header %q), want a positive lifetime",
			c.MaxAge, rec.Header().Get("Set-Cookie"))
	}
}

func TestLoginCookieNotSecureInInsecureMode(t *testing.T) {
	e := newAuthTestEnv(t, true)
	rec := e.request(http.MethodPost, "/api/auth/login", loginBody(authTestUser, authTestPass))
	assertStatus(t, rec, http.StatusNoContent)
	if c := sessionCookie(rec); c == nil || c.Secure {
		t.Errorf("cookie = %+v, want a non-Secure session cookie", c)
	}
}

func TestLoginRejectsBadCredentials(t *testing.T) {
	cases := map[string]string{
		"wrong password": loginBody(authTestUser, "wrong password"),
		"unknown user":   loginBody("nobody", authTestPass),
	}
	for name, body := range cases {
		t.Run(name, func(t *testing.T) {
			e := newAuthTestEnv(t, false)
			rec := e.request(http.MethodPost, "/api/auth/login", body)
			assertStatus(t, rec, http.StatusUnauthorized)
			if sessionCookie(rec) != nil {
				t.Error("failed login set a session cookie")
			}
		})
	}
}

func TestLoginMalformedBodyIsBadRequest(t *testing.T) {
	e := newAuthTestEnv(t, false)
	for _, body := range []string{"", "not json", `{"username":"admin","password":"x","extra":1}`} {
		rec := e.request(http.MethodPost, "/api/auth/login", body)
		assertStatus(t, rec, http.StatusBadRequest)
	}
}

// ---- middleware ----

func TestMiddlewareAllowsPublicPathsWithoutSession(t *testing.T) {
	e := newAuthTestEnv(t, false)
	for _, path := range []string{"/", "/assets/app.js", "/trackers/5", "/settings"} {
		rec := e.request(http.MethodGet, path, "")
		if rec.Code != http.StatusOK {
			t.Errorf("GET %s = %d, want 200 (SPA is public)", path, rec.Code)
		}
	}
}

func TestMiddlewareRejectsProtectedPathsWithoutSession(t *testing.T) {
	e := newAuthTestEnv(t, false)
	for _, path := range []string{"/api/test/whoami", "/api/auth/me", "/api/auth/keys"} {
		rec := e.request(http.MethodGet, path, "")
		if rec.Code != http.StatusUnauthorized {
			t.Errorf("GET %s = %d, want 401", path, rec.Code)
		}
	}
	if e.whoami.calls != 0 {
		t.Errorf("protected handler ran %d times without a session", e.whoami.calls)
	}
}

// An API path nothing handles is not found. It must not fall through to the SPA,
// which would answer a client expecting JSON with a 200 and the app's HTML.
func TestUnknownAPIPathIsNotFound(t *testing.T) {
	e := newAuthTestEnv(t, false)
	cookie := e.login()
	for _, path := range []string{"/api/nope", "/api/test/whoami/extra"} {
		if rec := e.request(http.MethodGet, path, "", cookie); rec.Code != http.StatusNotFound {
			t.Errorf("GET %s = %d %q, want 404", path, rec.Code, rec.Body.String())
		}
	}
}

func TestMiddlewareRejectsUnknownSession(t *testing.T) {
	e := newAuthTestEnv(t, false)
	rec := e.request(http.MethodGet, "/api/test/whoami", "", &http.Cookie{Name: "session", Value: "made-up"})
	assertStatus(t, rec, http.StatusUnauthorized)
	if e.whoami.calls != 0 {
		t.Error("protected handler ran with an unknown session")
	}
}

func TestMiddlewareRejectsExpiredSession(t *testing.T) {
	e := newAuthTestEnv(t, false)
	cookie := e.login()
	if _, err := e.db.Exec(`UPDATE sessions SET expires_at = ?`, time.Now().UTC().Add(-time.Minute)); err != nil {
		t.Fatalf("expire session: %v", err)
	}
	rec := e.request(http.MethodGet, "/api/test/whoami", "", cookie)
	assertStatus(t, rec, http.StatusUnauthorized)
}

func TestMiddlewarePassesValidSessionWithUserID(t *testing.T) {
	e := newAuthTestEnv(t, false)
	cookie := e.login()

	var wantID int64
	if err := e.db.QueryRow(`SELECT id FROM users`).Scan(&wantID); err != nil {
		t.Fatalf("read user id: %v", err)
	}
	rec := e.request(http.MethodGet, "/api/test/whoami", "", cookie)
	assertStatus(t, rec, http.StatusOK)
	if got := rec.Body.String(); got != strconv.FormatInt(wantID, 10) {
		t.Errorf("user id in context = %q, want %d", got, wantID)
	}
}

// A storage failure is a server error, not "you are logged out".
func TestMiddlewareStorageErrorIs500(t *testing.T) {
	e := newAuthTestEnv(t, false)
	cookie := e.login()
	e.db.Close()

	rec := e.request(http.MethodGet, "/api/test/whoami", "", cookie)
	assertStatus(t, rec, http.StatusInternalServerError)
}

// Odd spellings of a protected path must never reach the protected handler
// without a session. (The mux may redirect them; it must not serve them.)
func TestMiddlewareOddPathsDoNotBypassAuth(t *testing.T) {
	e := newAuthTestEnv(t, false)
	for _, path := range []string{
		"//api/test/whoami",
		"/api//test/whoami",
		"/api/./test/whoami",
		"/x/../api/test/whoami",
		"/%61pi/test/whoami",
		"/api/auth/login/../../test/whoami",
	} {
		rec := e.request(http.MethodGet, path, "")
		if rec.Code == http.StatusOK && rec.Body.String() != "<html>spa</html>" {
			t.Errorf("GET %s = 200 %q without a session", path, rec.Body.String())
		}
	}
	if e.whoami.calls != 0 {
		t.Errorf("protected handler ran %d times without a session", e.whoami.calls)
	}
}

// ---- me ----

func TestMeReturnsCurrentUser(t *testing.T) {
	e := newAuthTestEnv(t, false)
	cookie := e.login()

	rec := e.request(http.MethodGet, "/api/auth/me", "", cookie)
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[map[string]any](t, rec)
	if got["username"] != authTestUser {
		t.Errorf("me = %v, want username %q", got, authTestUser)
	}
	if strings.Contains(rec.Body.String(), "$2") {
		t.Errorf("me response looks like it contains a bcrypt hash: %s", rec.Body.String())
	}
}

// ---- logout ----

func TestLogoutClearsCookieAndEndsSession(t *testing.T) {
	e := newAuthTestEnv(t, false)
	cookie := e.login()

	rec := e.request(http.MethodPost, "/api/auth/logout", "", cookie)
	assertStatus(t, rec, http.StatusNoContent)
	if c := sessionCookie(rec); c == nil || c.MaxAge >= 0 {
		t.Errorf("logout cookie = %+v, want the session cookie cleared (MaxAge < 0)", c)
	}

	rec = e.request(http.MethodGet, "/api/test/whoami", "", cookie)
	assertStatus(t, rec, http.StatusUnauthorized)
}

func TestLogoutOnlyEndsThatSession(t *testing.T) {
	e := newAuthTestEnv(t, false)
	a, b := e.login(), e.login()

	assertStatus(t, e.request(http.MethodPost, "/api/auth/logout", "", a), http.StatusNoContent)
	assertStatus(t, e.request(http.MethodGet, "/api/test/whoami", "", b), http.StatusOK)
}

// ---- create user ----

// The app is single-user: once a user exists, creating another is a conflict, not a server error.
func TestCreateUserWhenUserExistsIsConflict(t *testing.T) {
	e := newAuthTestEnv(t, false)
	cookie := e.login()

	rec := e.request(http.MethodPost, "/api/auth/users", loginBody("second", "another password"), cookie)
	assertStatus(t, rec, http.StatusConflict)
}

// ---- status & first-run setup ----

func setupRequired(t *testing.T, rec *httptest.ResponseRecorder) bool {
	t.Helper()
	assertStatus(t, rec, http.StatusOK)
	got := decodeJSON[map[string]bool](t, rec)
	v, ok := got["setup_required"]
	if !ok {
		t.Fatalf("status body %s has no setup_required", rec.Body.String())
	}
	return v
}

func TestStatusIsPublicAndReportsSetup(t *testing.T) {
	fresh := newEmptyAuthTestEnv(t, false)
	if !setupRequired(t, fresh.request(http.MethodGet, "/api/auth/status", "")) {
		t.Error("fresh install: setup_required = false, want true")
	}

	done := newAuthTestEnv(t, false)
	if setupRequired(t, done.request(http.MethodGet, "/api/auth/status", "")) {
		t.Error("user exists: setup_required = true, want false")
	}
}

func TestSetupCreatesFirstUserWithoutSession(t *testing.T) {
	e := newEmptyAuthTestEnv(t, false)

	rec := e.request(http.MethodPost, "/api/auth/users", loginBody(authTestUser, authTestPass))
	assertStatus(t, rec, http.StatusNoContent)

	if setupRequired(t, e.request(http.MethodGet, "/api/auth/status", "")) {
		t.Error("setup_required still true after setup")
	}
	cookie := e.login()
	assertStatus(t, e.request(http.MethodGet, "/api/test/whoami", "", cookie), http.StatusOK)
}

func TestSetupRejectsInvalidInputAsBadRequest(t *testing.T) {
	cases := map[string]string{
		"short password": loginBody(authTestUser, "ab"),
		"empty username": loginBody("", authTestPass),
		"malformed":      "not json",
	}
	for name, body := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEmptyAuthTestEnv(t, false)
			assertStatus(t, e.request(http.MethodPost, "/api/auth/users", body), http.StatusBadRequest)
			if !setupRequired(t, e.request(http.MethodGet, "/api/auth/status", "")) {
				t.Error("a rejected setup still created a user")
			}
		})
	}
}

// Once set up, the public setup endpoint must not let anyone replace the user.
func TestSetupAfterUserExistsIsConflictWithoutSession(t *testing.T) {
	e := newAuthTestEnv(t, false)
	rec := e.request(http.MethodPost, "/api/auth/users", loginBody("intruder", "another password"))
	assertStatus(t, rec, http.StatusConflict)

	if rec := e.request(http.MethodPost, "/api/auth/login", loginBody("intruder", "another password")); rec.Code != http.StatusUnauthorized {
		t.Errorf("intruder login = %d, want 401", rec.Code)
	}
}

// ---- change password ----

func passwordBody(oldPw, newPw string) string {
	b, _ := json.Marshal(map[string]string{"old_password": oldPw, "new_password": newPw})
	return string(b)
}

func TestChangePasswordKeepsCallerLoggedInAndEndsOtherSessions(t *testing.T) {
	e := newAuthTestEnv(t, false)
	caller, other := e.login(), e.login()
	const newPw = "a brand new password"

	rec := e.request(http.MethodPost, "/api/auth/password", passwordBody(authTestPass, newPw), caller)
	assertStatus(t, rec, http.StatusNoContent)

	c := sessionCookie(rec)
	if c == nil || c.Value == "" || c.MaxAge <= 0 {
		t.Fatalf("change password cookie = %+v, want a new long-lived session cookie", c)
	}
	if !c.HttpOnly || !c.Secure {
		t.Errorf("new session cookie flags: HttpOnly=%v Secure=%v, want both", c.HttpOnly, c.Secure)
	}
	fresh := &http.Cookie{Name: c.Name, Value: c.Value}

	assertStatus(t, e.request(http.MethodGet, "/api/test/whoami", "", fresh), http.StatusOK)
	assertStatus(t, e.request(http.MethodGet, "/api/test/whoami", "", caller), http.StatusUnauthorized)
	assertStatus(t, e.request(http.MethodGet, "/api/test/whoami", "", other), http.StatusUnauthorized)

	assertStatus(t, e.request(http.MethodPost, "/api/auth/login", loginBody(authTestUser, newPw)), http.StatusNoContent)
	assertStatus(t, e.request(http.MethodPost, "/api/auth/login", loginBody(authTestUser, authTestPass)), http.StatusUnauthorized)
}

// A wrong current password is a form error, not "you're logged out": it must
// not be 401 (the frontend treats 401 as a lost session) and must not end the session.
func TestChangePasswordWrongCurrentPasswordIsBadRequest(t *testing.T) {
	e := newAuthTestEnv(t, false)
	cookie := e.login()

	rec := e.request(http.MethodPost, "/api/auth/password", passwordBody("wrong", "a brand new password"), cookie)
	assertStatus(t, rec, http.StatusBadRequest)
	if sessionCookie(rec) != nil {
		t.Error("failed change set a session cookie")
	}
	assertStatus(t, e.request(http.MethodGet, "/api/test/whoami", "", cookie), http.StatusOK)
	assertStatus(t, e.request(http.MethodPost, "/api/auth/login", loginBody(authTestUser, authTestPass)), http.StatusNoContent)
}

func TestChangePasswordInvalidNewPasswordIsBadRequest(t *testing.T) {
	e := newAuthTestEnv(t, false)
	cookie := e.login()

	for _, body := range []string{passwordBody(authTestPass, "ab"), passwordBody(authTestPass, strings.Repeat("a", 73)), "not json"} {
		assertStatus(t, e.request(http.MethodPost, "/api/auth/password", body, cookie), http.StatusBadRequest)
	}
	assertStatus(t, e.request(http.MethodGet, "/api/test/whoami", "", cookie), http.StatusOK)
}

func TestChangePasswordRequiresSession(t *testing.T) {
	e := newAuthTestEnv(t, false)
	rec := e.request(http.MethodPost, "/api/auth/password", passwordBody(authTestPass, "a brand new password"))
	assertStatus(t, rec, http.StatusUnauthorized)
	assertStatus(t, e.request(http.MethodPost, "/api/auth/login", loginBody(authTestUser, authTestPass)), http.StatusNoContent)
}

// ---- rate limiting ----

// After a burst of attempts, login is refused with 429 even with the right
// password, so guessing can't be sped up by mixing in correct credentials.
func TestLoginIsRateLimited(t *testing.T) {
	e := newAuthTestEnv(t, false)
	got429 := false
	for range 20 {
		rec := e.request(http.MethodPost, "/api/auth/login", loginBody(authTestUser, "wrong password"))
		if rec.Code == http.StatusTooManyRequests {
			got429 = true
			break
		}
	}
	if !got429 {
		t.Fatal("20 rapid failed logins never returned 429")
	}
	rec := e.request(http.MethodPost, "/api/auth/login", loginBody(authTestUser, authTestPass))
	assertStatus(t, rec, http.StatusTooManyRequests)
	if sessionCookie(rec) != nil {
		t.Error("rate-limited login still set a session cookie")
	}
}

// The limit is on logging in only: an existing session keeps working.
func TestLoginRateLimitDoesNotAffectSessions(t *testing.T) {
	e := newAuthTestEnv(t, false)
	cookie := e.login()
	for range 20 {
		e.request(http.MethodPost, "/api/auth/login", loginBody(authTestUser, "wrong password"))
	}
	assertStatus(t, e.request(http.MethodGet, "/api/test/whoami", "", cookie), http.StatusOK)
}
