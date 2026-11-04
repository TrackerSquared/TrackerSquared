package service

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/icons"
	"mime/multipart"
	"path/filepath"
	"strings"
)

type IconsService struct {
	iconStorage       *icons.IconStorage
	definitionService *DefinitionsService
}

func NewIconsService(
	iconStorage *icons.IconStorage,
	definitionsService *DefinitionsService,
) *IconsService {
	return &IconsService{
		iconStorage:       iconStorage,
		definitionService: definitionsService,
	}
}

func (s *IconsService) GetIcon(definitionID string) (string, error) {
	_, isOk := s.definitionService.Find(definitionID)
	if !isOk {
		return "", domain.ErrNotFound
	}

	icon, isOk := s.iconStorage.Get(definitionID)
	if !isOk {
		return "", domain.ErrNotFound
	}

	return icon, nil
}

func (s *IconsService) SaveIcon(id string, file multipart.File, fileName string) error {
	_, isOk := s.definitionService.Find(id)
	if !isOk {
		return domain.ErrNotFound
	}

	ext := strings.ToLower(filepath.Ext(fileName))

	return s.iconStorage.Add(id, file, ext)
}

func (s *IconsService) DeleteIcon(id string) error {
	_, isOk := s.definitionService.Find(id)
	if !isOk {
		return domain.ErrNotFound
	}
	s.iconStorage.Remove(id)
	return nil
}
