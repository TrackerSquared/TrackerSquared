package service

import (
	"context"
	"errors"
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type SettingService struct {
	settingRepo domain.SettingsRepository
	listeners   []domain.GeneralSettingListener
}

func NewSettingService(
	settingRepo domain.SettingsRepository,
) *SettingService {
	return &SettingService{
		settingRepo: settingRepo,
	}
}

func (s *SettingService) Get(ctx context.Context, key string) (*domain.Setting, error) {
	setting, err := s.settingRepo.GetByKey(ctx, key)
	if err != nil {
		return nil, err
	}
	return setting, nil
}

func (s *SettingService) GetCategory(ctx context.Context, category string) ([]*domain.Setting, error) {
	setting, err := s.settingRepo.GetByCategory(ctx, category)
	if err != nil {
		return nil, err
	}
	return setting, nil
}

func (s *SettingService) UpsertSetting(ctx context.Context, setting domain.Setting) error {
	return s.settingRepo.Upsert(ctx, setting)
}

func (s *SettingService) Delete(ctx context.Context, key string) error {
	_, err := s.settingRepo.GetByKey(ctx, key)
	if err != nil {
		return domain.ErrNotFound
	}

	return s.settingRepo.Delete(ctx, key)
}

func (s *SettingService) Create(ctx context.Context, setting domain.Setting) (domain.Setting, error) {
	return s.settingRepo.Create(ctx, setting)
}

func (s *SettingService) GetGeneralSettings(ctx context.Context) (*domain.GeneralSettings, error) {
	settings, err := s.settingRepo.GetByCategory(ctx, domain.GeneralCategory)
	if err != nil {
		return nil, err
	}
	generalSettings := domain.NewGeneralSettings()
	generalSettings.PutSettings(settings)
	return generalSettings, nil
}

func (s *SettingService) UpdateGeneralSettings(ctx context.Context, generalSettings *domain.GeneralSettings) error {
	oldSettings, err := s.GetGeneralSettings(ctx)
	if err != nil {
		return err
	}
	old := oldSettings.ToSettings()
	for i, setting := range generalSettings.ToSettings() {
		if old[i].Value == setting.Value {
			continue
		}
		err := s.settingRepo.Upsert(ctx, *setting)
		if err != nil {
			return err
		}
	}
	s.broadcast(ctx, oldSettings, generalSettings)
	return nil
}

func (s *SettingService) DeleteGeneralSetting(ctx context.Context, key string) error {
	oldSettings, err := s.GetGeneralSettings(ctx)
	if err != nil {
		return err
	}

	setting, err := s.settingRepo.GetByKey(ctx, key)
	if errors.Is(err, domain.ErrNotFound) {
		if err := domain.NewGeneralSettings().UpdateSetting(&domain.Setting{Key: key}); errors.Is(err, domain.ErrNotFound) {
			return domain.ErrNotFound
		}
		return nil
	}
	if err != nil {
		return err
	}
	if setting.Category != domain.GeneralCategory {
		return domain.ErrBadRequest
	}
	err = s.settingRepo.Delete(ctx, key)
	if errors.Is(err, domain.ErrNotFound) {
		return nil
	} else if err != nil {
		return err
	}

	generalSettings, err := s.GetGeneralSettings(ctx)
	if err != nil {
		return err
	}
	s.broadcast(ctx, oldSettings, generalSettings)
	return nil
}

func (s *SettingService) AddListener(listener domain.GeneralSettingListener) {
	s.listeners = append(s.listeners, listener)
}

func (s *SettingService) broadcast(ctx context.Context, oldSetting, newSetting *domain.GeneralSettings) {
	for _, l := range s.listeners {
		l.OnSettingChange(ctx, oldSetting, newSetting)
	}
}
