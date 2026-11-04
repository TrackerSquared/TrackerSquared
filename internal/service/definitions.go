package service

import (
	"github.com/TrackerSquared/TrackerSquared/internal/domain"
)

type DefinitionsService struct {
	definitions domain.DefinitionRegistry
}

func NewDefinitionService(registry domain.DefinitionRegistry) *DefinitionsService {
	return &DefinitionsService{
		definitions: registry,
	}
}

func (s *DefinitionsService) AddDefinition(def *domain.Definition) error {
	err := s.definitions.Add(def)
	if err != nil {
		return err
	}
	return nil
}

func (s *DefinitionsService) Find(slug string, urls ...string) (*domain.Definition, bool) {
	def, doesExist := s.definitions.Find("", slug)
	if doesExist {
		return def, doesExist
	}
	for _, tURL := range urls {
		def, doesExist := s.definitions.Find(tURL, "")
		if doesExist {
			return def, doesExist
		}
	}
	return nil, false
}

func (s *DefinitionsService) ListDefinitions() []*domain.Definition {
	definitions := s.definitions.Get()
	return definitions
}
