package repository

import (
	"context"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"testing"
)

func newCredRepo(t *testing.T) (*CredentialRepository, string) {
	t.Helper()
	db := newTestDB(t)
	repo, err := NewCredentialRepository(db, testSecret)
	if err != nil {
		t.Fatalf("NewCredentialRepository: %v", err)
	}
	return repo, seedTracker(t, db, "crd", true)
}

func TestCredentialsRoundTripEncrypted(t *testing.T) {
	repo, tr := newCredRepo(t)
	ctx := context.Background()
	in := domain.Credentials{TrackerSlug: tr, Username: "user", Password: "hunter2", APIKey: "api-key-123", Cookies: "session=abc"}
	if err := repo.Create(ctx, &in); err != nil {
		t.Fatalf("Create: %v", err)
	}

	got, err := repo.GetByTrackerSlug(ctx, tr)
	if err != nil {
		t.Fatalf("GetByTrackerSlug: %v", err)
	}
	if *got != in {
		t.Errorf("round trip = %#v, want %#v", *got, in)
	}

	var user, pass, key, cookies string
	if err := repo.db.QueryRow(`SELECT username, password_enc, api_key_enc, cookies_enc FROM credentials WHERE tracker_slug = ?`, tr).
		Scan(&user, &pass, &key, &cookies); err != nil {
		t.Fatalf("read raw row: %v", err)
	}
	if user != "user" {
		t.Errorf("username stored as %q, want plain %q", user, "user")
	}
	for name, pair := range map[string][2]string{"password": {pass, in.Password}, "api_key": {key, in.APIKey}, "cookies": {cookies, in.Cookies}} {
		if pair[0] == pair[1] {
			t.Errorf("%s stored in plain text", name)
		}
	}
}

func TestCredentialsEmptySecretsRoundTrip(t *testing.T) {
	repo, tr := newCredRepo(t)
	ctx := context.Background()
	in := domain.Credentials{TrackerSlug: tr, APIKey: "only-key"}
	if err := repo.Create(ctx, &in); err != nil {
		t.Fatalf("Create: %v", err)
	}
	got, err := repo.GetByTrackerSlug(ctx, tr)
	if err != nil || *got != in {
		t.Errorf("round trip = %#v, %v; want %#v", got, err, in)
	}
}

func TestCredentialsUpdate(t *testing.T) {
	repo, tr := newCredRepo(t)
	ctx := context.Background()
	if err := repo.Create(ctx, &domain.Credentials{TrackerSlug: tr, Username: "old", APIKey: "old-key"}); err != nil {
		t.Fatalf("Create: %v", err)
	}
	want := domain.Credentials{TrackerSlug: tr, Username: "new", Password: "pw", APIKey: "new-key"}
	if err := repo.Update(ctx, &want); err != nil {
		t.Fatalf("Update: %v", err)
	}
	if got, err := repo.GetByTrackerSlug(ctx, tr); err != nil || *got != want {
		t.Errorf("after update = %#v, %v; want %#v", got, err, want)
	}

	if err := repo.Update(ctx, &domain.Credentials{TrackerSlug: "missing", APIKey: "x"}); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Update of missing tracker = %v, want ErrNotFound", err)
	}
}

func TestCredentialsMissingAndDuplicate(t *testing.T) {
	repo, tr := newCredRepo(t)
	ctx := context.Background()
	if _, err := repo.GetByTrackerSlug(ctx, tr); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("GetByTrackerSlug with none stored = %v, want ErrNotFound", err)
	}
	if err := repo.Delete(ctx, tr); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Delete with none stored = %v, want ErrNotFound", err)
	}

	orig := domain.Credentials{TrackerSlug: tr, APIKey: "first"}
	if err := repo.Create(ctx, &orig); err != nil {
		t.Fatalf("Create: %v", err)
	}
	if err := repo.Create(ctx, &domain.Credentials{TrackerSlug: tr, APIKey: "second"}); !errors.Is(err, domain.ErrConflict) {
		t.Errorf("second Create = %v, want ErrConflict", err)
	}
	if got, _ := repo.GetByTrackerSlug(ctx, tr); got == nil || *got != orig {
		t.Errorf("credentials = %#v, want unchanged %#v", got, orig)
	}

	if err := repo.Delete(ctx, tr); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if _, err := repo.GetByTrackerSlug(ctx, tr); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("after Delete = %v, want ErrNotFound", err)
	}
}

// Reading with the wrong key is an error, never garbage.
func TestCredentialsWrongSecretIsAnError(t *testing.T) {
	repo, tr := newCredRepo(t)
	ctx := context.Background()
	if err := repo.Create(ctx, &domain.Credentials{TrackerSlug: tr, APIKey: "secret"}); err != nil {
		t.Fatalf("Create: %v", err)
	}
	other, err := NewCredentialRepository(repo.db, []byte("ffffffffffffffffffffffffffffffff"))
	if err != nil {
		t.Fatalf("NewCredentialRepository: %v", err)
	}
	if got, err := other.GetByTrackerSlug(ctx, tr); err == nil {
		t.Errorf("GetByTrackerSlug with wrong secret = %#v, want an error", got)
	}
}
