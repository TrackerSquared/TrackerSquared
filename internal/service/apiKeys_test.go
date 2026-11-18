package service

import (
	"errors"
	"maps"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

// A key is "t2_" and URL-safe text: it goes in an Authorization header, a JSON body
// and a userscript's update URL, so raw bytes would be mangled on the way.
var keyFormat = regexp.MustCompile(`^t2_[A-Za-z0-9_-]{32,}$`)

// seedTracker adds a tracker, which a userscript key for that slug needs.
func (e *authTestEnv) seedTracker(slug string) string {
	e.t.Helper()
	if _, err := e.db.Exec(`INSERT INTO trackers (name, url, slug, is_active) VALUES (?, ?, ?, 1)`,
		"tracker "+slug, "https://"+slug+".example", slug); err != nil {
		e.t.Fatalf("seed tracker %s: %v", slug, err)
	}
	return slug
}

func (e *authTestEnv) mustCreateKey(name string, scopes domain.KeyScopes) (int64, string) {
	e.t.Helper()
	id, key, err := e.svc.CreateKey(e.ctx, name, scopeNames(scopes))
	if err != nil {
		e.t.Fatalf("CreateKey(%q, %s): %v", name, scopes.String(), err)
	}
	return id, key
}

func (e *authTestEnv) mustUserscriptKey(slug string) (int64, string) {
	e.t.Helper()
	id, key, err := e.svc.CreateUserscriptKey(e.ctx, slug, "Firefox on Linux")
	if err != nil {
		e.t.Fatalf("CreateUserscriptKey(%s): %v", slug, err)
	}
	return id, key
}

func (e *authTestEnv) keyByID(id int64) domain.APIKey {
	e.t.Helper()
	keys, err := e.svc.GetKeys(e.ctx)
	if err != nil {
		e.t.Fatalf("GetKeys: %v", err)
	}
	for _, k := range keys {
		if k.ID == id {
			return k
		}
	}
	e.t.Fatalf("key %d not listed", id)
	return domain.APIKey{}
}

func TestAPIKeyCreateReturnsWellFormedKey(t *testing.T) {
	e := newAuthEnv(t)
	_, key := e.mustCreateKey("script", domain.TrackersReadScope.Scopes())
	if !keyFormat.MatchString(key) {
		t.Errorf("key %q isn't t2_ followed by URL-safe text", key)
	}
}

func TestAPIKeyCreateKeysAreUnique(t *testing.T) {
	e := newAuthEnv(t)
	seen := map[string]bool{}
	for range 5 {
		_, key := e.mustCreateKey("script", domain.TrackersReadScope.Scopes())
		if seen[key] {
			t.Fatalf("key %q handed out twice", key)
		}
		seen[key] = true
	}
}

// Only a hash is stored. The listed prefix is the start of the key, to tell keys apart.
func TestAPIKeyStoresHashNotPlaintext(t *testing.T) {
	e := newAuthEnv(t)
	id, key := e.mustCreateKey("script", domain.TrackersReadScope.Scopes())

	var stored string
	if err := e.db.QueryRow(`SELECT key_hash FROM api_keys WHERE id = ?`, id).Scan(&stored); err != nil {
		t.Fatalf("read hash: %v", err)
	}
	if stored == "" || strings.Contains(stored, key) || strings.Contains(stored, strings.TrimPrefix(key, "t2_")) {
		t.Errorf("stored hash %q is empty or contains the key", stored)
	}

	listed := e.keyByID(id)
	if listed.Prefix == "" || !strings.HasPrefix(key, listed.Prefix) || len(listed.Prefix) >= len(key)/2 {
		t.Errorf("prefix %q should be a short start of the key", listed.Prefix)
	}
}

func TestAPIKeyCreateKeepsName(t *testing.T) {
	e := newAuthEnv(t)
	id, _ := e.mustCreateKey("backup script", domain.TrackersReadScope.Scopes())
	if got := e.keyByID(id).Name; got != "backup script" {
		t.Errorf("name = %q, want %q", got, "backup script")
	}
}

// The scopes asked for are the scopes granted, no more.
func TestAPIKeyCreateGrantsOnlyRequestedScopes(t *testing.T) {
	for name, want := range map[string]domain.KeyScopes{
		"ingest":  domain.IngestScope.Scopes(),
		"several": {domain.TrackersReadScope: {}, domain.DataReadScope: {}},
	} {
		t.Run(name, func(t *testing.T) {
			e := newAuthEnv(t)
			_, key := e.mustCreateKey("script", want)
			got, _, err := e.svc.ValidateKey(e.ctx, key)
			if err != nil {
				t.Fatalf("ValidateKey: %v", err)
			}
			if !maps.Equal(got, want) {
				t.Errorf("scopes = %v, want %v", got.String(), want.String())
			}
		})
	}
}

func TestAPIKeyCreateRejectsBadInput(t *testing.T) {
	cases := map[string]struct {
		name   string
		scopes domain.KeyScopes
	}{
		"empty name":    {"", domain.TrackersReadScope.Scopes()},
		"blank name":    {"   ", domain.TrackersReadScope.Scopes()},
		"unknown scope": {"script", domain.KeyScope("admin").Scopes()},
		"no scopes":     {"script", domain.KeyScopes{}},
		"nil scopes":    {"script", nil},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			e := newAuthEnv(t)
			if _, _, err := e.svc.CreateKey(e.ctx, c.name, scopeNames(c.scopes)); !errors.Is(err, domain.ErrBadRequest) {
				t.Errorf("err = %v, want ErrBadRequest", err)
			}
			var n int
			if err := e.db.QueryRow(`SELECT COUNT(*) FROM api_keys`).Scan(&n); err != nil || n != 0 {
				t.Errorf("api_keys rows = %d (%v), want 0", n, err)
			}
		})
	}
}

func TestAPIKeyManualKeyHasNoTracker(t *testing.T) {
	e := newAuthEnv(t)
	_, key := e.mustCreateKey("script", domain.IngestScope.Scopes())
	_, slug, err := e.svc.ValidateKey(e.ctx, key)
	if err != nil {
		t.Fatalf("ValidateKey: %v", err)
	}
	if slug != nil {
		t.Errorf("manual key is tied to tracker %q, want none", *slug)
	}
}

func TestAPIKeyUserscriptKeyIsIngestOnlyForItsTracker(t *testing.T) {
	e := newAuthEnv(t)
	id, key := e.mustUserscriptKey(e.seedTracker("abc"))
	if !keyFormat.MatchString(key) {
		t.Errorf("key %q isn't t2_ followed by URL-safe text", key)
	}

	scopes, slug, err := e.svc.ValidateKey(e.ctx, key)
	if err != nil {
		t.Fatalf("ValidateKey: %v", err)
	}
	if _, ok := scopes[domain.IngestScope]; !ok || len(scopes) != 1 {
		t.Errorf("scopes = %v, want only %s", scopes.String(), domain.IngestScope)
	}
	if slug == nil || *slug != "abc" {
		t.Errorf("slug = %v, want abc", slug)
	}

	listed := e.keyByID(id)
	if listed.TrackerSlug == nil || *listed.TrackerSlug != "abc" || listed.Device == nil || *listed.Device != "Firefox on Linux" {
		t.Errorf("listed = %+v, want slug abc and the device", listed)
	}
}

// D2: each download is its own key, so revoking one device leaves the others working.
func TestAPIKeyUserscriptKeysAreIndependent(t *testing.T) {
	e := newAuthEnv(t)
	slug := e.seedTracker("abc")
	firstID, first := e.mustUserscriptKey(slug)
	_, second := e.mustUserscriptKey(slug)
	if first == second {
		t.Fatal("two downloads got the same key")
	}

	if err := e.svc.DeleteKey(e.ctx, firstID); err != nil {
		t.Fatalf("DeleteKey: %v", err)
	}
	if _, _, err := e.svc.ValidateKey(e.ctx, first); !errors.Is(err, domain.ErrInvalidCredentials) {
		t.Errorf("revoked key err = %v, want ErrInvalidCredentials", err)
	}
	if _, _, err := e.svc.ValidateKey(e.ctx, second); err != nil {
		t.Errorf("the other device's key stopped working: %v", err)
	}
}

// Anything that isn't a live key is just bad credentials, never a server error.
func TestAPIKeyValidateRejectsUnknownKeys(t *testing.T) {
	e := newAuthEnv(t)
	_, real := e.mustCreateKey("script", domain.TrackersReadScope.Scopes())
	for name, key := range map[string]string{
		"empty":        "",
		"garbage":      "hello",
		"no prefix":    strings.TrimPrefix(real, "t2_"),
		"one changed":  flipLast(real),
		"extra suffix": real + "x",
		"well formed":  "t2_" + strings.Repeat("A", len(real)-3),
	} {
		t.Run(name, func(t *testing.T) {
			if _, _, err := e.svc.ValidateKey(e.ctx, key); !errors.Is(err, domain.ErrInvalidCredentials) {
				t.Errorf("err = %v, want ErrInvalidCredentials", err)
			}
		})
	}
}

func TestAPIKeyValidateRecordsUse(t *testing.T) {
	e := newAuthEnv(t)
	id, key := e.mustCreateKey("script", domain.TrackersReadScope.Scopes())

	before := time.Now().UTC().Add(-time.Second)
	for range 3 {
		if _, _, err := e.svc.ValidateKey(e.ctx, key); err != nil {
			t.Fatalf("ValidateKey: %v", err)
		}
	}
	got := e.keyByID(id)
	if got.LastUsed == nil || got.LastUsed.Before(before) {
		t.Errorf("last used = %v, want about now", got.LastUsed)
	}
	if got.UsedCount != 3 {
		t.Errorf("used count = %d, want 3", got.UsedCount)
	}
}

func TestAPIKeyRevokedKeyFailsValidation(t *testing.T) {
	e := newAuthEnv(t)
	id, key := e.mustCreateKey("script", domain.TrackersReadScope.Scopes())
	if err := e.svc.DeleteKey(e.ctx, id); err != nil {
		t.Fatalf("DeleteKey: %v", err)
	}
	if _, _, err := e.svc.ValidateKey(e.ctx, key); !errors.Is(err, domain.ErrInvalidCredentials) {
		t.Errorf("err = %v, want ErrInvalidCredentials", err)
	}
}

func TestAPIKeyDeleteUnknownIsNotFound(t *testing.T) {
	e := newAuthEnv(t)
	if err := e.svc.DeleteKey(e.ctx, 99); !errors.Is(err, domain.ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}

// flipLast changes the final character, so the key is the right shape but wrong.
func flipLast(key string) string {
	last := "A"
	if strings.HasSuffix(key, "A") {
		last = "B"
	}
	return key[:len(key)-1] + last
}

// scopeNames is scopes as the API receives them.
func scopeNames(scopes domain.KeyScopes) []string {
	var names []string
	for s := range scopes {
		names = append(names, string(s))
	}
	return names
}

// ---- review for v0.1.4 ----

// Tracker slugs are case-insensitive in the database (COLLATE NOCASE), so a key
// made for "ABC" is accepted for tracker "abc". It must then work for that
// tracker: the key records the tracker's own slug, or creation is refused.
// Recording "ABC" makes a key that every later check (requireSlug on ingest,
// the userscript download) compares case-sensitively and refuses.
func TestAPIKeyUserscriptKeyRecordsTheTrackersSlug(t *testing.T) {
	e := newAuthEnv(t)
	e.seedTracker("abc")

	id, _, err := e.svc.CreateUserscriptKey(e.ctx, "ABC", "Firefox on Linux")
	if err != nil {
		return // refusing a non-canonical slug is fine too
	}
	listed := e.keyByID(id)
	if listed.TrackerSlug == nil {
		t.Fatal("tracker_slug = nil, want the tracker's slug abc")
	}
	if *listed.TrackerSlug != "abc" {
		t.Errorf("tracker_slug = %q, want the tracker's slug abc", *listed.TrackerSlug)
	}
}
