package handler

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type externalServiceDTO struct {
	URL    string `json:"url"`
	APIKey string `json:"api_key,omitempty"`
}

type webhookDTO struct {
	Name string `json:"name"`
	URL  string `json:"url"`
}

type settingDTO struct {
	Key   string `json:"key"`
	Value string `json:"value"`
}

func SettingToDTO(setting domain.Setting) settingDTO {
	return settingDTO{
		Key:   setting.Key,
		Value: setting.Value,
	}
}
