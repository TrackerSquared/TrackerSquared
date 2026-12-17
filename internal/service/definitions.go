package service

import (
	"context"
	"errors"
	"fmt"
	"net/url"

	"github.com/TrackerSquared/TrackerSquared/internal/domain"
	"github.com/TrackerSquared/TrackerSquared/internal/platform/tracker"
)

type DefinitionsService struct {
	definitions domain.DefinitionRegistry
	trackers    domain.TrackerFinder
	credentials domain.CredentialRepository
	factory     *ClientFactory
}

func NewDefinitionService(
	registry domain.DefinitionRegistry,
	trackers domain.TrackerFinder,
	credentials domain.CredentialRepository,
	factory *ClientFactory,
) *DefinitionsService {
	return &DefinitionsService{
		definitions: registry,
		trackers:    trackers,
		credentials: credentials,
		factory:     factory,
	}
}

func (s *DefinitionsService) AddDefinition(def *domain.Definition) error {
	err := s.definitions.Add(def)
	if err != nil {
		return err
	}
	return nil
}

func (s *DefinitionsService) Find(slug string) (*domain.Definition, bool) {
	def, doesExist := s.definitions.Find(slug)
	if doesExist {
		return def, doesExist
	}
	return nil, false
}

func (s *DefinitionsService) ListDefinitions() []*domain.Definition {
	definitions := s.definitions.Get()
	return definitions
}

func (s *DefinitionsService) PreviewFetch(ctx context.Context, target domain.PreviewTarget, steps []domain.StepsDef) ([]domain.StepFetch, error) {
	if len(steps) == 0 {
		return nil, fmt.Errorf("no steps to run: %w", domain.ErrBadRequest)
	}
	for _, step := range steps {
		if err := step.Request.Validate(); err != nil {
			return nil, fmt.Errorf("step %s: %w", step.Name, err)
		}
	}

	baseURL, creds := target.BaseURL, target.Credentials
	if target.TrackerSlug != "" {
		if target.BaseURL != "" || target.Credentials != nil {
			return nil, fmt.Errorf("give a tracker slug or a base url with credentials, not both: %w", domain.ErrBadRequest)
		}
		tracker, err := s.trackers.GetTracker(ctx, target.TrackerSlug)
		if err != nil {
			return nil, err
		}
		creds, err = s.credentials.GetByTrackerSlug(ctx, tracker.Slug)
		if errors.Is(err, domain.ErrNotFound) {
			return nil, fmt.Errorf("tracker has no saved credentials: %w", domain.ErrNotConfigured)
		}
		if err != nil {
			return nil, err
		}
		baseURL = tracker.URL
	} else {
		if target.BaseURL == "" || target.Credentials == nil {
			return nil, fmt.Errorf("give a tracker slug or a base url with credentials: %w", domain.ErrBadRequest)
		}
		u, err := url.Parse(target.BaseURL)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
			return nil, fmt.Errorf("base url must be an http or https url with a host: %w", domain.ErrBadRequest)
		}
		if err := creds.Validate(); err != nil {
			return nil, err
		}
	}

	client := s.factory.NewPreviewClient(baseURL, &domain.Definition{Steps: steps}, creds)
	return client.FetchSteps(ctx), nil
}

func (s *DefinitionsService) PreviewProcess(steps []domain.StepsDef, bodies [][]byte) ([]domain.StepProcess, error) {
	if len(steps) == 0 {
		return nil, fmt.Errorf("no steps to process: %w", domain.ErrBadRequest)
	}
	if len(steps) != len(bodies) {
		return nil, fmt.Errorf("got %d steps but %d bodies: %w", len(steps), len(bodies), domain.ErrBadRequest)
	}

	processed := make([]domain.StepProcess, len(steps))
	for i, step := range steps {
		processed[i] = tracker.ProcessStep(bodies[i], step)
	}
	return processed, nil
}
