package service

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/database"
	"github.com/TrackerSquared/TrackerSquared/internal/repository"
	"golang.org/x/crypto/bcrypt"
)

const (
	testUser = "admin"
	testPass = "correct horse battery staple"
)

type authTestEnv struct {
	t   *testing.T
	ctx context.Context
	db  *sql.DB
	svc *AuthService
}

func newAuthEnv(t *testing.T) *authTestEnv {
	t.Helper()
	db, err := database.NewDatabase(t.TempDir())
	if err != nil {
		t.Fatalf("NewDatabase: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	svc, err := NewAuthService(
		repository.NewUsersRepository(db),
		repository.NewSessionsRepository(db),
		repository.NewAPIKeysRepository(db),
		repository.NewTransactor(db),
		bcrypt.MinCost,
	)
	if err != nil {
		t.Fatalf("NewAuthService: %v", err)
	}
	return &authTestEnv{t: t, ctx: context.Background(), db: db, svc: svc}
}

// newAuthEnvWithUser also creates the single user (testUser / testPass).
func newAuthEnvWithUser(t *testing.T) *authTestEnv {
	t.Helper()
	e := newAuthEnv(t)
	if err := e.svc.CreateUser(e.ctx, domain.UserWithPassword{Username: testUser, Password: testPass}); err != nil {
		t.Fatalf("CreateUser: %v", err)
	}
	return e
}

func (e *authTestEnv) login(username, password string) (string, error) {
	return e.svc.Login(e.ctx, domain.UserWithPassword{Username: username, Password: password})
}

func (e *authTestEnv) mustLogin() string {
	e.t.Helper()
	token, err := e.login(testUser, testPass)
	if err != nil {
		e.t.Fatalf("Login: %v", err)
	}
	return token
}

func (e *authTestEnv) sessionCount() int {
	e.t.Helper()
	var n int
	if err := e.db.QueryRow(`SELECT COUNT(*) FROM sessions`).Scan(&n); err != nil {
		e.t.Fatalf("count sessions: %v", err)
	}
	return n
}

// setAllExpiries rewrites expires_at on every session, bypassing the service.
func (e *authTestEnv) setAllExpiries(at time.Time) {
	e.t.Helper()
	if _, err := e.db.Exec(`UPDATE sessions SET expires_at = ?`, at.UTC()); err != nil {
		e.t.Fatalf("set expires_at: %v", err)
	}
}

func (e *authTestEnv) onlyExpiry() time.Time {
	e.t.Helper()
	var at time.Time
	if err := e.db.QueryRow(`SELECT expires_at FROM sessions`).Scan(&at); err != nil {
		e.t.Fatalf("read expires_at: %v", err)
	}
	return at
}

// ---- CreateUser ----

func TestAuthCreateUserStoresBcryptHashNotPlaintext(t *testing.T) {
	e := newAuthEnvWithUser(t)

	var stored string
	if err := e.db.QueryRow(`SELECT password_hash FROM users`).Scan(&stored); err != nil {
		t.Fatalf("read hash: %v", err)
	}
	if stored == testPass {
		t.Fatal("password stored in plaintext")
	}
	if err := bcrypt.CompareHashAndPassword([]byte(stored), []byte(testPass)); err != nil {
		t.Errorf("stored hash does not verify the password: %v", err)
	}
}

func TestAuthCreateUserTwiceIsConflict(t *testing.T) {
	e := newAuthEnvWithUser(t)
	err := e.svc.CreateUser(e.ctx, domain.UserWithPassword{Username: "second", Password: "another password"})
	if !errors.Is(err, domain.ErrConflict) && !errors.Is(err, domain.ErrConstraintConflict) {
		t.Errorf("second CreateUser err = %v, want a conflict", err)
	}
}

func TestAuthCreateUserRejectsBadInput(t *testing.T) {
	cases := map[string]domain.UserWithPassword{
		"password over 72 bytes": {Username: testUser, Password: strings.Repeat("a", 73)},
		"empty password":         {Username: testUser, Password: ""},
		"empty username":         {Username: "", Password: testPass},
	}
	for name, in := range cases {
		t.Run(name, func(t *testing.T) {
			e := newAuthEnv(t)
			if err := e.svc.CreateUser(e.ctx, in); !errors.Is(err, domain.ErrBadRequest) {
				t.Errorf("err = %v, want ErrBadRequest", err)
			}
		})
	}
}

func TestAuthCreateUserAccepts72BytePassword(t *testing.T) {
	e := newAuthEnv(t)
	pw := strings.Repeat("a", 72)
	if err := e.svc.CreateUser(e.ctx, domain.UserWithPassword{Username: testUser, Password: pw}); err != nil {
		t.Fatalf("CreateUser: %v", err)
	}
	if _, err := e.login(testUser, pw); err != nil {
		t.Errorf("Login with 72-byte password: %v", err)
	}
}

// ---- Login ----

func TestAuthLoginReturnsUsableToken(t *testing.T) {
	e := newAuthEnvWithUser(t)
	token := e.mustLogin()
	if token == "" {
		t.Fatal("Login returned an empty token")
	}
	if _, err := e.svc.ValidateSession(e.ctx, token); err != nil {
		t.Errorf("ValidateSession(fresh token) = %v, want nil", err)
	}
}

func TestAuthLoginTokensAreUnique(t *testing.T) {
	e := newAuthEnvWithUser(t)
	a, b := e.mustLogin(), e.mustLogin()
	if a == b {
		t.Errorf("two logins returned the same token %q", a)
	}
	if n := e.sessionCount(); n != 2 {
		t.Errorf("sessions = %d, want 2", n)
	}
}

func TestAuthLoginDoesNotStoreRawToken(t *testing.T) {
	e := newAuthEnvWithUser(t)
	token := e.mustLogin()

	var n int
	if err := e.db.QueryRow(`SELECT COUNT(*) FROM sessions WHERE token_hash = ?`, token).Scan(&n); err != nil {
		t.Fatalf("query: %v", err)
	}
	if n != 0 {
		t.Error("raw session token stored in the database")
	}
}

func TestAuthLoginSetsExpiryAboutOneSessionLengthAhead(t *testing.T) {
	e := newAuthEnvWithUser(t)
	before := time.Now().UTC()
	e.mustLogin()

	got := e.onlyExpiry()
	if got.Before(before.Add(sessionLength-time.Minute)) || got.After(time.Now().UTC().Add(sessionLength+time.Minute)) {
		t.Errorf("expires_at = %v, want about %v", got, before.Add(sessionLength))
	}
}

func TestAuthLoginWrongPasswordIsInvalidCredentials(t *testing.T) {
	e := newAuthEnvWithUser(t)
	if _, err := e.login(testUser, "wrong"); !errors.Is(err, domain.ErrInvalidCredentials) {
		t.Errorf("err = %v, want ErrInvalidCredentials", err)
	}
	if n := e.sessionCount(); n != 0 {
		t.Errorf("failed login created %d sessions", n)
	}
}

// An unknown username must look exactly like a wrong password, so callers
// can't use the login endpoint to discover the username.
func TestAuthLoginUnknownUserIsInvalidCredentials(t *testing.T) {
	e := newAuthEnvWithUser(t)
	if _, err := e.login("nobody", testPass); !errors.Is(err, domain.ErrInvalidCredentials) {
		t.Errorf("err = %v, want ErrInvalidCredentials", err)
	}
}

func TestAuthLoginBeforeAnyUserIsInvalidCredentials(t *testing.T) {
	e := newAuthEnv(t)
	if _, err := e.login(testUser, testPass); !errors.Is(err, domain.ErrInvalidCredentials) {
		t.Errorf("err = %v, want ErrInvalidCredentials", err)
	}
}

// ---- ValidateSession ----

func TestAuthValidateUnknownTokenFails(t *testing.T) {
	e := newAuthEnvWithUser(t)
	if _, err := e.svc.ValidateSession(e.ctx, "not-a-real-token"); err == nil {
		t.Error("ValidateSession(unknown) = nil, want an error")
	}
}

func TestAuthValidateExpiredSessionFailsAndRemovesIt(t *testing.T) {
	e := newAuthEnvWithUser(t)
	token := e.mustLogin()
	e.setAllExpiries(time.Now().Add(-time.Minute))

	if _, err := e.svc.ValidateSession(e.ctx, token); !errors.Is(err, domain.ErrSessionExpired) {
		t.Errorf("err = %v, want ErrSessionExpired", err)
	}
	if n := e.sessionCount(); n != 0 {
		t.Errorf("expired session still stored (%d rows)", n)
	}
}

// Sliding expiry: once less than half the session length is left, a valid
// request extends the session to a full length again.
func TestAuthValidateRefreshesSessionPastHalfLife(t *testing.T) {
	e := newAuthEnvWithUser(t)
	token := e.mustLogin()
	e.setAllExpiries(time.Now().Add(time.Hour))

	if _, err := e.svc.ValidateSession(e.ctx, token); err != nil {
		t.Fatalf("ValidateSession: %v", err)
	}
	got := e.onlyExpiry()
	if got.Before(time.Now().UTC().Add(sessionLength - time.Minute)) {
		t.Errorf("expires_at = %v, want extended to about now+%v", got, sessionLength)
	}
	if _, err := e.svc.ValidateSession(e.ctx, token); err != nil {
		t.Errorf("ValidateSession after refresh = %v, want nil", err)
	}
}

// With more than half the session left, validation must not rewrite the row.
func TestAuthValidateDoesNotRefreshFreshSession(t *testing.T) {
	e := newAuthEnvWithUser(t)
	token := e.mustLogin()
	fixed := time.Now().UTC().Add(sessionLength - time.Hour).Truncate(time.Second)
	e.setAllExpiries(fixed)

	if _, err := e.svc.ValidateSession(e.ctx, token); err != nil {
		t.Fatalf("ValidateSession: %v", err)
	}
	if got := e.onlyExpiry(); !got.Equal(fixed) {
		t.Errorf("expires_at = %v, want unchanged %v", got, fixed)
	}
}

// ---- Logout ----

func TestAuthLogoutInvalidatesOnlyThatSession(t *testing.T) {
	e := newAuthEnvWithUser(t)
	a, b := e.mustLogin(), e.mustLogin()

	if err := e.svc.Logout(e.ctx, a); err != nil {
		t.Fatalf("Logout: %v", err)
	}
	if _, err := e.svc.ValidateSession(e.ctx, a); err == nil {
		t.Error("logged-out session still validates")
	}
	if _, err := e.svc.ValidateSession(e.ctx, b); err != nil {
		t.Errorf("other session = %v, want still valid", err)
	}
}

func TestAuthLogoutUnknownTokenIsNotFound(t *testing.T) {
	e := newAuthEnvWithUser(t)
	if err := e.svc.Logout(e.ctx, "not-a-real-token"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}

// ---- ChangePassword ----

func (e *authTestEnv) changePassword(oldPw, newPw string) error {
	_, err := e.svc.ChangePassword(e.ctx, testUser, oldPw, newPw)
	return err
}

// The caller stays logged in: ChangePassword hands back a fresh session that
// works, while every session from before the change stops working.
func TestAuthChangePasswordReturnsWorkingSession(t *testing.T) {
	e := newAuthEnvWithUser(t)
	old := e.mustLogin()

	token, err := e.svc.ChangePassword(e.ctx, testUser, testPass, "a brand new password")
	if err != nil {
		t.Fatalf("ChangePassword: %v", err)
	}
	if token == "" {
		t.Fatal("ChangePassword returned an empty token")
	}
	if _, err := e.svc.ValidateSession(e.ctx, token); err != nil {
		t.Errorf("new session = %v, want valid", err)
	}
	if _, err := e.svc.ValidateSession(e.ctx, old); err == nil {
		t.Error("session from before the change still validates")
	}
	if n := e.sessionCount(); n != 1 {
		t.Errorf("sessions = %d, want only the new one", n)
	}
}

func TestAuthChangePasswordFailureReturnsNoSession(t *testing.T) {
	e := newAuthEnvWithUser(t)
	token, err := e.svc.ChangePassword(e.ctx, testUser, "wrong", "a brand new password")
	if err == nil || token != "" {
		t.Errorf("ChangePassword(wrong old) = %q, %v; want no token and an error", token, err)
	}
	if n := e.sessionCount(); n != 0 {
		t.Errorf("failed change created %d sessions", n)
	}
}

func TestAuthChangePassword(t *testing.T) {
	e := newAuthEnvWithUser(t)
	const newPw = "a brand new password"

	if err := e.changePassword(testPass, newPw); err != nil {
		t.Fatalf("ChangePassword: %v", err)
	}
	if _, err := e.login(testUser, testPass); !errors.Is(err, domain.ErrInvalidCredentials) {
		t.Errorf("old password login err = %v, want ErrInvalidCredentials", err)
	}
	if _, err := e.login(testUser, newPw); err != nil {
		t.Errorf("new password login: %v", err)
	}
}

func TestAuthChangePasswordLogsOutExistingSessions(t *testing.T) {
	e := newAuthEnvWithUser(t)
	token := e.mustLogin()

	if err := e.changePassword(testPass, "a brand new password"); err != nil {
		t.Fatalf("ChangePassword: %v", err)
	}
	if _, err := e.svc.ValidateSession(e.ctx, token); err == nil {
		t.Error("session from before the password change still validates")
	}
}

// Changing the password must not depend on there being a session to delete
// (e.g. a CLI reset, or every session already expired).
func TestAuthChangePasswordWithNoSessions(t *testing.T) {
	e := newAuthEnvWithUser(t)
	if err := e.changePassword(testPass, "a brand new password"); err != nil {
		t.Errorf("ChangePassword with no sessions = %v, want nil", err)
	}
}

func TestAuthChangePasswordWrongOldPasswordChangesNothing(t *testing.T) {
	e := newAuthEnvWithUser(t)
	token := e.mustLogin()

	if err := e.changePassword("wrong", "a brand new password"); !errors.Is(err, domain.ErrInvalidCredentials) {
		t.Errorf("err = %v, want ErrInvalidCredentials", err)
	}
	if _, err := e.login(testUser, testPass); err != nil {
		t.Errorf("original password no longer works: %v", err)
	}
	if _, err := e.svc.ValidateSession(e.ctx, token); err != nil {
		t.Errorf("session revoked by a failed password change: %v", err)
	}
}

func TestAuthChangePasswordKeepsUsername(t *testing.T) {
	e := newAuthEnvWithUser(t)
	if err := e.changePassword(testPass, "a brand new password"); err != nil {
		t.Fatalf("ChangePassword: %v", err)
	}
	var name string
	if err := e.db.QueryRow(`SELECT username FROM users`).Scan(&name); err != nil {
		t.Fatalf("read username: %v", err)
	}
	if name != testUser {
		t.Errorf("username = %q, want %q", name, testUser)
	}
}

func TestAuthChangePasswordRejectsTooLongNewPassword(t *testing.T) {
	e := newAuthEnvWithUser(t)
	if err := e.changePassword(testPass, strings.Repeat("a", 73)); !errors.Is(err, domain.ErrBadRequest) {
		t.Errorf("err = %v, want ErrBadRequest", err)
	}
	if _, err := e.login(testUser, testPass); err != nil {
		t.Errorf("original password no longer works: %v", err)
	}
}

func TestAuthValidateReturnsSessionUserID(t *testing.T) {
	e := newAuthEnvWithUser(t)
	token := e.mustLogin()

	var want int64
	if err := e.db.QueryRow(`SELECT id FROM users`).Scan(&want); err != nil {
		t.Fatalf("read user id: %v", err)
	}
	got, err := e.svc.ValidateSession(e.ctx, token)
	if err != nil {
		t.Fatalf("ValidateSession: %v", err)
	}
	if got != want {
		t.Errorf("ValidateSession user id = %d, want %d", got, want)
	}
}

// An unknown username must still pay for a bcrypt compare, otherwise response
// time reveals whether the username exists. bcrypt dominates both paths, so
// the unknown-user path should take a comparable time; the bound is loose
// (a quarter) to keep this stable on slow or busy machines.
func TestAuthLoginUnknownUserTakesComparableTime(t *testing.T) {
	e := newAuthEnvWithUser(t)

	timeLogin := func(username string) time.Duration {
		start := time.Now()
		_, _ = e.login(username, "wrong password")
		return time.Since(start)
	}
	timeLogin(testUser) // warm up

	known, unknown := timeLogin(testUser), timeLogin("nobody")
	if unknown < known/4 {
		t.Errorf("unknown-user login took %v vs %v for a real user; a bcrypt compare is being skipped", unknown, known)
	}
}

// ---- review for v0.1.4 ----

// The cost passed to NewAuthService is the cost passwords are hashed with. main
// passes 12; tests pass MinCost so they run quickly.
func TestAuthHashesWithConfiguredBcryptCost(t *testing.T) {
	e := newAuthEnvWithUser(t)

	var stored string
	if err := e.db.QueryRow(`SELECT password_hash FROM users`).Scan(&stored); err != nil {
		t.Fatalf("read hash: %v", err)
	}
	cost, err := bcrypt.Cost([]byte(stored))
	if err != nil {
		t.Fatalf("bcrypt.Cost: %v", err)
	}
	if cost != bcrypt.MinCost {
		t.Errorf("hash cost = %d, want the configured %d", cost, bcrypt.MinCost)
	}
}

// A changed password is hashed with the configured cost too.
func TestAuthChangePasswordUsesConfiguredBcryptCost(t *testing.T) {
	e := newAuthEnvWithUser(t)
	if err := e.changePassword(testPass, "a brand new password"); err != nil {
		t.Fatalf("ChangePassword: %v", err)
	}
	var stored string
	if err := e.db.QueryRow(`SELECT password_hash FROM users`).Scan(&stored); err != nil {
		t.Fatalf("read hash: %v", err)
	}
	if cost, _ := bcrypt.Cost([]byte(stored)); cost != bcrypt.MinCost {
		t.Errorf("hash cost = %d, want the configured %d", cost, bcrypt.MinCost)
	}
}
