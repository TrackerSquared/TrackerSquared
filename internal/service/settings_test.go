package service

import (
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"testing"
)

func (a *testApp) generalSettings() domain.GeneralSettings {
	a.t.Helper()
	g, err := a.settings.GetGeneralSettings(a.ctx)
	if err != nil {
		a.t.Fatalf("GetGeneralSettings: %v", err)
	}
	return *g
}

func TestGeneralSettingsDefaultWhenNothingStored(t *testing.T) {
	a := newTestApp(t)
	if got := a.generalSettings(); got != *domain.NewGeneralSettings() {
		t.Errorf("settings = %+v, want defaults %+v", got, *domain.NewGeneralSettings())
	}
}

// A corrupt stored value falls back to that key's default; the other key still loads.
func TestGeneralSettingsCorruptValueFallsBack(t *testing.T) {
	a := newTestApp(t)
	for k, v := range map[string]string{"userscript_warning_time": "garbage", "failure_count_before_warning": "5"} {
		if err := a.settingsRepo.Upsert(a.ctx, domain.Setting{Key: k, Category: domain.GeneralCategory, Value: v}); err != nil {
			t.Fatalf("Upsert: %v", err)
		}
	}
	got := a.generalSettings()
	if got.UserscriptWarningTime != domain.NewGeneralSettings().UserscriptWarningTime {
		t.Errorf("userscript_warning_time = %d, want default", got.UserscriptWarningTime)
	}
	if got.APIFailureCountWarning != 5 {
		t.Errorf("failure_count_before_warning = %d, want 5", got.APIFailureCountWarning)
	}
}

func TestUpdateGeneralSettings(t *testing.T) {
	a := newTestApp(t)
	want := domain.GeneralSettings{UserscriptWarningTime: 3600, APIFailureCountWarning: 0}
	if err := a.settings.UpdateGeneralSettings(a.ctx, &want); err != nil {
		t.Fatalf("UpdateGeneralSettings: %v", err)
	}
	if got := a.generalSettings(); got != want {
		t.Errorf("settings = %+v, want %+v", got, want)
	}
}

// Fields left at their current value are not written, so an unset key keeps
// following the code default instead of freezing today's default into the db.
func TestUpdateGeneralSettingsStoresOnlyChanges(t *testing.T) {
	a := newTestApp(t)
	g := *domain.NewGeneralSettings()
	g.APIFailureCountWarning = 9
	if err := a.settings.UpdateGeneralSettings(a.ctx, &g); err != nil {
		t.Fatalf("UpdateGeneralSettings: %v", err)
	}
	stored, err := a.settingsRepo.GetByCategory(a.ctx, domain.GeneralCategory)
	if err != nil {
		t.Fatalf("GetByCategory: %v", err)
	}
	if len(stored) != 1 || stored[0].Key != "failure_count_before_warning" || stored[0].Value != "9" {
		for _, s := range stored {
			t.Logf("stored %s=%s", s.Key, s.Value)
		}
		t.Errorf("stored %d general settings, want only failure_count_before_warning=9", len(stored))
	}

	before := a.snapshotTables("app_settings")
	unchanged := a.generalSettings()
	if err := a.settings.UpdateGeneralSettings(a.ctx, &unchanged); err != nil {
		t.Fatalf("UpdateGeneralSettings: %v", err)
	}
	a.assertTablesUnchanged(before)
}

func TestDeleteGeneralSetting(t *testing.T) {
	t.Run("stored key returns to its default", func(t *testing.T) {
		a := newTestApp(t)
		g := *domain.NewGeneralSettings()
		g.APIFailureCountWarning = 9
		if err := a.settings.UpdateGeneralSettings(a.ctx, &g); err != nil {
			t.Fatalf("UpdateGeneralSettings: %v", err)
		}
		if err := a.settings.DeleteGeneralSetting(a.ctx, "failure_count_before_warning"); err != nil {
			t.Fatalf("DeleteGeneralSetting: %v", err)
		}
		if got := a.generalSettings(); got != *domain.NewGeneralSettings() {
			t.Errorf("settings = %+v, want defaults", got)
		}
	})
	t.Run("known key never set is fine", func(t *testing.T) {
		a := newTestApp(t)
		if err := a.settings.DeleteGeneralSetting(a.ctx, "userscript_warning_time"); err != nil {
			t.Errorf("err = %v, want nil", err)
		}
	})
	t.Run("non-general key is rejected and survives", func(t *testing.T) {
		a := newTestApp(t)
		if err := a.settingsRepo.Upsert(a.ctx, domain.Setting{Key: string(domain.SettingQuiURL), Category: domain.QuiCategory, Value: "http://qui"}); err != nil {
			t.Fatalf("Upsert: %v", err)
		}
		before := a.snapshotTables("app_settings")
		if err := a.settings.DeleteGeneralSetting(a.ctx, string(domain.SettingQuiURL)); !errors.Is(err, domain.ErrBadRequest) {
			t.Errorf("err = %v, want ErrBadRequest", err)
		}
		a.assertTablesUnchanged(before)
	})
	t.Run("unknown key is not found", func(t *testing.T) {
		a := newTestApp(t)
		if err := a.settings.DeleteGeneralSetting(a.ctx, "no_such_setting"); !errors.Is(err, domain.ErrNotFound) {
			t.Errorf("B29: err = %v, want ErrNotFound", err)
		}
	})
}

func TestGeneralSettingsCheckForUpdates(t *testing.T) {
	t.Run("on by default", func(t *testing.T) {
		a := newTestApp(t)
		if !a.generalSettings().CheckForUpdates {
			t.Error("check_for_updates = false, want true by default")
		}
	})
	t.Run("can be turned off", func(t *testing.T) {
		a := newTestApp(t)
		g := *domain.NewGeneralSettings()
		g.CheckForUpdates = false
		if err := a.settings.UpdateGeneralSettings(a.ctx, &g); err != nil {
			t.Fatalf("UpdateGeneralSettings: %v", err)
		}
		if a.generalSettings().CheckForUpdates {
			t.Error("check_for_updates = true, want false after turning it off")
		}
	})
	t.Run("corrupt value falls back to the default", func(t *testing.T) {
		a := newTestApp(t)
		if err := a.settingsRepo.Upsert(a.ctx, domain.Setting{Key: "check_for_updates", Category: domain.GeneralCategory, Value: "maybe"}); err != nil {
			t.Fatalf("Upsert: %v", err)
		}
		if !a.generalSettings().CheckForUpdates {
			t.Error("check_for_updates = false, want the default true")
		}
	})
	t.Run("delete returns to the default", func(t *testing.T) {
		a := newTestApp(t)
		g := *domain.NewGeneralSettings()
		g.CheckForUpdates = false
		if err := a.settings.UpdateGeneralSettings(a.ctx, &g); err != nil {
			t.Fatalf("UpdateGeneralSettings: %v", err)
		}
		if err := a.settings.DeleteGeneralSetting(a.ctx, "check_for_updates"); err != nil {
			t.Fatalf("DeleteGeneralSetting: %v", err)
		}
		if !a.generalSettings().CheckForUpdates {
			t.Error("check_for_updates = false, want the default true")
		}
	})
}
