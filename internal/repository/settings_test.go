package repository

import (
	"context"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"testing"
)

func newSettingsRepo(t *testing.T) (*SettingsRepository, *rawSettings) {
	t.Helper()
	db := newTestDB(t)
	repo, err := NewSettingsRepository(db, testSecret)
	if err != nil {
		t.Fatalf("NewSettingsRepository: %v", err)
	}
	return repo, &rawSettings{t: t, repo: repo}
}

// rawSettings reads app_settings directly, so tests can see what is really stored.
type rawSettings struct {
	t    *testing.T
	repo *SettingsRepository
}

func (r *rawSettings) value(key string) (value string, encrypted bool) {
	r.t.Helper()
	err := r.repo.db.QueryRow(`SELECT value, is_encrypted FROM app_settings WHERE key = ?`, key).Scan(&value, &encrypted)
	if err != nil {
		r.t.Fatalf("read %s: %v", key, err)
	}
	return value, encrypted
}

func TestSettingsCreateRoundTrips(t *testing.T) {
	for _, encrypt := range []bool{false, true} {
		name := map[bool]string{false: "plain", true: "encrypted"}[encrypt]
		t.Run(name, func(t *testing.T) {
			repo, raw := newSettingsRepo(t)
			ctx := context.Background()
			in := domain.Setting{Key: "k", Category: domain.WebhookCategory, Value: "generic://hook.example/x", ShouldEncrypt: encrypt}
			if _, err := repo.Create(ctx, in); err != nil {
				t.Fatalf("Create: %v", err)
			}

			got, err := repo.GetByKey(ctx, "k")
			if err != nil {
				t.Fatalf("GetByKey: %v", err)
			}
			if *got != in {
				t.Errorf("GetByKey = %+v, want %+v", *got, in)
			}
			list, err := repo.GetByCategory(ctx, domain.WebhookCategory)
			if err != nil || len(list) != 1 || *list[0] != in {
				t.Errorf("GetByCategory = %v, %v; want [%+v]", list, err, in)
			}

			stored, flag := raw.value("k")
			if flag != encrypt {
				t.Errorf("is_encrypted = %v, want %v", flag, encrypt)
			}
			if encrypt && stored == in.Value {
				t.Errorf("encrypted setting stored in plain text")
			}
			if !encrypt && stored != in.Value {
				t.Errorf("plain setting stored as %q, want %q", stored, in.Value)
			}
		})
	}
}

func TestSettingsCreateDuplicateIsConflict(t *testing.T) {
	repo, _ := newSettingsRepo(t)
	ctx := context.Background()
	orig := domain.Setting{Key: "k", Category: domain.WebhookCategory, Value: "first"}
	if _, err := repo.Create(ctx, orig); err != nil {
		t.Fatalf("Create: %v", err)
	}
	_, err := repo.Create(ctx, domain.Setting{Key: "k", Category: domain.GeneralCategory, Value: "second"})
	if !errors.Is(err, domain.ErrConflict) {
		t.Errorf("err = %v, want ErrConflict", err)
	}
	if got, _ := repo.GetByKey(ctx, "k"); got == nil || *got != orig {
		t.Errorf("setting = %+v, want unchanged %+v", got, orig)
	}
}

func TestSettingsUpsertReplacesValueAndCategory(t *testing.T) {
	repo, raw := newSettingsRepo(t)
	ctx := context.Background()
	if err := repo.Upsert(ctx, domain.Setting{Key: "k", Category: domain.GeneralCategory, Value: "1"}); err != nil {
		t.Fatalf("Upsert (insert): %v", err)
	}
	want := domain.Setting{Key: "k", Category: domain.QuiCategory, Value: "secret", ShouldEncrypt: true}
	if err := repo.Upsert(ctx, want); err != nil {
		t.Fatalf("Upsert (update): %v", err)
	}
	got, err := repo.GetByKey(ctx, "k")
	if err != nil || *got != want {
		t.Errorf("GetByKey = %+v, %v; want %+v", got, err, want)
	}
	if stored, _ := raw.value("k"); stored == "secret" {
		t.Errorf("upserted encrypted value stored in plain text")
	}
	if list, _ := repo.GetByCategory(ctx, domain.GeneralCategory); len(list) != 0 {
		t.Errorf("old category still lists %v", list)
	}
}

func TestSettingsMissingKey(t *testing.T) {
	repo, _ := newSettingsRepo(t)
	ctx := context.Background()
	if _, err := repo.GetByKey(ctx, "missing"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("GetByKey = %v, want ErrNotFound", err)
	}
	if err := repo.Delete(ctx, "missing"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("Delete = %v, want ErrNotFound", err)
	}
	if list, err := repo.GetByCategory(ctx, domain.GeneralCategory); err != nil || len(list) != 0 {
		t.Errorf("GetByCategory = %v, %v; want empty", list, err)
	}
}

func TestSettingsDelete(t *testing.T) {
	repo, _ := newSettingsRepo(t)
	ctx := context.Background()
	for _, k := range []string{"a", "b"} {
		if _, err := repo.Create(ctx, domain.Setting{Key: k, Category: domain.GeneralCategory, Value: "1"}); err != nil {
			t.Fatalf("Create: %v", err)
		}
	}
	if err := repo.Delete(ctx, "a"); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if _, err := repo.GetByKey(ctx, "a"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("deleted key still readable: %v", err)
	}
	if _, err := repo.GetByKey(ctx, "b"); err != nil {
		t.Errorf("other key gone: %v", err)
	}
}

// Reading with the wrong key is an error, never garbage.
func TestSettingsWrongSecretIsAnError(t *testing.T) {
	repo, _ := newSettingsRepo(t)
	ctx := context.Background()
	if _, err := repo.Create(ctx, domain.Setting{Key: "k", Category: domain.WebhookCategory, Value: "secret", ShouldEncrypt: true}); err != nil {
		t.Fatalf("Create: %v", err)
	}
	other, err := NewSettingsRepository(repo.db, []byte("ffffffffffffffffffffffffffffffff"))
	if err != nil {
		t.Fatalf("NewSettingsRepository: %v", err)
	}
	if got, err := other.GetByKey(ctx, "k"); err == nil {
		t.Errorf("GetByKey with wrong secret = %+v, want an error", got)
	}
	if got, err := other.GetByCategory(ctx, domain.WebhookCategory); err == nil {
		t.Errorf("GetByCategory with wrong secret = %v, want an error", got)
	}
}
