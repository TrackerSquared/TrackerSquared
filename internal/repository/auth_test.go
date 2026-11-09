package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

func newAuthRepos(t *testing.T) (*UsersRepository, *SessionsRepository) {
	t.Helper()
	db := newTestDB(t)
	return NewUsersRepository(db), NewSessionsRepository(db)
}

func seedUser(t *testing.T, users *UsersRepository) int64 {
	t.Helper()
	id, err := users.Create(context.Background(), "admin", "hash-1")
	if err != nil {
		t.Fatalf("Create user: %v", err)
	}
	return id
}

// ---- users ----

func TestUsersCreateAndGetRoundTrip(t *testing.T) {
	users, _ := newAuthRepos(t)
	ctx := context.Background()

	id := seedUser(t, users)

	got, err := users.Get(ctx)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if got.ID != id || got.Username != "admin" {
		t.Errorf("Get = %+v, want id %d username admin", got, id)
	}
	if got.CreatedAt.IsZero() || got.UpdatedAt.IsZero() {
		t.Errorf("timestamps not set: %+v", got)
	}
}

func TestUsersGetWithNoUserIsNotFound(t *testing.T) {
	users, _ := newAuthRepos(t)
	if _, err := users.Get(context.Background()); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Get on empty table err = %v, want ErrNotFound", err)
	}
}

// The app is single-user: a second user must be rejected, whatever its username.
func TestUsersSecondCreateIsConflict(t *testing.T) {
	users, _ := newAuthRepos(t)
	seedUser(t, users)

	for _, name := range []string{"admin", "someone-else"} {
		if _, err := users.Create(context.Background(), name, "hash-2"); !errors.Is(err, domain.ErrConflict) &&
			!errors.Is(err, domain.ErrConstraintConflict) {
			t.Errorf("second Create(%q) err = %v, want a conflict", name, err)
		}
	}
}

func TestUsersGetPasswordHash(t *testing.T) {
	users, _ := newAuthRepos(t)
	id := seedUser(t, users)

	gotID, hash, err := users.GetPasswordHash(context.Background(), "admin")
	if err != nil {
		t.Fatalf("GetPasswordHash: %v", err)
	}
	if gotID != id || string(hash) != "hash-1" {
		t.Errorf("GetPasswordHash = %d, %q; want %d, hash-1", gotID, hash, id)
	}
}

func TestUsersGetPasswordHashUnknownUserIsNotFound(t *testing.T) {
	users, _ := newAuthRepos(t)
	seedUser(t, users)

	if _, _, err := users.GetPasswordHash(context.Background(), "nobody"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}

func TestUsersUpdate(t *testing.T) {
	users, _ := newAuthRepos(t)
	ctx := context.Background()
	id := seedUser(t, users)

	if err := users.Update(ctx, id, "admin", "hash-2"); err != nil {
		t.Fatalf("Update: %v", err)
	}
	_, hash, err := users.GetPasswordHash(ctx, "admin")
	if err != nil || string(hash) != "hash-2" {
		t.Errorf("hash after Update = %q, %v; want hash-2", hash, err)
	}
}

func TestUsersUpdateMissingUserIsNotFound(t *testing.T) {
	users, _ := newAuthRepos(t)
	if err := users.Update(context.Background(), 1, "admin", "hash"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}

// ---- sessions ----

func newSession(userID int64, hash string, expires time.Time) domain.Session {
	return domain.Session{
		TokenHash: hash,
		UserID:    userID,
		ExpiresAt: expires,
		CreatedAt: time.Now().UTC(),
	}
}

func TestSessionsCreateAndGetRoundTrip(t *testing.T) {
	users, sessions := newAuthRepos(t)
	ctx := context.Background()
	id := seedUser(t, users)

	in := newSession(id, "abc", time.Now().UTC().Add(time.Hour))
	if err := sessions.Create(ctx, in); err != nil {
		t.Fatalf("Create: %v", err)
	}

	got, err := sessions.Get(ctx, "abc")
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if got.TokenHash != in.TokenHash || got.UserID != in.UserID ||
		!got.ExpiresAt.Equal(in.ExpiresAt) || !got.CreatedAt.Equal(in.CreatedAt) {
		t.Errorf("Get = %+v, want %+v", got, in)
	}
}

// The repository returns facts: an expired row is still returned, and still exists.
// Deciding what "expired" means is the service's job.
func TestSessionsGetReturnsExpiredRow(t *testing.T) {
	users, sessions := newAuthRepos(t)
	ctx := context.Background()
	id := seedUser(t, users)

	if err := sessions.Create(ctx, newSession(id, "old", time.Now().UTC().Add(-time.Hour))); err != nil {
		t.Fatalf("Create: %v", err)
	}
	if _, err := sessions.Get(ctx, "old"); err != nil {
		t.Errorf("Get expired row err = %v, want nil", err)
	}
}

func TestSessionsGetUnknownIsNotFound(t *testing.T) {
	_, sessions := newAuthRepos(t)
	if _, err := sessions.Get(context.Background(), "nope"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}

func TestSessionsDuplicateHashIsConflict(t *testing.T) {
	users, sessions := newAuthRepos(t)
	ctx := context.Background()
	id := seedUser(t, users)

	s := newSession(id, "abc", time.Now().UTC().Add(time.Hour))
	if err := sessions.Create(ctx, s); err != nil {
		t.Fatalf("Create: %v", err)
	}
	err := sessions.Create(ctx, s)
	if !errors.Is(err, domain.ErrConflict) && !errors.Is(err, domain.ErrConstraintConflict) {
		t.Errorf("duplicate Create err = %v, want a conflict", err)
	}
}

func TestSessionsRefreshTokenMovesExpiry(t *testing.T) {
	users, sessions := newAuthRepos(t)
	ctx := context.Background()
	id := seedUser(t, users)

	if err := sessions.Create(ctx, newSession(id, "abc", time.Now().UTC().Add(time.Hour))); err != nil {
		t.Fatalf("Create: %v", err)
	}
	want := time.Now().UTC().Add(48 * time.Hour)
	if err := sessions.RefreshToken(ctx, "abc", want); err != nil {
		t.Fatalf("RefreshToken: %v", err)
	}

	got, err := sessions.Get(ctx, "abc")
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if !got.ExpiresAt.Equal(want) {
		t.Errorf("expires_at = %v, want %v", got.ExpiresAt, want)
	}
}

func TestSessionsRefreshTokenUnknownIsNotFound(t *testing.T) {
	_, sessions := newAuthRepos(t)
	err := sessions.RefreshToken(context.Background(), "nope", time.Now().UTC().Add(time.Hour))
	if !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}

func TestSessionsDelete(t *testing.T) {
	users, sessions := newAuthRepos(t)
	ctx := context.Background()
	id := seedUser(t, users)

	if err := sessions.Create(ctx, newSession(id, "abc", time.Now().UTC().Add(time.Hour))); err != nil {
		t.Fatalf("Create: %v", err)
	}
	if err := sessions.Delete(ctx, "abc"); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if _, err := sessions.Get(ctx, "abc"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Get after Delete err = %v, want ErrNotFound", err)
	}
}

func TestSessionsDeleteUnknownIsNotFound(t *testing.T) {
	_, sessions := newAuthRepos(t)
	if err := sessions.Delete(context.Background(), "nope"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}

func TestSessionsDeleteForUserRemovesAll(t *testing.T) {
	users, sessions := newAuthRepos(t)
	ctx := context.Background()
	id := seedUser(t, users)

	for _, h := range []string{"a", "b", "c"} {
		if err := sessions.Create(ctx, newSession(id, h, time.Now().UTC().Add(time.Hour))); err != nil {
			t.Fatalf("Create %s: %v", h, err)
		}
	}
	if err := sessions.DeleteForUser(ctx, id); err != nil {
		t.Fatalf("DeleteForUser: %v", err)
	}
	for _, h := range []string{"a", "b", "c"} {
		if _, err := sessions.Get(ctx, h); !errors.Is(err, domain.ErrNotFound) {
			t.Errorf("session %s still present after DeleteForUser (err = %v)", h, err)
		}
	}
}

// "Remove every session for this user" is already true when there are none,
// so it is not an error. Callers like ChangePassword rely on this.
func TestSessionsDeleteForUserWithNoSessionsSucceeds(t *testing.T) {
	users, sessions := newAuthRepos(t)
	id := seedUser(t, users)

	if err := sessions.DeleteForUser(context.Background(), id); err != nil {
		t.Errorf("DeleteForUser with no sessions err = %v, want nil", err)
	}
}

func TestSessionsCascadeWhenUserDeleted(t *testing.T) {
	users, sessions := newAuthRepos(t)
	ctx := context.Background()
	id := seedUser(t, users)

	if err := sessions.Create(ctx, newSession(id, "abc", time.Now().UTC().Add(time.Hour))); err != nil {
		t.Fatalf("Create: %v", err)
	}
	if _, err := users.db.Exec(`DELETE FROM users WHERE id = ?`, id); err != nil {
		t.Fatalf("delete user: %v", err)
	}
	if _, err := sessions.Get(ctx, "abc"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("session survived user deletion (err = %v)", err)
	}
}

func TestSessionsRequireExistingUser(t *testing.T) {
	_, sessions := newAuthRepos(t)
	if err := sessions.Create(context.Background(), newSession(99, "abc", time.Now().UTC().Add(time.Hour))); err == nil {
		t.Error("Create for a missing user succeeded, want a foreign key error")
	}
}
