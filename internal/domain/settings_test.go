package domain

import (
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"testing"
	"time"
)

func TestNewGeneralSettingsDefaults(t *testing.T) {
	g := NewGeneralSettings()
	if g.UserscriptWarningTime != units.GetDuration(48*time.Hour) {
		t.Errorf("userscript_warning_time = %d, want %d", g.UserscriptWarningTime, 48*3600)
	}
	if g.APIFailureCountWarning != 3 {
		t.Errorf("failure_count_before_warning = %d, want 3", g.APIFailureCountWarning)
	}
}

func TestGeneralSettingsUpdateSetting(t *testing.T) {
	cases := []struct {
		key, value string
		wantErr    bool
		check      func(g *GeneralSettings) bool
	}{
		{"userscript_warning_time", "3600", false, func(g *GeneralSettings) bool { return g.UserscriptWarningTime == 3600 }},
		{"userscript_warning_time", "0", false, func(g *GeneralSettings) bool { return g.UserscriptWarningTime == 0 }},
		{"failure_count_before_warning", "1", false, func(g *GeneralSettings) bool { return g.APIFailureCountWarning == 1 }},
		{"failure_count_before_warning", "-2", false, func(g *GeneralSettings) bool { return g.APIFailureCountWarning == -2 }},
		{"failure_count_before_warning", "many", true, nil},
		{"userscript_warning_time", "", true, nil},
		{"no_such_key", "1", true, nil},
	}
	for _, c := range cases {
		t.Run(c.key+"="+c.value, func(t *testing.T) {
			g := NewGeneralSettings()
			err := g.UpdateSetting(&Setting{Key: c.key, Category: GeneralCategory, Value: c.value})
			if c.wantErr {
				if err == nil {
					t.Errorf("err = nil, want an error")
				}
				if *g != *NewGeneralSettings() {
					t.Errorf("rejected value changed settings to %+v", *g)
				}
				return
			}
			if err != nil {
				t.Fatalf("UpdateSetting: %v", err)
			}
			if !c.check(g) {
				t.Errorf("settings = %+v after %s=%s", *g, c.key, c.value)
			}
		})
	}
}

func TestGeneralSettingsUnknownKeyIsNotFound(t *testing.T) {
	err := NewGeneralSettings().UpdateSetting(&Setting{Key: "no_such_key", Value: "1"})
	if !errors.Is(err, ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}

// A corrupt stored value falls back to the default for that key only.
func TestGeneralSettingsPutSettingsSkipsCorruptValues(t *testing.T) {
	g := NewGeneralSettings()
	g.PutSettings([]*Setting{
		{Key: "userscript_warning_time", Value: "not a number"},
		{Key: "failure_count_before_warning", Value: "7"},
	})
	if g.UserscriptWarningTime != NewGeneralSettings().UserscriptWarningTime {
		t.Errorf("userscript_warning_time = %d, want the default", g.UserscriptWarningTime)
	}
	if g.APIFailureCountWarning != 7 {
		t.Errorf("failure_count_before_warning = %d, want 7", g.APIFailureCountWarning)
	}
}

// ToSettings is the inverse of PutSettings: every field survives a store and load.
func TestGeneralSettingsToSettingsRoundTrip(t *testing.T) {
	want := GeneralSettings{UserscriptWarningTime: 3600, APIFailureCountWarning: 7}
	stored := want.ToSettings()
	for _, s := range stored {
		if s.Category != GeneralCategory {
			t.Errorf("%s category = %q, want %q", s.Key, s.Category, GeneralCategory)
		}
	}
	got := NewGeneralSettings()
	for _, s := range stored {
		if err := got.UpdateSetting(s); err != nil {
			t.Errorf("stored key %s=%s does not load back: %v", s.Key, s.Value, err)
		}
	}
	if *got != want {
		t.Errorf("round trip = %+v, want %+v", *got, want)
	}
}
