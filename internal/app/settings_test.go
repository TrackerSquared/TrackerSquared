package app

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func (e *testEnv) getSettings() map[string]any {
	e.t.Helper()
	rec := e.do(http.MethodGet, "/api/settings", nil)
	assertStatus(e.t, rec, http.StatusOK)
	return decodeJSON[map[string]any](e.t, rec)
}

// defaultSettings is GET /api/settings/defaults, decoded the same way as getSettings.
func (e *testEnv) defaultSettings() map[string]any {
	e.t.Helper()
	rec := e.do(http.MethodGet, "/api/settings/defaults", nil)
	assertStatus(e.t, rec, http.StatusOK)
	return decodeJSON[map[string]any](e.t, rec)
}

func assertSetting(t *testing.T, settings map[string]any, key string, want float64) {
	t.Helper()
	if got, ok := settings[key].(float64); !ok || got != want {
		t.Errorf("%s = %v, want %v", key, settings[key], want)
	}
}

func TestGetSettingsDefaults(t *testing.T) {
	e := newTestEnv(t)
	got, defaults := e.getSettings(), e.defaultSettings()
	assertSetting(t, got, "userscript_warning_time", 172800)
	assertSetting(t, got, "failure_count_before_warning", 3)
	if len(got) != len(defaults) {
		t.Errorf("GET /api/settings = %v, defaults = %v", got, defaults)
	}
	for k, v := range defaults {
		if got[k] != v {
			t.Errorf("%s = %v, defaults say %v", k, got[k], v)
		}
	}
}

// B28: PATCH takes the same JSON types GET returns.
func TestPatchSettingsAcceptsGetTypes(t *testing.T) {
	e := newTestEnv(t)
	rec := e.do(http.MethodPatch, "/api/settings", map[string]any{
		"userscript_warning_time":      3600,
		"failure_count_before_warning": 1,
	})
	if rec.Code != http.StatusNoContent {
		t.Fatalf("B28: numeric PATCH status = %d, want 204; body: %s", rec.Code, strings.TrimSpace(rec.Body.String()))
	}
	got := e.getSettings()
	assertSetting(t, got, "userscript_warning_time", 3600)
	assertSetting(t, got, "failure_count_before_warning", 1)

	// round trip: what GET returns can be sent straight back
	assertStatus(t, e.do(http.MethodPatch, "/api/settings", got), http.StatusNoContent)
}

// B28: durations also accept formatted strings.
func TestPatchSettingsAcceptsFormattedDuration(t *testing.T) {
	e := newTestEnv(t)
	rec := e.do(http.MethodPatch, "/api/settings", map[string]any{"userscript_warning_time": "2d"})
	if rec.Code != http.StatusNoContent {
		t.Fatalf("B28: \"2d\" status = %d, want 204; body: %s", rec.Code, strings.TrimSpace(rec.Body.String()))
	}
	assertSetting(t, e.getSettings(), "userscript_warning_time", 172800)
}

// No range limits: zero and negative values are the user's choice.
func TestPatchSettingsAcceptsZeroAndNegative(t *testing.T) {
	e := newTestEnv(t)
	rec := e.do(http.MethodPatch, "/api/settings", map[string]any{
		"userscript_warning_time":      0,
		"failure_count_before_warning": -1,
	})
	if rec.Code != http.StatusNoContent {
		t.Fatalf("B28: status = %d, want 204; body: %s", rec.Code, strings.TrimSpace(rec.Body.String()))
	}
	got := e.getSettings()
	assertSetting(t, got, "userscript_warning_time", 0)
	assertSetting(t, got, "failure_count_before_warning", -1)
}

func TestPatchSettingsEmptyObjectChangesNothing(t *testing.T) {
	e := newTestEnv(t)
	before := e.snapshotTables("app_settings")
	assertStatus(t, e.do(http.MethodPatch, "/api/settings", map[string]any{}), http.StatusNoContent)
	e.assertTablesUnchanged(before)
}

// B19: anything wrong in the batch rejects all of it.
func TestPatchSettingsRejectsBadInput(t *testing.T) {
	bodies := map[string]any{
		"unknown key":          map[string]any{"no_such_setting": 1},
		"non-numeric count":    map[string]any{"failure_count_before_warning": "lots"},
		"fractional count":     map[string]any{"failure_count_before_warning": 1.5},
		"bad duration string":  map[string]any{"userscript_warning_time": "soon"},
		"good key and bad key": map[string]any{"failure_count_before_warning": 1, "no_such_setting": 1},
		"good and bad value":   map[string]any{"failure_count_before_warning": 1, "userscript_warning_time": "soon"},
		"malformed json":       `{"failure_count_before_warning":`,
		"not an object":        `[1,2]`,
	}
	for name, body := range bodies {
		t.Run(name, func(t *testing.T) {
			e := newTestEnv(t)
			before := e.snapshotTables("app_settings")
			assertStatus(t, e.do(http.MethodPatch, "/api/settings", body), http.StatusBadRequest)
			e.assertTablesUnchanged(before)
		})
	}
}

func TestDeleteSettingHTTP(t *testing.T) {
	t.Run("stored key returns to default", func(t *testing.T) {
		e := newTestEnv(t)
		assertStatus(t, e.do(http.MethodPatch, "/api/settings", map[string]any{"failure_count_before_warning": 9}), http.StatusNoContent)
		assertStatus(t, e.do(http.MethodDelete, "/api/settings/failure_count_before_warning", nil), http.StatusNoContent)
		assertSetting(t, e.getSettings(), "failure_count_before_warning", 3)
	})
	t.Run("known key never set", func(t *testing.T) {
		e := newTestEnv(t)
		assertStatus(t, e.do(http.MethodDelete, "/api/settings/userscript_warning_time", nil), http.StatusNoContent)
	})
	t.Run("non-general key is rejected and survives", func(t *testing.T) {
		e := newTestEnv(t)
		if err := e.settingsRepo.Upsert(e.ctx, domain.Setting{Key: string(domain.SettingProwlarrAPIKey), Category: domain.ProwlarrCategory, Value: "k", ShouldEncrypt: true}); err != nil {
			t.Fatalf("Upsert: %v", err)
		}
		before := e.snapshotTables("app_settings")
		assertStatus(t, e.do(http.MethodDelete, "/api/settings/prowlarr_api_key", nil), http.StatusBadRequest)
		e.assertTablesUnchanged(before)
	})
	t.Run("unknown key is not found", func(t *testing.T) {
		e := newTestEnv(t)
		rec := e.do(http.MethodDelete, "/api/settings/no_such_setting", nil)
		if rec.Code != http.StatusNotFound {
			t.Errorf("B29: status = %d, want 404", rec.Code)
		}
	})
}

// --- webhooks -------------------------------------------------------------------------

// webhookReceiver is a local endpoint plus a shoutrrr generic url that posts to it.
type webhookReceiver struct {
	url  string
	hits atomic.Int32
}

func newWebhookReceiver(t *testing.T) *webhookReceiver {
	t.Helper()
	r := &webhookReceiver{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		r.hits.Add(1)
		w.WriteHeader(http.StatusOK)
	}))
	t.Cleanup(srv.Close)
	r.url = "generic://" + strings.TrimPrefix(srv.URL, "http://") + "/hook?disabletls=yes"
	return r
}

// webhook is a webhook as GET /api/settings/webhooks lists it.
type webhook struct {
	Name string `json:"name"`
	URL  string `json:"url"`
}

func (e *testEnv) webhooks() []webhook {
	e.t.Helper()
	rec := e.do(http.MethodGet, "/api/settings/webhooks", nil)
	assertStatus(e.t, rec, http.StatusOK)
	return decodeJSON[[]webhook](e.t, rec)
}

func TestWebhookAddListDelete(t *testing.T) {
	e := newTestEnv(t)
	hook := newWebhookReceiver(t)

	assertStatus(t, e.do(http.MethodPost, "/api/settings/webhooks", map[string]any{"name": "discord", "url": hook.url}), http.StatusCreated)

	list := e.webhooks()
	if len(list) != 1 || list[0].Name != "discord" || list[0].URL != hook.url {
		t.Errorf("webhooks = %+v, want [{discord %s}]", list, hook.url)
	}
	var stored string
	var encrypted bool
	if err := e.db.QueryRow(`SELECT value, is_encrypted FROM app_settings WHERE key = 'discord'`).Scan(&stored, &encrypted); err != nil {
		t.Fatalf("read webhook row: %v", err)
	}
	if !encrypted || stored == hook.url {
		t.Errorf("webhook url stored unencrypted (is_encrypted=%v)", encrypted)
	}

	assertStatus(t, e.do(http.MethodPost, "/api/settings/webhooks/discord/test", nil), http.StatusOK)
	if n := hook.hits.Load(); n != 1 {
		t.Errorf("test sent %d requests, want 1", n)
	}

	assertStatus(t, e.do(http.MethodDelete, "/api/settings/webhooks/discord", nil), http.StatusNoContent)
	if list := e.webhooks(); len(list) != 0 {
		t.Errorf("webhooks after delete = %+v, want none", list)
	}
	assertStatus(t, e.do(http.MethodDelete, "/api/settings/webhooks/discord", nil), http.StatusNotFound)
}

// B37: an empty webhook list is [], not null.
func TestWebhookListEmptyIsArray(t *testing.T) {
	e := newTestEnv(t)
	rec := e.do(http.MethodGet, "/api/settings/webhooks", nil)
	assertStatus(t, rec, http.StatusOK)
	if body := strings.TrimSpace(rec.Body.String()); body != "[]" {
		t.Errorf("B37: body = %s, want []", body)
	}
}

// Notifications go to an added webhook and stop once it is deleted.
func TestWebhookDeleteStopsDelivery(t *testing.T) {
	e := newTestEnv(t)
	hook := newWebhookReceiver(t)
	assertStatus(t, e.do(http.MethodPost, "/api/settings/webhooks", map[string]any{"name": "discord", "url": hook.url}), http.StatusCreated)

	e.notifier.Send(&domain.Notification{Type: domain.InfoNotif, Title: "one", Message: "one"})
	if n := hook.hits.Load(); n != 1 {
		t.Fatalf("added webhook received %d notifications, want 1", n)
	}

	assertStatus(t, e.do(http.MethodDelete, "/api/settings/webhooks/discord", nil), http.StatusNoContent)
	e.notifier.Send(&domain.Notification{Type: domain.InfoNotif, Title: "two", Message: "two"})
	if n := hook.hits.Load(); n != 1 {
		t.Errorf("B38: deleted webhook still received a notification (%d total, want 1)", n)
	}
}

// B10: a duplicate name is a conflict and leaves the original alone.
func TestWebhookDuplicateNameIsConflict(t *testing.T) {
	e := newTestEnv(t)
	first, second := newWebhookReceiver(t), newWebhookReceiver(t)
	assertStatus(t, e.do(http.MethodPost, "/api/settings/webhooks", map[string]any{"name": "discord", "url": first.url}), http.StatusCreated)
	before := e.snapshotTables("app_settings")

	rec := e.do(http.MethodPost, "/api/settings/webhooks", map[string]any{"name": "discord", "url": second.url})
	if rec.Code != http.StatusConflict {
		t.Errorf("B10: status = %d, want 409", rec.Code)
	}
	e.assertTablesUnchanged(before)
	if list := e.webhooks(); len(list) != 1 || list[0].URL != first.url {
		t.Errorf("webhooks = %+v, want only the original", list)
	}
}

// B10: the webhook endpoints only act on webhooks. Here a qui url that is also a valid
// webhook url must not be tested (sent to) or deleted through them.
func TestWebhookEndpointsIgnoreOtherSettings(t *testing.T) {
	setup := func(t *testing.T) (*testEnv, *webhookReceiver) {
		e := newTestEnv(t)
		hook := newWebhookReceiver(t)
		if err := e.settingsRepo.Upsert(e.ctx, domain.Setting{Key: string(domain.SettingQuiURL), Category: domain.QuiCategory, Value: hook.url}); err != nil {
			t.Fatalf("Upsert: %v", err)
		}
		return e, hook
	}
	notWebhook := func(t *testing.T, rec *httptest.ResponseRecorder) {
		t.Helper()
		if rec.Code != http.StatusNotFound && rec.Code != http.StatusBadRequest {
			t.Errorf("B10: status = %d, want 404 or 400", rec.Code)
		}
	}

	t.Run("test", func(t *testing.T) {
		e, hook := setup(t)
		notWebhook(t, e.do(http.MethodPost, "/api/settings/webhooks/qui_url/test", nil))
		if n := hook.hits.Load(); n != 0 {
			t.Errorf("B10: sent %d requests to a non-webhook setting, want 0", n)
		}
	})
	t.Run("delete", func(t *testing.T) {
		e, _ := setup(t)
		before := e.snapshotTables("app_settings")
		notWebhook(t, e.do(http.MethodDelete, "/api/settings/webhooks/qui_url", nil))
		e.assertTablesUnchanged(before)
	})
	t.Run("not listed", func(t *testing.T) {
		e, _ := setup(t)
		for _, w := range e.webhooks() {
			if w.Name == "qui_url" {
				t.Errorf("qui_url listed as a webhook")
			}
		}
	})
}

// B36: a webhook needs a name and a url.
func TestWebhookAddRejectsBadInput(t *testing.T) {
	bodies := map[string]any{
		"empty name":     map[string]any{"name": "", "url": "generic://127.0.0.1:1/hook"},
		"empty url":      map[string]any{"name": "discord", "url": ""},
		"missing fields": map[string]any{},
		"unknown field":  map[string]any{"name": "discord", "url": "generic://127.0.0.1:1/hook", "x": 1},
		"malformed json": `{"name":`,
	}
	for name, body := range bodies {
		t.Run(name, func(t *testing.T) {
			e := newTestEnv(t)
			before := e.snapshotTables("app_settings")
			rec := e.do(http.MethodPost, "/api/settings/webhooks", body)
			if rec.Code != http.StatusBadRequest {
				t.Errorf("B36: status = %d, want 400", rec.Code)
			}
			e.assertTablesUnchanged(before)
		})
	}
}

// B39: null is not a value for a duration; it must be rejected or leave the setting alone,
// never be rewritten to 0.
func TestPatchSettingsNullIsNotZero(t *testing.T) {
	e := newTestEnv(t)
	assertStatus(t, e.do(http.MethodPatch, "/api/settings", map[string]any{"userscript_warning_time": 3600}), http.StatusNoContent)

	rec := e.do(http.MethodPatch, "/api/settings", `{"userscript_warning_time": null}`)
	if rec.Code != http.StatusBadRequest && rec.Code != http.StatusNoContent {
		t.Fatalf("status = %d, want 400 or 204", rec.Code)
	}
	got := e.getSettings()["userscript_warning_time"]
	if got != float64(3600) {
		t.Errorf("B39: after PATCH null (status %d) userscript_warning_time = %v, want 3600 unchanged", rec.Code, got)
	}
}

// B40: webhooks are added and removed by HTTP handlers while notifications are sent from
// other goroutines (ingestion, scheduler). Only shows up under -race.
func TestWebhookChangesWhileSending(t *testing.T) {
	e := newTestEnv(t)
	hook := newWebhookReceiver(t)

	done := make(chan struct{})
	go func() {
		defer close(done)
		for range 20 {
			e.notifier.Send(&domain.Notification{Type: domain.InfoNotif, Title: "t", Message: "m"})
		}
	}()
	for range 5 {
		assertStatus(t, e.do(http.MethodPost, "/api/settings/webhooks", map[string]any{"name": "discord", "url": hook.url}), http.StatusCreated)
		assertStatus(t, e.do(http.MethodDelete, "/api/settings/webhooks/discord", nil), http.StatusNoContent)
	}
	<-done
}
