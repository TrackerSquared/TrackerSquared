package domain

import (
	"context"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/units"
	"log/slog"
	"strconv"
	"time"
)

type SettingKey string

const (
	SettingProwlarrURL    SettingKey = "prowlarr_url"
	SettingProwlarrAPIKey SettingKey = "prowlarr_api_key"
	SettingQuiURL         SettingKey = "qui_url"
	SettingQuiAPIKey      SettingKey = "qui_api_key"

	GeneralCategory  string = "general"
	WebhookCategory  string = "webhook"
	ProwlarrCategory string = "prowlarr"
	QuiCategory      string = "qui"
)

type Setting struct {
	Key           string `json:"key"`
	Category      string `json:"category"`
	Value         string `json:"value"`
	ShouldEncrypt bool   `json:"should_encrypt"`
}

type SettingsRepository interface {
	GetByKey(ctx context.Context, key string) (*Setting, error)
	GetByCategory(ctx context.Context, category string) ([]*Setting, error)
	Create(ctx context.Context, setting Setting) (Setting, error)
	Upsert(ctx context.Context, setting Setting) error
	Delete(ctx context.Context, key string) error
}

func getGeneralSetting(key string, val string) *Setting {
	return &Setting{
		Key:      key,
		Value:    val,
		Category: GeneralCategory,
	}
}

type GeneralSettings struct {
	UserscriptWarningTime  units.Duration `json:"userscript_warning_time"`
	APIFailureCountWarning int            `json:"failure_count_before_warning"`
	CheckForUpdates        bool           `json:"check_for_updates"`
}

func NewGeneralSettings() *GeneralSettings {
	return &GeneralSettings{
		UserscriptWarningTime:  units.GetDuration(time.Hour * 24 * 2),
		APIFailureCountWarning: 3,
		CheckForUpdates:        false,
	}
}

type GeneralSettingListener interface {
	OnSettingChange(ctx context.Context, oldSetting, newSetting *GeneralSettings)
}

func (g *GeneralSettings) ToSettings() []*Setting {
	settings := make([]*Setting, 0, 2)
	settings = append(settings, getGeneralSetting("userscript_warning_time", g.UserscriptWarningTime.String()))
	settings = append(settings, getGeneralSetting("failure_count_before_warning", strconv.Itoa(g.APIFailureCountWarning)))
	settings = append(settings, getGeneralSetting("check_for_updates", strconv.FormatBool(g.CheckForUpdates)))
	return settings
}

func (g *GeneralSettings) PutSettings(settings []*Setting) {
	for _, s := range settings {
		err := g.UpdateSetting(s)
		if err != nil {
			slog.Warn("failed to update setting", "key", s.Key, "error", err)
		}
	}
}

func (g *GeneralSettings) UpdateSetting(s *Setting) error {
	switch s.Key {
	case "userscript_warning_time":
		v, err := strconv.Atoi(s.Value)
		if err != nil {
			return err
		}
		g.UserscriptWarningTime = units.Duration(v)
	case "failure_count_before_warning":
		r, err := strconv.Atoi(s.Value)
		if err != nil {
			return err
		}
		g.APIFailureCountWarning = r
	case "check_for_updates":
		v, err := strconv.ParseBool(s.Value)
		if err != nil {
			return err
		}
		g.CheckForUpdates = v
	default:
		return ErrNotFound
	}
	return nil
}
