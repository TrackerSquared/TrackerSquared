package repository

import (
	"context"
	"errors"
	"maps"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

func newKeyRepo(t *testing.T) *APIKeysRepository {
	t.Helper()
	return NewAPIKeysRepository(newTestDB(t))
}

func manualKey(name, hash string, scopes domain.KeyScopes) domain.APIKey {
	return domain.APIKey{Name: name, Hash: hash, Prefix: "t2_abcd", Scopes: scopes}
}

// userscriptKey is tied to a tracker by slug; that tracker must exist.
func userscriptKey(slug, hash string) domain.APIKey {
	device := "Firefox on Linux"
	return domain.APIKey{
		Name:        slug,
		Hash:        hash,
		Prefix:      "t2_wxyz",
		Scopes:      domain.IngestScope.Scopes(),
		TrackerSlug: &slug,
		Device:      &device,
	}
}

func mustCreateKey(t *testing.T, r *APIKeysRepository, key domain.APIKey) int64 {
	t.Helper()
	id, err := r.Create(context.Background(), key)
	if err != nil {
		t.Fatalf("Create %q: %v", key.Name, err)
	}
	return id
}

// Every scope a key can be given must be storable.
func TestAPIKeysEveryScopeCanBeStored(t *testing.T) {
	r := newKeyRepo(t)
	cases := map[string]domain.KeyScopes{
		"several": {domain.TrackersReadScope: {}, domain.DataReadScope: {}, domain.IngestScope: {}},
		"all":     domain.AllScopes(),
	}
	for scope := range domain.AllScopes() {
		cases[string(scope)] = scope.Scopes()
	}
	for name, scopes := range cases {
		t.Run(name, func(t *testing.T) {
			if _, err := r.Create(context.Background(), manualKey(name, "hash-"+name, scopes)); err != nil {
				t.Fatalf("Create with scopes %v: %v", scopes.String(), err)
			}
			got, err := r.GetFromHash(context.Background(), "hash-"+name)
			if err != nil {
				t.Fatalf("GetFromHash: %v", err)
			}
			if !maps.Equal(got.Scopes, scopes) {
				t.Errorf("scopes = %v, want %v", got.Scopes.String(), scopes.String())
			}
		})
	}
}

func TestAPIKeysCreateAndGetRoundTrip(t *testing.T) {
	db := newTestDB(t)
	r := NewAPIKeysRepository(db)
	seedTracker(t, db, "abc", true)
	in := userscriptKey("abc", "hash-1")

	before := time.Now().UTC().Add(-time.Second)
	id := mustCreateKey(t, r, in)

	got, err := r.GetFromHash(context.Background(), "hash-1")
	if err != nil {
		t.Fatalf("GetFromHash: %v", err)
	}
	if got.ID != id || got.Name != in.Name || got.Prefix != in.Prefix || got.Hash != in.Hash {
		t.Errorf("got %+v, want id %d and the stored fields of %+v", got, id, in)
	}
	if got.TrackerSlug == nil || *got.TrackerSlug != "abc" {
		t.Errorf("tracker slug = %v, want abc", got.TrackerSlug)
	}
	if got.Device == nil || *got.Device != *in.Device {
		t.Errorf("device = %v, want %q", got.Device, *in.Device)
	}
	if !maps.Equal(got.Scopes, in.Scopes) {
		t.Errorf("scopes = %v, want %v", got.Scopes.String(), in.Scopes.String())
	}
	if got.CreatedAt.Before(before) {
		t.Errorf("created_at = %v, want about now", got.CreatedAt)
	}
	if got.LastUsed != nil || got.UsedCount != 0 {
		t.Errorf("a new key has last used %v and count %d, want never used", got.LastUsed, got.UsedCount)
	}
}

// A key made by hand has no tracker.
func TestAPIKeysManualKeyHasNoTracker(t *testing.T) {
	r := newKeyRepo(t)
	mustCreateKey(t, r, manualKey("script", "hash-1", domain.TrackersReadScope.Scopes()))

	got, err := r.GetFromHash(context.Background(), "hash-1")
	if err != nil {
		t.Fatalf("GetFromHash: %v", err)
	}
	if got.TrackerSlug != nil || got.Device != nil {
		t.Errorf("manual key = %+v, want no tracker slug or device", got)
	}
}

func TestAPIKeysGetUnknownHashIsNotFound(t *testing.T) {
	r := newKeyRepo(t)
	if _, err := r.GetFromHash(context.Background(), "nope"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}

func TestAPIKeysDuplicateHashIsConflict(t *testing.T) {
	r := newKeyRepo(t)
	mustCreateKey(t, r, manualKey("one", "hash-1", domain.TrackersReadScope.Scopes()))
	if _, err := r.Create(context.Background(), manualKey("two", "hash-1", domain.TrackersReadScope.Scopes())); !errors.Is(err, domain.ErrConflict) {
		t.Errorf("duplicate hash err = %v, want a conflict", err)
	}
}

func TestAPIKeysListReturnsEveryKey(t *testing.T) {
	db := newTestDB(t)
	r := NewAPIKeysRepository(db)
	seedTracker(t, db, "abc", true)

	want := map[int64]string{
		mustCreateKey(t, r, manualKey("script", "hash-1", domain.TrackersReadScope.Scopes())): "script",
		mustCreateKey(t, r, userscriptKey("abc", "hash-2")):                                   "abc",
		mustCreateKey(t, r, manualKey("ingester", "hash-3", domain.IngestScope.Scopes())):     "ingester",
	}

	keys, err := r.List(context.Background())
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(keys) != len(want) {
		t.Fatalf("listed %d keys, want %d", len(keys), len(want))
	}
	for _, k := range keys {
		if want[k.ID] != k.Name {
			t.Errorf("key %d named %q, want %q", k.ID, k.Name, want[k.ID])
		}
	}
}

func TestAPIKeysListEmptyIsEmptySlice(t *testing.T) {
	keys, err := newKeyRepo(t).List(context.Background())
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if keys == nil || len(keys) != 0 {
		t.Errorf("List = %#v, want an empty, non-nil slice", keys)
	}
}

func TestAPIKeysUpdateUsedRecordsUse(t *testing.T) {
	r := newKeyRepo(t)
	ctx := context.Background()
	mustCreateKey(t, r, manualKey("script", "hash-1", domain.TrackersReadScope.Scopes()))

	before := time.Now().UTC().Add(-time.Second)
	for range 2 {
		if err := r.UpdateUsed(ctx, "hash-1"); err != nil {
			t.Fatalf("UpdateUsed: %v", err)
		}
	}

	got, err := r.GetFromHash(ctx, "hash-1")
	if err != nil {
		t.Fatalf("GetFromHash: %v", err)
	}
	if got.LastUsed == nil || got.LastUsed.Before(before) {
		t.Errorf("last used = %v, want about now", got.LastUsed)
	}
	if got.UsedCount != 2 {
		t.Errorf("used count = %d, want 2", got.UsedCount)
	}
}

// Only the key that was used is touched.
func TestAPIKeysUpdateUsedTouchesOnlyThatKey(t *testing.T) {
	r := newKeyRepo(t)
	ctx := context.Background()
	mustCreateKey(t, r, manualKey("one", "hash-1", domain.TrackersReadScope.Scopes()))
	mustCreateKey(t, r, manualKey("two", "hash-2", domain.TrackersReadScope.Scopes()))

	if err := r.UpdateUsed(ctx, "hash-1"); err != nil {
		t.Fatalf("UpdateUsed: %v", err)
	}
	got, err := r.GetFromHash(ctx, "hash-2")
	if err != nil {
		t.Fatalf("GetFromHash: %v", err)
	}
	if got.LastUsed != nil || got.UsedCount != 0 {
		t.Errorf("unused key has last used %v, count %d", got.LastUsed, got.UsedCount)
	}
}

func TestAPIKeysUpdateUsedUnknownIsNotFound(t *testing.T) {
	if err := newKeyRepo(t).UpdateUsed(context.Background(), "nope"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}

func TestAPIKeysDelete(t *testing.T) {
	r := newKeyRepo(t)
	ctx := context.Background()
	id := mustCreateKey(t, r, manualKey("one", "hash-1", domain.TrackersReadScope.Scopes()))
	mustCreateKey(t, r, manualKey("two", "hash-2", domain.TrackersReadScope.Scopes()))

	if err := r.DeleteKey(ctx, id); err != nil {
		t.Fatalf("DeleteKey: %v", err)
	}
	if _, err := r.GetFromHash(ctx, "hash-1"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("deleted key still found (err = %v)", err)
	}
	if _, err := r.GetFromHash(ctx, "hash-2"); err != nil {
		t.Errorf("the other key was removed too: %v", err)
	}
}

func TestAPIKeysDeleteUnknownIsNotFound(t *testing.T) {
	if err := newKeyRepo(t).DeleteKey(context.Background(), 99); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}

// A userscript key belongs to its tracker: removing the tracker removes its keys.
func TestAPIKeysCascadeWhenTrackerDeleted(t *testing.T) {
	db := newTestDB(t)
	r := NewAPIKeysRepository(db)
	ctx := context.Background()
	trackerSlug := seedTracker(t, db, "abc", true)
	mustCreateKey(t, r, userscriptKey("abc", "hash-1"))
	mustCreateKey(t, r, manualKey("script", "hash-2", domain.TrackersReadScope.Scopes()))

	if _, err := db.Exec(`DELETE FROM trackers WHERE slug = ?`, trackerSlug); err != nil {
		t.Fatalf("delete tracker: %v", err)
	}
	if _, err := r.GetFromHash(ctx, "hash-1"); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("userscript key survived its tracker (err = %v)", err)
	}
	if _, err := r.GetFromHash(ctx, "hash-2"); err != nil {
		t.Errorf("manual key removed with an unrelated tracker: %v", err)
	}
}

func TestAPIKeysRequireExistingTracker(t *testing.T) {
	r := newKeyRepo(t)
	if _, err := r.Create(context.Background(), userscriptKey("missing", "hash-1")); err == nil {
		t.Error("Create for a missing tracker succeeded, want a foreign key error")
	}
}
